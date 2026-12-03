<?php

namespace App\Services;

use App\Models\Booking;
use App\Models\RepairerAvailability;
use Carbon\CarbonImmutable;
use Illuminate\Database\Eloquent\Builder;

class BookingSlot
{
    public const DURATION_MINUTES = 60;

    private const RESERVED = ['confirmed', 'in_progress', 'completion_requested', 'completion_disputed', 'completed'];

    public function fromInput(string $value): CarbonImmutable
    {
        return CarbonImmutable::createFromFormat('!Y-m-d H:i', $value, config('app.timezone'));
    }

    public function end(CarbonImmutable $start): CarbonImmutable
    {
        return $start->addMinutes(self::DURATION_MINUTES);
    }

    public function bookingEnd(Booking $booking): CarbonImmutable
    {
        // Older bookings omitted the end time. Reserve one hour from their saved start.
        return $booking->end_time?->toImmutable() ?? $this->end($booking->scheduled_at->toImmutable());
    }

    private function workingDay(int $profileId, CarbonImmutable $date, bool $locked = false): ?array
    {
        $schedule = RepairerAvailability::where('repairer_profile_id', $profileId)
            ->where('day_of_week', $date->dayOfWeek)
            ->where('is_active', true)
            ->when($locked, fn (Builder $query) => $query->lockForUpdate())
            ->first();

        return WeeklyAvailability::bookableHours($schedule);
    }

    private function hoursError(?array $schedule, CarbonImmutable $start): ?string
    {
        if ($start->lessThanOrEqualTo(CarbonImmutable::now(config('app.timezone')))) {
            return 'Choose a future booking time.';
        }
        if (! $schedule) {
            return 'This provider is not available on the selected day.';
        }

        $open = $this->fromInput($start->toDateString().' '.$schedule['open']);
        $close = $this->fromInput($start->toDateString().' '.$schedule['close']);
        if ($start->lt($open) || $this->end($start)->gt($close)) {
            return 'Choose a one-hour appointment within the provider’s working hours.';
        }

        return null;
    }

    public function error(int $profileId, CarbonImmutable $start, bool $locked = false): ?string
    {
        $hoursError = $this->hoursError($this->workingDay($profileId, $start, $locked), $start);
        if ($hoursError !== null) {
            return $hoursError;
        }

        $conflict = $this->reservations($profileId, $start, $this->end($start))
            ->when($locked, fn (Builder $query) => $query->lockForUpdate())
            ->first(['id']);

        return $conflict ? 'This time is already booked.' : null;
    }

    public function availableStarts(int $profileId, CarbonImmutable $date, ?string $preferredTime): array
    {
        $schedule = $this->workingDay($profileId, $date);
        if (! $schedule) {
            return [];
        }

        $dateKey = $date->toDateString();
        $opening = $this->fromInput($dateKey.' '.$schedule['open']);
        $closing = $this->fromInput($dateKey.' '.$schedule['close']);
        $bookings = $this->reservations($profileId, $opening, $closing)->get(['scheduled_at', 'end_time']);
        $starts = [];
        for ($start = $opening; $this->end($start)->lte($closing); $start = $this->end($start)) {
            $starts[$start->format('H:i')] = $start;
        }
        if ($preferredTime !== null) {
            $starts[$preferredTime] = $this->fromInput($dateKey.' '.$preferredTime);
        }
        ksort($starts);

        return array_values(array_keys(array_filter($starts, function (CarbonImmutable $start) use ($schedule, $bookings) {
            return $this->hoursError($schedule, $start) === null
                && ! $bookings->contains(fn (Booking $booking) => $booking->scheduled_at->lt($this->end($start))
                    && $this->bookingEnd($booking)->gt($start));
        })));
    }

    private function reservations(int $profileId, CarbonImmutable $start, CarbonImmutable $end): Builder
    {
        return Booking::where('repairer_profile_id', $profileId)
            ->whereIn('status', self::RESERVED)
            ->where('scheduled_at', '<', $end->toDateTimeString())
            ->where(fn (Builder $query) => $query->where('end_time', '>', $start->toDateTimeString())
                ->orWhere(fn (Builder $legacy) => $legacy->whereNull('end_time')
                    ->where('scheduled_at', '>', $start->subMinutes(self::DURATION_MINUTES)->toDateTimeString())));
    }
}
