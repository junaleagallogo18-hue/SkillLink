<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use App\Models\User;
use App\Models\RepairerProfile;
use App\Models\Skill;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Inertia\Inertia;
use App\Models\Conversation;
use App\Models\Message;
use App\Models\Review;
use App\Services\BookingSlot;
use App\Services\PilotAreaResolver;
use App\Services\NotificationRecorder;
use App\Services\GoogleCalendarSync;
use App\Services\WeeklyAvailability;
use Carbon\CarbonImmutable;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Illuminate\Validation\Rule;
use Illuminate\Database\UniqueConstraintViolationException;
use Illuminate\Support\Str;

class BookingController extends Controller
{

    // 0. LIST (Get My Bookings)
    public function index(Request $request)
    {
        $user = Auth::user();
        $query = Booking::query();

        if ($user->role === 'client') {
            $query->where('customer_id', $user->user_id);
        } elseif ($user->role === 'repairer') {
            $profile = RepairerProfile::where('user_id', $user->user_id)->first();
            if ($profile) {
                $query->where('repairer_profile_id', $profile->id);
            }
        }

        $active  = (clone $query)->active()->with(['repairerProfile', 'customer'])->get();

        $history = (clone $query)->completed()
            ->with(['repairerProfile', 'customer', 'review'])
            ->get();

        return response()->json([
            'active_jobs' => $active,
            'history'     => $history,
        ]);
    }
    // 1. STORE (Customer Creates Request)
    public function availableSlots(Request $request, RepairerProfile $profile, BookingSlot $slots, WeeklyAvailability $availability, PilotAreaResolver $resolver)
    {
        abort_if($profile->user_id === $request->user()->getKey(), 403);
        $context = $request->validate([
            'date' => ['required', 'date_format:Y-m-d'],
            'preferred_time' => ['nullable', 'date_format:H:i'],
            'service_type' => ['required', 'string', 'max:255'],
            'service_area' => ['required', Rule::in(array_keys(config('pilot_areas.areas')))],
            'job_latitude' => PilotAreaResolver::LATITUDE,
            'job_longitude' => PilotAreaResolver::LONGITUDE,
        ]);
        $resolver->resolve((float) $context['job_latitude'], (float) $context['job_longitude'], $context['service_area']);
        $this->validateService($profile, $context);

        return response()->json([
            'slots' => $slots->availableStarts($profile->id, $slots->fromInput($context['date'].' 00:00'), $context['preferred_time'] ?? null),
            'schedule_configured' => $availability->configured($profile),
            'duration_minutes' => BookingSlot::DURATION_MINUTES,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function store(Request $request, BookingSlot $slots, NotificationRecorder $notifier, PilotAreaResolver $resolver)
    {
        $validated = $request->validate([
            'repairer_profile_id' => 'required|exists:repairer_profiles,id',
            'service_type'        => 'required|string|max:255',
            'scheduled_at'        => 'required|date_format:Y-m-d H:i',
            'problem_description' => 'nullable|string',
            'service_area' => ['required', Rule::in(array_keys(config('pilot_areas.areas')))],
            'job_address' => ['required', 'string', 'max:255'],
            'job_latitude' => PilotAreaResolver::LATITUDE,
            'job_longitude' => PilotAreaResolver::LONGITUDE,
        ], [
            'scheduled_at.date_format' => 'Choose a valid date and time in the format YYYY-MM-DD HH:MM.',
        ]);

        $targetProfile = RepairerProfile::findOrFail($validated['repairer_profile_id']);

        if ($targetProfile->user_id === Auth::id()) {
            return back()->withErrors([
                'message' => 'You cannot book your own services! Switch to Repairer Mode.'
            ]);
        }
        $validated['service_area'] = $resolver->resolve((float) $validated['job_latitude'], (float) $validated['job_longitude'], $validated['service_area']);
        $startTime = $slots->fromInput($validated['scheduled_at']);
        DB::transaction(function () use ($validated, $startTime, $targetProfile, $notifier, $slots) {
            $profile = RepairerProfile::whereKey($targetProfile->id)->lockForUpdate()->firstOrFail();
            $this->validateService($profile, $validated);
            if ($error = $slots->error($profile->id, $startTime, locked: true)) {
                throw ValidationException::withMessages(['scheduled_at' => $error]);
            }
            $booking = Booking::create([
                'customer_id'         => Auth::id(),
                'repairer_profile_id' => $validated['repairer_profile_id'],
                'service_type'        => $validated['service_type'],
                'scheduled_at'        => $startTime->format('Y-m-d H:i:s'),
                'end_time'            => $slots->end($startTime)->toDateTimeString(),
                'status'              => 'pending',
                'problem_description' => $validated['problem_description'] ?? null,
                'location_snapshot' => $validated['job_address'],
                'service_area' => $validated['service_area'],
                'job_latitude' => $validated['job_latitude'],
                'job_longitude' => $validated['job_longitude'],
            ]);
            $notifier->record($booking, $targetProfile->user_id, Auth::id(), 'booking_requested', "booking_requested:{$booking->id}");
        });

        return redirect()->back()->with('message', 'Request sent! Waiting for repairer confirmation.');
    }

    private function validateService(RepairerProfile $profile, array $context): void
    {
        if (! in_array($context['service_area'], $profile->service_areas ?? [], true)) {
            throw ValidationException::withMessages(['service_area' => 'This provider does not serve the selected job area.']);
        }
        $category = Skill::catalog()->where('name', $context['service_type'])->first();
        if (! $category || ! $profile->skills()->where('skills.id', $category->id)->exists()) {
            throw ValidationException::withMessages(['service_type' => 'Choose a service this provider offers.']);
        }
    }

    // 2. APPROVE (Repairer Accepts & Syncs)
    public function approve(Request $request, $id, BookingSlot $slots, NotificationRecorder $notifier, GoogleCalendarSync $calendar, PilotAreaResolver $resolver)
    {
        [$booking, $repairerProfile] = DB::transaction(function () use ($id, $slots, $notifier, $resolver) {
            [$booking, $repairerProfile] = $this->lockedOwnedBooking($id);
            if ($booking->status !== 'pending') {
                throw ValidationException::withMessages(['message' => 'Only pending requests can be accepted.']);
            }

            // Requests predating area snapshots retain their previous approval path.
            if ($booking->service_area !== null) {
                if ($booking->job_latitude === null || $booking->job_longitude === null) {
                    throw ValidationException::withMessages(['service_area' => 'This request needs a confirmed job pin. Ask the customer to submit a new request.']);
                }
                $area = $resolver->resolve((float) $booking->job_latitude, (float) $booking->job_longitude, $booking->service_area);
                $this->validateService($repairerProfile, ['service_area' => $area, 'service_type' => $booking->service_type]);
            }

            $startTime = CarbonImmutable::instance($booking->scheduled_at)->setTimezone(config('app.timezone'));
            if ($error = $slots->error($repairerProfile->id, $startTime, locked: true)) {
                throw ValidationException::withMessages(['scheduled_at' => $error]);
            }

            $booking->update(['status' => 'confirmed', 'end_time' => $slots->end($startTime)->toDateTimeString()]);
            $conversation = Conversation::firstOrCreate(
                ['booking_id' => $booking->id],
                ['sender_id' => $booking->customer_id, 'receiver_id' => $repairerProfile->user_id]
            );
            Message::create([
                'conversation_id' => $conversation->id,
                'sender_id' => $repairerProfile->user_id,
                'content' => "Hello! I have accepted your request for {$booking->service_type}. I will see you on {$startTime->format('M d, h:i A')}."
            ]);
            $notifier->record($booking, $booking->customer_id, $repairerProfile->user_id, 'booking_approved', "booking_approved:{$booking->id}");

            return [$booking, $repairerProfile];
        });

        $result = $this->syncCalendar($booking, $repairerProfile->user, $calendar);

        $response = redirect()->back()->with('message', 'Job accepted. The client conversation is ready.');
        if (in_array($result, ['synced', 'already_synced'], true)) return $response->with('message', 'Job accepted and added to your Google Calendar. Guest updates were requested.');

        return $response->with('error', $this->calendarFeedback($result));
    }

    public function syncCalendarEvent(Request $request, int $id, GoogleCalendarSync $calendar)
    {
        $booking = Booking::with('repairerProfile.user')->findOrFail($id);
        $profile = $booking->repairerProfile;
        abort_unless($profile->user_id === $request->user()->getKey(), 403);
        if (! in_array($booking->status, ['confirmed', 'in_progress', 'completion_requested', 'completion_disputed', 'completed'], true)) {
            throw ValidationException::withMessages(['message' => 'Only accepted bookings can be added to Google Calendar.']);
        }

        $result = $this->syncCalendar($booking, $profile->user, $calendar);

        return $result === 'synced' || $result === 'already_synced'
            ? back()->with('message', 'Booking is on your Google Calendar. Guest updates were requested.')
            : back()->with('error', $this->calendarFeedback($result));
    }

    private function syncCalendar(Booking $booking, ?User $provider, GoogleCalendarSync $calendar): string
    {
        if ($booking->google_event_id) return 'already_synced';
        if (! $provider?->hasGoogleCalendarConnection()) return 'not_connected';
        if ($provider->googleCalendarStatus() === 'reconnect_required') return 'reconnect_required';

        try {
            // Persist the ID before contacting Google so retries reuse it after uncertain results.
            Booking::whereKey($booking->id)->whereNull('google_calendar_export_key')
                ->update(['google_calendar_export_key' => (string) Str::uuid()]);
            $booking->refresh();
            if ($booking->google_event_id) return 'already_synced';

            $eventId = $calendar->create($booking, $provider, User::find($booking->customer_id));
            if (! $eventId) {
                return $provider->googleCalendarStatus() === 'reconnect_required' ? 'reconnect_required' : 'failed';
            }
            Booking::whereKey($booking->id)->whereNull('google_event_id')->update(['google_event_id' => $eventId]);
        } catch (\Throwable $exception) {
            report($exception);

            return 'failed';
        }

        return 'synced';
    }

    private function calendarFeedback(string $result): string
    {
        return match ($result) {
            'not_connected' => 'Google Calendar is not connected. Your booking is saved in SkillLink. Connect Calendar in Schedule to add it there.',
            'reconnect_required' => 'Google Calendar access expired or was revoked. Your booking is saved. Reconnect Calendar in Schedule and retry from Booking Details.',
            default => 'Google Calendar could not be updated. Your booking remains saved in SkillLink. You can retry from Booking Details.',
        };
    }

    // 3. REJECT
    public function reject(Request $request, $id, NotificationRecorder $notifier)
    {
        DB::transaction(function () use ($id, $notifier) {
            [$booking, $profile] = $this->lockedOwnedBooking($id);
            if ($booking->status !== 'pending') {
                throw ValidationException::withMessages(['message' => 'Only pending requests can be declined.']);
            }
            $booking->update(['status' => 'rejected']);
            $notifier->record($booking, $booking->customer_id, $profile->user_id, 'booking_rejected', "booking_rejected:{$booking->id}");
        });

        return redirect()->back()->with('message', 'Request declined.');
    }

    // 4. Provider requests client confirmation of finished work.
    public function complete(Request $request, $id, NotificationRecorder $notifier)
    {
        DB::transaction(function () use ($id, $notifier) {
            [$booking, $profile] = $this->lockedOwnedBooking($id);
            if ($booking->status === 'completion_requested') {
                return;
            }
            if (!in_array($booking->status, ['confirmed', 'in_progress', 'completion_disputed'], true)) {
                throw ValidationException::withMessages(['message' => 'Only confirmed or disputed work can be submitted for client confirmation.']);
            }

            $booking->update(['status' => 'completion_requested', 'completion_requested_at' => now()]);
            $conversation = Conversation::firstOrCreate(
                ['booking_id' => $booking->id],
                ['sender_id' => $booking->customer_id, 'receiver_id' => $profile->user_id]
            );
            $message = Message::create([
                'conversation_id' => $conversation->id,
                'sender_id' => $profile->user_id,
                'content' => 'The provider has finished the work. Please confirm completion in your booking details or report an issue.',
            ]);
            $notifier->record($booking, $booking->customer_id, $profile->user_id, 'completion_requested', "completion_requested:{$message->id}");
        });

        return redirect()->back()->with('message', 'Client confirmation requested. Payment is not yet recorded.');
    }

    private function lockedOwnedBooking($id): array
    {
        $profileId = Booking::findOrFail($id)->repairer_profile_id;
        // Lock the provider row first so approvals for different requests at one slot serialize.
        $profile = RepairerProfile::whereKey($profileId)->lockForUpdate()->firstOrFail();
        abort_unless($profile->user_id === Auth::id(), 403);
        $booking = Booking::whereKey($id)->lockForUpdate()->firstOrFail();

        return [$booking, $profile];
    }

    public function storeReview(Request $request, $id)
    {
        $validated = $request->validate([
            'rating' => 'required|integer|min:1|max:5',
            'comment' => 'nullable|string|max:500',
        ]);

        try {
            $repairerUserId = DB::transaction(function () use ($request, $id, $validated) {
                $booking = Booking::with('repairerProfile')->lockForUpdate()->findOrFail($id);
                abort_unless($request->user()->user_id === $booking->customer_id, 403);
                if ($booking->status !== 'completed' || !$booking->client_accepted_at) {
                    throw ValidationException::withMessages(['message' => 'Only client-accepted work can be reviewed.']);
                }
                if (Review::where('booking_id', $booking->id)->exists()) {
                    throw ValidationException::withMessages(['message' => 'This job has already been reviewed.']);
                }

                Review::create([
                    'booking_id' => $booking->id,
                    'customer_id' => $request->user()->user_id,
                    'repairer_id' => $booking->repairerProfile->user_id,
                    'rating' => $validated['rating'],
                    'comment' => $validated['comment'] ?? null,
                ]);

                return $booking->repairerProfile->user_id;
            });
        } catch (UniqueConstraintViolationException) {
            throw ValidationException::withMessages(['message' => 'This job has already been reviewed.']);
        }

        $newRating = $this->recalculateRating($repairerUserId);

        return redirect()->back()->with('success', "Review submitted! New Rating: {$newRating}");
    }

    /**
     * Helper to force-update the rating in the database
     */
    private function recalculateRating($repairerUserId)
    {
        // Calculate Average
        $newAverage = \App\Models\Review::where('repairer_id', $repairerUserId)->avg('rating');
        $finalRating = round($newAverage, 1);

        // NUCLEAR UPDATE: Direct SQL command
        \App\Models\RepairerProfile::where('user_id', $repairerUserId)
            ->update(['rating' => $finalRating]);

        return $finalRating;
    }
}
