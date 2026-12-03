<?php

namespace App\Services;

use App\Models\RepairerAvailability;
use App\Models\RepairerProfile;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class WeeklyAvailability
{
    public function schedule(RepairerProfile $profile): array
    {
        $saved = $profile->availabilities->keyBy('day_of_week');

        return array_map(function (int $day) use ($saved) {
            $row = $saved->get($day);
            $hours = self::bookableHours($row);

            return [
                'day_of_week' => $day,
                'start_time' => $hours['open'] ?? '09:00',
                'end_time' => $hours['close'] ?? '17:00',
                'is_active' => $hours !== null && (bool) $row->is_active,
            ];
        }, range(0, 6));
    }

    public static function bookableHours(?RepairerAvailability $row): ?array
    {
        if (! $row || ! self::validClock($row->start_time) || ! self::validClock($row->end_time)) {
            return null;
        }

        // Bookings start on a whole minute. Round older opening seconds up and closing seconds down.
        $openingMinute = self::minutes($row->start_time) + ((int) substr($row->start_time, 6, 2) > 0 ? 1 : 0);
        if ($openingMinute >= 24 * 60) {
            return null;
        }

        return ['open' => sprintf('%02d:%02d', intdiv($openingMinute, 60), $openingMinute % 60), 'close' => substr($row->end_time, 0, 5)];
    }

    private static function validClock(string $time): bool
    {
        return preg_match('/\A(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?\z/', $time) === 1;
    }

    public function configured(RepairerProfile $profile): bool
    {
        return collect($this->schedule($profile))->contains(fn (array $day) => $day['is_active']
            && self::minutes($day['end_time']) - self::minutes($day['start_time']) >= BookingSlot::DURATION_MINUTES);
    }

    public function save(Request $request, RepairerProfile $profile, bool $requireWorkingDay = false): void
    {
        $schedule = $request->validate([
            'schedule' => ['required', 'array', 'size:7'],
            'schedule.*.day_of_week' => ['required', 'integer', 'between:0,6', 'distinct'],
            'schedule.*.start_time' => ['required', 'date_format:H:i'],
            'schedule.*.end_time' => ['required', 'date_format:H:i'],
            'schedule.*.is_active' => ['required', 'boolean'],
        ])['schedule'];

        $errors = [];
        foreach ($schedule as $index => $day) {
            $duration = self::minutes($day['end_time']) - self::minutes($day['start_time']);
            if ($duration <= 0) {
                $errors["schedule.{$index}.end_time"] = 'Closing time must be after opening time.';
            } elseif ($day['is_active'] && $duration < BookingSlot::DURATION_MINUTES) {
                $errors["schedule.{$index}.end_time"] = 'A working day needs at least one hour.';
            }
        }

        if ($requireWorkingDay && ! collect($schedule)->contains(fn (array $day) => (bool) $day['is_active'])) {
            $errors['schedule'] = 'Select at least one working day or choose Set Up Later.';
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        DB::transaction(function () use ($profile, $schedule) {
            $locked = RepairerProfile::whereKey($profile->id)->lockForUpdate()->firstOrFail();
            foreach ($schedule as $day) {
                $locked->availabilities()->updateOrCreate(
                    ['day_of_week' => $day['day_of_week']],
                    ['start_time' => $day['start_time'], 'end_time' => $day['end_time'], 'is_active' => $day['is_active']],
                );
            }
        });
    }

    private static function minutes(string $time): int
    {
        [$hours, $minutes] = explode(':', $time);

        return 60 * (int) $hours + (int) $minutes;
    }
}
