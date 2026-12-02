<?php

namespace App\Support;

use App\Models\Booking;
use App\Models\User;
use Illuminate\Support\Collection;

class ConversationSummaries
{
    public static function forUser(User $user): Collection
    {
        // Conversation order follows the latest actual message, not booking creation.
        return Booking::with(['conversation.messages' => function ($query) {
            $query->orderByDesc('created_at')->orderByDesc('id')->limit(1);
        }, 'customer:user_id,name', 'repairerProfile:id,user_id,business_name', 'repairerProfile.user:user_id,name'])

            ->where('status', '!=', 'pending')

            ->where(function ($q) use ($user) {
                $q->where('customer_id', $user->user_id)
                    ->orWhereHas('repairerProfile', function ($q2) use ($user) {
                        $q2->where('user_id', $user->user_id);
                    });
            })
            ->get()
            ->map(function ($booking) use ($user) {
                $isMeCustomer = $booking->customer_id === $user->user_id;

                if ($isMeCustomer) {
                    $otherUserName = $booking->repairerProfile->business_name
                        ?? $booking->repairerProfile->user->name
                        ?? 'Repairer';
                } else {
                    $otherUserName = $booking->customer->name ?? 'Customer';
                }

                $chat = $booking->conversation;
                $lastMsg = $chat ? $chat->messages->first() : null;

                return [
                    'id' => $chat ? $chat->id : 'new_' . $booking->id,
                    'booking_id' => $booking->id,
                    'other_user_name' => $otherUserName,
                    'service_type' => $booking->service_type,
                    'last_message_content' => $lastMsg?->content,
                    'last_message_time' => $lastMsg?->created_at?->diffForHumans(),
                    'last_message_at' => $lastMsg?->created_at?->toISOString(),
                    'last_message_id' => $lastMsg?->id,
                ];
            })
            ->sort(function ($a, $b) {
                $byTime = strcmp($b['last_message_at'] ?? '', $a['last_message_at'] ?? '');
                return $byTime ?: (($b['last_message_id'] ?? 0) <=> ($a['last_message_id'] ?? 0));
            })->values();
    }
}
