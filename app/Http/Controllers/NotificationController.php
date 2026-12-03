<?php

namespace App\Http\Controllers;

use App\Models\UserNotification;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

class NotificationController extends Controller
{
    public function open(Request $request, UserNotification $notification): RedirectResponse
    {
        abort_unless($notification->user_id === $request->user()->user_id, 403);
        if ($notification->tesda_qualification_id) {
            $qualification = $notification->qualification()->with('repairerProfile')->firstOrFail();
            abort_unless((int) $qualification->repairerProfile->user_id === (int) $request->user()->user_id, 403);
            if (! $notification->read_at) $notification->update(['read_at' => now()]);

            return redirect()->route('tesda.index', ['qualification' => $qualification->id]);
        }
        $booking = $notification->booking()->with('repairerProfile')->firstOrFail();
        abort_unless(in_array($request->user()->user_id, [
            $booking->customer_id,
            $booking->repairerProfile?->user_id,
        ], true), 403);

        $user = $request->user();
        $mode = $request->validate(['mode' => 'nullable|in:client,provider'])['mode'] ?? null;
        if ($mode === null || ($mode === 'provider' && ! $user->is_repairer)) {
            $mode = $booking->customer_id === $user->user_id ? 'client' : 'provider';
        }
        $destination = ['from' => 'notifications', 'mode' => $mode];

        if ($notification->type === 'booking_requested') {
            abort_unless($booking->repairerProfile?->user_id === $request->user()->user_id, 403);
            if (! $notification->read_at) $notification->update(['read_at' => now()]);
            return $booking->status === 'pending'
                ? redirect()->route('dashboard', ['tab' => 'jobs', 'job' => 'pending', 'booking' => $booking->id, ...$destination])
                : redirect()->route('bookings.show', ['id' => $booking->id, ...$destination]);
        }

        if (! $notification->read_at) $notification->update(['read_at' => now()]);

        if (in_array($notification->type, ['payment_declared', 'payment_confirmed'], true)) {
            return redirect()->route('bookings.show', ['id' => $booking->id, ...$destination, 'focus' => 'payment']);
        }

        return $notification->type === 'new_message'
            ? redirect()->route('chat.test', ['bookingId' => $booking->id, ...$destination])
            : redirect()->route('bookings.show', ['id' => $booking->id, ...$destination]);
    }
}
