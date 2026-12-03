import React, { useId, useState } from 'react';
import { useForm } from '@inertiajs/react';

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const timeClass = 'block min-w-0 w-full rounded-lg border border-[var(--sl-control-border)] bg-white px-2 py-2 text-sm';

function minutes(value) {
    const [hour, minute] = value.split(':').map(Number);
    return hour * 60 + minute;
}

function hoursError(open, close, active) {
    if (!open || !close) return 'Enter opening and closing times.';
    if (minutes(close) <= minutes(open)) return 'Closing time must be after opening time.';
    if (active && minutes(close) - minutes(open) < 60) return 'A working day needs at least one hour.';
    return '';
}

export default function WeeklyAvailabilityEditor({ schedule, setup = false }) {
    const id = useId();
    const { data, setData, put, processing, errors, clearErrors } = useForm({ schedule });
    const [commonStart, setCommonStart] = useState('09:00');
    const [commonEnd, setCommonEnd] = useState('17:00');
    const [commonError, setCommonError] = useState('');
    const [status, setStatus] = useState('');
    const selected = data.schedule.some(day => day.is_active);
    const hasInvalidDay = data.schedule.some(day => hoursError(day.start_time, day.end_time, day.is_active));

    function update(index, changes) {
        setStatus('');
        clearErrors();
        setData('schedule', data.schedule.map((day, position) => position === index ? { ...day, ...changes } : day));
    }

    function applyCommonHours() {
        const error = hoursError(commonStart, commonEnd, true);
        setCommonError(error);
        if (error) return;
        clearErrors();
        setData('schedule', data.schedule.map(day => day.is_active ? { ...day, start_time: commonStart, end_time: commonEnd } : day));
        setStatus('Hours applied to selected days. Save to publish them.');
    }

    function save(event) {
        event.preventDefault();
        if (hasInvalidDay || (setup && !selected) || processing) return;
        setStatus('');
        put(setup ? '/onboarding/availability' : '/repairer/availability', {
            preserveScroll: true,
            onSuccess: () => setStatus('Weekly availability saved.'),
        });
    }

    return <form onSubmit={save} className="sl-surface-card min-w-0 space-y-4 rounded-xl p-4 sm:p-5">
        <div>
            <h2 className="text-lg font-bold">Weekly availability</h2>
            <p className="mt-1 text-sm text-slate-600">Select the days you work and set your hours in Philippine time. Each appointment lasts one hour.</p>
        </div>
        <fieldset disabled={processing} className="min-w-0 rounded-lg border border-[var(--sl-border)] p-3">
            <legend className="px-1 text-sm font-semibold">Apply the same hours to selected days</legend>
            <div className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
                <label className="min-w-0 text-xs font-medium">Opening time<input className={timeClass} type="time" value={commonStart} onChange={event => { setCommonStart(event.target.value); setCommonError(''); }} /></label>
                <label className="min-w-0 text-xs font-medium">Closing time<input className={timeClass} type="time" value={commonEnd} onChange={event => { setCommonEnd(event.target.value); setCommonError(''); }} /></label>
                <button type="button" onClick={applyCommonHours} disabled={!selected} className="col-span-2 min-h-10 rounded-lg border border-[var(--sl-control-border)] px-3 text-sm font-semibold disabled:opacity-50 sm:col-span-1">Apply hours</button>
            </div>
            {commonError && <p role="alert" className="mt-2 text-sm text-red-800">{commonError}</p>}
        </fieldset>
        <fieldset disabled={processing} className="min-w-0 divide-y divide-[var(--sl-border)]">
            <legend className="sr-only">Working days</legend>
            {data.schedule.map((day, index) => {
                const name = weekdays[day.day_of_week];
                const error = errors[`schedule.${index}.end_time`] || errors[`schedule.${index}.start_time`]
                    || errors[`schedule.${index}.day_of_week`] || errors[`schedule.${index}.is_active`]
                    || hoursError(day.start_time, day.end_time, day.is_active);
                const errorId = `${id}-day-${index}-error`;
                return <div key={day.day_of_week} className="grid min-w-0 grid-cols-1 items-center gap-2 py-3 sm:grid-cols-[8rem_minmax(0,1fr)]">
                    <label className="flex min-h-8 items-center gap-2 font-semibold">
                        <input type="checkbox" checked={day.is_active} onChange={event => update(index, { is_active: event.target.checked })} className="rounded text-[#0965e8]" /> {name}
                    </label>
                    {(day.is_active || error) ? <div className="grid min-w-0 grid-cols-2 gap-2">
                        <label className="min-w-0 text-xs font-medium">Opens<input type="time" aria-label={name + ' opening time'} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className={timeClass} value={day.start_time} onChange={event => update(index, { start_time: event.target.value })} /></label>
                        <label className="min-w-0 text-xs font-medium">Closes<input type="time" aria-label={name + ' closing time'} aria-invalid={Boolean(error)} aria-describedby={error ? errorId : undefined} className={timeClass} value={day.end_time} onChange={event => update(index, { end_time: event.target.value })} /></label>
                        {error && <p id={errorId} className="col-span-2 text-sm text-red-800">{error}</p>}
                    </div> : <span className="text-sm text-slate-600">Unavailable</span>}
                </div>;
            })}
        </fieldset>
        {!selected && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">With no working days, customers cannot send new booking requests. You can still manage existing bookings.</p>}
        {errors.schedule && <p role="alert" className="text-sm text-red-800">{errors.schedule}</p>}
        {status && <p role="status" className="text-sm font-semibold text-green-800">{status}</p>}
        <button type="submit" disabled={processing || hasInvalidDay || (setup && !selected)} className="min-h-11 w-full rounded-xl bg-[#0965e8] px-4 py-2 text-sm font-bold text-white hover:bg-[#0753be] disabled:opacity-50">{processing ? 'Saving…' : setup ? 'Save Hours and Continue' : 'Save Weekly Availability'}</button>
    </form>;
}
