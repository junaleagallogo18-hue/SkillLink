import '../skilllink.css';
import React, { useState, useMemo, useEffect } from 'react';
import JobPinPicker from '../Pages/Dashboard/JobPinPicker';

function manilaNow() {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Manila', year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date()).map(part => [part.type, part.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, hour: Number(parts.hour) };
}

export default function BookingModal({ repairer, user, onClose, onConfirm, jobContext = {}, pilotAreas = {} }) {
    const [date, setDate] = useState('');
    const [time, setTime] = useState('');
    const [notes, setNotes] = useState('');
    const [error, setError] = useState('');
    const [submitError, setSubmitError] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [jobArea, setJobArea] = useState('');
    const [jobAddress, setJobAddress] = useState('');
    const [jobLatitude, setJobLatitude] = useState(null);
    const [jobLongitude, setJobLongitude] = useState(null);
    const [showJobMap, setShowJobMap] = useState(false);

    useEffect(() => {
        if (!repairer) return;
        setJobArea((repairer.repairer_profile?.service_areas || []).includes(jobContext.area) ? jobContext.area : '');
        setJobAddress(jobContext.address || '');
        setJobLatitude(jobContext.latitude ?? null);
        setJobLongitude(jobContext.longitude ?? null);
        setShowJobMap(false);
        setDate(jobContext.date || '');
        setTime(jobContext.time || '');
    }, [repairer?.repairer_profile?.id]);

    const hasJobPin = jobLatitude != null && jobLongitude != null;
    const matchesSuggestedPin = hasJobPin && jobArea === jobContext.area
        && jobLatitude === jobContext.latitude && jobLongitude === jobContext.longitude;
    const distance = matchesSuggestedPin ? repairer?.suggestion?.distance_km ?? null : null;
    const availabilities = repairer?.repairer_profile?.availabilities || [];

    // HANDLERS
    const handleDateChange = (e) => {
        const selectedDate = e.target.value;
        setError('');
        setTime('');
        if (!selectedDate) { setDate(''); return; }

        const dateObj = new Date(selectedDate);
        if (selectedDate < manilaNow().date) {
            setError('You cannot select a date in the past.');
            setDate(selectedDate);
            return;
        }

        const dayIndex = dateObj.getUTCDay();
        const dayName = dateObj.toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
        const dayRule = availabilities.find(a => parseInt(a.day_of_week) === dayIndex);

        if (!dayRule || !dayRule.is_active) {
            setError(`Repairer is not available on ${dayName}s.`);
            setDate(selectedDate);
            return;
        }
        setDate(selectedDate);
    };

    const availableSlots = useMemo(() => {
        if (!date || error) return [];
        const dateObj = new Date(date);
        const dayIndex = dateObj.getUTCDay();
        const dayRule = availabilities.find(a => parseInt(a.day_of_week) === dayIndex);
        if (!dayRule || !dayRule.is_active) return [];

        const startTime = dayRule.start_time.slice(0, 5);
        const endTime = dayRule.end_time.slice(0, 5);
        const now = manilaNow();
        const isToday = date === now.date;

        const slots = [];
        for (let h = 0; h < 24; h++) {
            if (isToday && h <= now.hour) continue;
            const hourString = h.toString().padStart(2, '0') + ':00';
            if (hourString < startTime || hourString >= endTime) continue;
            slots.push(hourString);
        }
        return slots;
    }, [date, availabilities, error]);

    const formatTime = (time24) => {
        const [hour, minute] = time24.split(':');
        const h = parseInt(hour, 10);
        const ampm = h >= 12 ? 'PM' : 'AM';
        const h12 = h % 12 || 12;
        return `${h12}:${minute} ${ampm}`;
    };

    const handleSubmit = (e) => {
        e.preventDefault();
        if (error || submitting) return;
        if (jobLatitude == null || jobLongitude == null) { setSubmitError('Choose the job pin before sending the request.'); return; }
        setSubmitting(true);
        setSubmitError('');
        onConfirm({ date, time, notes, jobArea, jobAddress, jobLatitude, jobLongitude }, {
            onError: message => setSubmitError(message),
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
                            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2" htmlFor="booking-job-area">Job area</label>
                            <select id="booking-job-area" required value={jobArea} onChange={event => setJobArea(event.target.value)} className="w-full rounded-xl border bg-white text-sm">
                                <option value="">Choose a pilot area</option>
                                {Object.entries(pilotAreas).filter(([slug]) => (repairer.repairer_profile?.service_areas || []).includes(slug)).map(([slug, label]) => <option key={slug} value={slug}>{label}</option>)}
                            </select>
                            <label className="mt-3 block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2" htmlFor="booking-job-address">Job address or landmark</label>
                            <input id="booking-job-address" required maxLength={255} value={jobAddress} onChange={event => { setJobAddress(event.target.value); setJobLatitude(null); setJobLongitude(null); }} className="w-full rounded-xl border bg-white text-sm" placeholder="Where should the provider go?" />
                            <p className="mt-1 text-xs text-gray-500">The assigned provider can view the job address and pin when you send the request.</p>
                            {user?.location?.latitude != null && user?.location?.longitude != null && <button type="button" onClick={() => { setJobAddress(user.location.address || ''); setJobLatitude(Number(user.location.latitude)); setJobLongitude(Number(user.location.longitude)); setShowJobMap(true); }} className="mt-2 rounded-lg border border-[#cbdcf6] px-3 py-2 text-xs font-semibold text-[#0965e8]">Start from saved account location (edit pin)</button>}
                            <button type="button" onClick={() => setShowJobMap(open => !open)} className="mt-2 ml-2 rounded-lg border border-[#cbdcf6] px-3 py-2 text-xs font-semibold text-[#0965e8]">{showJobMap ? 'Hide pin editor' : 'Edit job pin'}</button>
                            {(!hasJobPin || showJobMap) && <div className="mt-3"><JobPinPicker latitude={jobLatitude} longitude={jobLongitude} accountLocation={user?.location} onChange={(lat, lng) => { setJobLatitude(lat); setJobLongitude(lng); setShowJobMap(true); }} /></div>}
                            {!hasJobPin && <p role="status" className="mt-2 text-xs text-amber-800">Choose an exact job pin to send a booking request.</p>}
                        </div>
                        <div>
                            <label htmlFor="booking-date" className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">Select Date</label>
                            <input id="booking-date" type="date" required aria-invalid={Boolean(error)} min={new Date().toISOString().split('T')[0]} className={`w-full rounded-xl font-medium border-2 ${error ? 'border-red-500 text-red-600' : 'border-gray-200 focus:border-black'}`} value={date} onChange={handleDateChange} />
                            {error && <p role="alert" className="text-red-800 text-xs mt-2 font-bold">{error}</p>}
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-gray-500 uppercase tracking-wider mb-2">Available Times</label>
                            {!date ? (<p className="text-sm text-[var(--sl-text-muted)]">Please select a date first.</p>) : availableSlots.length === 0 ? (error ? null : <p className="text-sm text-red-800 italic">No available slots.</p>) : (<div className="grid grid-cols-4 gap-2">{availableSlots.map(slot => (<button key={slot} type="button" onClick={() => setTime(slot)} aria-pressed={time === slot} className="sl-slot px-1 text-xs">{formatTime(slot)}</button>))}</div>)}
                        </div>
                        <div>
                            <label htmlFor="booking-description" className="block text-xs font-bold text-gray-600 uppercase tracking-wider mb-2">Problem Description</label>
                            <textarea id="booking-description" className="w-full rounded-xl border bg-white focus:border-black focus:ring-black text-sm" rows="3" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Describe the issue... (e.g. leaking pipe under sink)"></textarea>
                        </div>
                        <div className="pt-2">
                            {submitError && <p role="alert" className="text-sm text-red-700">{submitError}</p>}
                            <button type="submit" disabled={!jobArea || !jobAddress.trim() || !hasJobPin || !date || !availableSlots.includes(time) || !!error || submitting} className="w-full py-4 bg-[#0965e8] text-white font-bold text-lg rounded-xl shadow-sm hover:bg-[#0753be] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"><span>{submitting ? 'Sending request…' : 'Send Request'}</span><svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14 5l7 7m0 0l-7 7m7-7H3" /></svg></button>
                        </div>
                </form>
            </div>
        </div>
    );
}
