<?php

namespace App\Http\Controllers;

use App\Models\Booking;
use Illuminate\Http\Request;
use Inertia\Inertia;

class PaymentHistoryController extends Controller
{
    public function __invoke(Request $request)
    {
        $mode = $request->query('mode', 'client');
        $status = $request->query('status', 'all');
        abort_unless(in_array($mode, ['client', 'provider'], true), 404);
        abort_unless(in_array($status, ['all', 'method_selected', 'pending_confirmation', 'confirmed'], true), 404);

        $user = $request->user();
        if ($mode === 'provider') {
            $profile = $user->repairerProfile()->first(['id']);
            abort_unless($profile, 403);
            $bookings = $profile->bookingsAsRepairer()->with('customer:user_id,name');
        } else {
            $bookings = $user->bookingsAsCustomer()->with('repairerProfile:id,business_name');
        }

        $summary = $mode === 'provider' ? (clone $bookings)->getQuery()->toBase()
            ->selectRaw('COUNT(CASE WHEN provider_payment_confirmed_at IS NOT NULL THEN 1 END) AS confirmed')
            ->selectRaw('COUNT(CASE WHEN provider_payment_confirmed_at IS NULL AND client_payment_reported_at IS NOT NULL THEN 1 END) AS pending')
            ->selectRaw('COUNT(CASE WHEN provider_payment_confirmed_at IS NULL AND client_payment_reported_at IS NULL AND payment_method IS NOT NULL THEN 1 END) AS selected')
            ->first() : null;

        // These are the workflow's stored milestones. Booking completion alone is not a payment record.
        match ($status) {
            'confirmed' => $bookings->whereNotNull('provider_payment_confirmed_at'),
            'pending_confirmation' => $bookings->whereNull('provider_payment_confirmed_at')
                ->whereNotNull('client_payment_reported_at'),
            'method_selected' => $bookings->whereNull('provider_payment_confirmed_at')
                ->whereNull('client_payment_reported_at')->whereNotNull('payment_method'),
            'all' => $bookings->where(fn ($query) => $query->whereNotNull('payment_method')
                ->orWhereNotNull('client_payment_reported_at')->orWhereNotNull('provider_payment_confirmed_at')),
        };

        $records = $bookings->orderByRaw('COALESCE(provider_payment_confirmed_at, client_payment_reported_at, client_accepted_at) DESC')
            ->orderByDesc('id')
            ->simplePaginate(20, [
                'id', 'customer_id', 'repairer_profile_id', 'service_type', 'payment_method',
                'client_accepted_at', 'client_payment_reported_at', 'provider_payment_confirmed_at',
            ])
            ->appends(['mode' => $mode, 'status' => $status])
            ->through(fn (Booking $booking) => [
                'booking_id' => $booking->id,
                'service' => $booking->service_type,
                'counterpart' => $mode === 'provider' ? $booking->customer?->name : $booking->repairerProfile?->business_name,
                'method' => $booking->payment_method,
                'status' => match (true) {
                    $booking->provider_payment_confirmed_at !== null => 'confirmed',
                    $booking->client_payment_reported_at !== null => 'pending_confirmation',
                    default => 'method_selected',
                },
                'work_accepted_at' => $booking->client_accepted_at?->toIso8601String(),
                'reported_at' => $booking->client_payment_reported_at?->toIso8601String(),
                'confirmed_at' => $booking->provider_payment_confirmed_at?->toIso8601String(),
            ]);

        Inertia::encryptHistory();

        return Inertia::render('PaymentHistory', [
            'mode' => $mode,
            'status' => $status,
            'records' => $records,
            'summary' => $summary ? [
                'confirmed' => (int) $summary->confirmed,
                'pending_confirmation' => (int) $summary->pending,
                'method_selected' => (int) $summary->selected,
            ] : null,
        ])->toResponse($request)->header('Cache-Control', 'private, no-store');
    }
}
