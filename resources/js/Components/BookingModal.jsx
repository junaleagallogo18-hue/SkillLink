import '../skilllink.css';
import React, { useState, useEffect } from 'react';

import { manilaDateInput } from '../manilaTime';

export default function BookingModal({ repairer, serviceType, onClose, onConfirm, jobContext = {}, onChangeLocation }) {
    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [notes, setNotes] = useState('');
    const [slotResult, setSlotResult] = useState(null);
    const [retry, setRetry] = useState(0);
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const { area: jobArea, address: jobAddress, latitude: jobLatitude, longitude: jobLongitude } = jobContext;
    useEffect(() => {
        if (!repairer) return;
        setDate(jobContext.date >= manilaDateInput() ? jobContext.date : '');
        setTime(jobContext.time || '');
        setSubmitError('');
    }, [repairer?.repairer_profile?.id, jobLatitude, jobLongitude]);

    const hasJobPin = jobLatitude != null && jobLongitude != null;
    const distance = repairer?.suggestion?.distance_km ?? null;
    const providerId = repairer?.repairer_profile?.id;
    const minimumDate = manilaDateInput();
    const preferredTime = date === jobContext.date ? jobContext.time : '';
    const slotUrl = providerId && date && date >= minimumDate && jobArea && hasJobPin && serviceType
        ? `/providers/${providerId}/booking-slots` : null;
    const resultKey = slotUrl ? JSON.stringify([slotUrl, date, preferredTime, serviceType, jobArea, jobLatitude, jobLongitude, retry]) : null;
    const currentResult = slotResult?.key === resultKey ? slotResult : null;
    const availableSlots = currentResult?.slots ?? [];
    const dateError = date && date < minimumDate ? 'Choose today or a future date in Philippine time.' : '';

    useEffect(() => {
        if (!slotUrl) {
            setSlotResult(null);
            return;
        }
        const controller = new AbortController();
        window.axios.post(slotUrl, { date, service_type: serviceType, service_area: jobArea,
            job_latitude: jobLatitude, job_longitude: jobLongitude, preferred_time: preferredTime || null,
        }, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then(({ data }) => {
                if (!controller.signal.aborted) setSlotResult({ ...data, key: resultKey });
            })
            .catch(error => {
                const message = Object.values(error.response?.data?.errors || {})[0]?.[0] || 'Could not load available times. Try again.';
                if (!controller.signal.aborted) setSlotResult({ error: message, key: resultKey });
            });
        return () => controller.abort();
    }, [slotUrl, resultKey]);

    function handleDateChange(event) {
        const next = event.target.value;
        setDate(next);
        setTime(next === jobContext.date ? jobContext.time || '' : '');
        setSubmitError('');
    }

    const formatTime = (time24) => {
        const [hour, minute] = time24.split(':');
        const h = parseInt(hour, 10);
        const ampm = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${h12}:${minute} ${ampm}`;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (dateError || submitting || !availableSlots.includes(time)) return;
        if (jobLatitude == null || jobLongitude == null) { setSubmitError('Choose the job pin before sending the request.'); return; }
        setSubmitting(true);
        setSubmitError('');
        onConfirm({ date, time, notes, jobArea, jobAddress, jobLatitude, jobLongitude }, {
            onError: message => { setSubmitError(message); setRetry(value => value + 1); },
            onFinish: () => setSubmitting(false),
        });
    };

    if (!repairer) return null;

    return (
        <div className="skilllink-dialog fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-hidden">
            <div role="dialog" aria-modal="true" aria-labelledby="request-service-title" className="sl-surface-card rounded-2xl w-full max-w-lg shadow-2xl max-h-[90vh] flex flex-col">
                <header className="relative rounded-t-2xl bg-[#172335] px-6 py-4 pr-14 text-white">
                    <h3 id="request-service-title" className="text-xl font-bold">Request Service</h3>
                    <p className="text-sm">{repairer.repairer_profile.business_name}</p>
                    {distance !== null && <p className="mt-1 text-xs">About {distance} km straight-line</p>}
                    <button type="button" onClick={onClose} aria-label="Close booking" className="absolute top-4 right-4 rounded-full bg-white/90 p-2 text-black">
                        <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                    </button>
                </header>
                <form onSubmit={handleSubmit} className="sl-booking-form p-4 sm:p-6 space-y-4 overflow-y-auto">
                        <div>
                            <h4 className="text-sm font-bold">Confirmed job location</h4>
                            <p className="mt-1 break-words text-sm">{jobAddress}</p>
                            <p className="text-xs text-slate-700">{jobContext.areaLabel}</p>
                            <button type="button" onClick={() => onChangeLocation({ date, time })} disabled={submitting} className="mt-2 min-h-11 rounded-lg border border-[#cbdcf6] px-3 text-sm font-semibold text-[#0753be]">Change Location</button>
                        </div>
                        <div>
                            <label htmlFor="booking-date" className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">Select Date</label>
                            <input id="booking-date" type="date" required aria-invalid={Boolean(dateError)} min={minimumDate} className={`w-full rounded-xl font-medium border-2 ${dateError ? 'border-red-500 text-red-600' : 'border-gray-200 focus:border-black'}`} value={date} onChange={handleDateChange} />
                            {dateError && <p role="alert" className="text-red-800 text-xs mt-2 font-bold">{dateError}</p>}
                        </div>
                        <div>
                            <p className="mb-2 text-xs font-bold uppercase tracking-wider text-gray-600">Available times · Philippine time</p>
                            <p className="mb-2 text-xs text-slate-600">One-hour appointments</p>
                            {!jobArea || !date ? <p className="text-sm">Choose a job area and date.</p>
                                : !slotUrl ? null
                                : !currentResult ? <p role="status" className="text-sm">Checking available times…</p>
                                : currentResult.error ? <div className="text-sm"><p role="alert" className="text-red-800">{currentResult.error}</p><button type="button" onClick={() => setRetry(value => value + 1)} className="mt-2 font-semibold text-blue-800">Retry</button></div>
                                : !currentResult.schedule_configured ? <p className="text-sm text-amber-900">This provider has no working hours set.</p>
                                : !availableSlots.length ? <p className="text-sm text-amber-900">No available appointments on this date.</p>
                                : <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{availableSlots.map(slot => <button key={slot} type="button" onClick={() => { setTime(slot); setSubmitError(''); }} aria-pressed={time === slot} className="sl-slot px-1 text-xs">{formatTime(slot)}</button>)}</div>}
                        </div>
                        <div>
                            <label htmlFor="booking-description" className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">Problem Description</label>
                            <textarea id="booking-description" className="w-full rounded-xl border bg-white focus:border-black focus:ring-black text-sm" rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Describe the issue... (e.g. leaking pipe under sink)"></textarea>
                        </div>
                        <div className="pt-2">
                            {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
                            <button type="submit" disabled={!jobArea || !jobAddress.trim() || !hasJobPin || !date || !availableSlots.includes(time) || !!dateError || submitting} className="w-full py-4 bg-[#0965e8] text-white font-bold text-lg rounded-xl shadow-sm hover:bg-[#0753be] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"><span>{submitting ? 'Sending request…' : 'Send Request'}</span><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg></button>
                        </div>
                </form>
            </div>
        </div>
    );
}
