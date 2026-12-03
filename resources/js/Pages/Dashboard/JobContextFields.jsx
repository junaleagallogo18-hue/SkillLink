import React, { useEffect, useRef, useState } from 'react';
import { FiCrosshair, FiMapPin } from 'react-icons/fi';
import JobPinPicker from './JobPinPicker';
import { manilaDateInput } from '../../manilaTime';

const action = 'min-h-11 rounded-xl border border-[#cbdcf6] bg-white px-3 py-2 text-sm font-semibold text-[#0753be]';
const input = 'mt-1 block w-full min-w-0 rounded-xl border border-[#d0d9e5] bg-white p-2.5 text-sm';

function errorMessage(error) {
    return Object.values(error.response?.data?.errors || {})[0]?.[0] || 'The location could not be checked. Try again.';
}

export function JobLocationEditor({ value, accountLocation, onConfirm, onCancel }) {
    const [latitude, setLatitude] = useState(value.latitude ?? '');
    const [longitude, setLongitude] = useState(value.longitude ?? '');
    const [address, setAddress] = useState(value.address || '');
    const [showMap, setShowMap] = useState(Boolean(value.area));
    const [accuracy, setAccuracy] = useState(null);
    const [feedback, setFeedback] = useState('');
    const [busy, setBusy] = useState('');
    const request = useRef(0);
    useEffect(() => () => { request.current += 1; }, []);

    const coordinate = (v, max) => v !== '' && Number.isFinite(Number(v)) && Math.abs(Number(v)) <= max;
    const validPin = coordinate(latitude, 90) && coordinate(longitude, 180);

    function placePin(lat, lng, label = '') {
        request.current += 1;
        setBusy('');
        setLatitude(lat);
        setLongitude(lng);
        setAddress(label);
        setFeedback('');
        setAccuracy(null);
        setShowMap(true);
    }

    function useDevice() {
        setShowMap(true);
        if (!navigator.geolocation) {
            setFeedback('Device location is unavailable. Choose the job pin on the map.');
            return;
        }
        const id = ++request.current;
        setFeedback('');
        setBusy('gps');
        navigator.geolocation.getCurrentPosition(position => {
            if (request.current !== id) return;
            const { latitude, longitude, accuracy } = position.coords;
            placePin(latitude, longitude);
            setAccuracy(accuracy);
        }, error => {
            if (request.current !== id) return;
            setBusy('');
            setFeedback(error.code === 1 ? 'Location permission was denied. Choose the job pin on the map.'
                : 'Device location could not be found. Try again or choose the pin manually.');
        }, { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 });
    }

    async function resolve(suggestAddress) {
        if (!validPin || busy) return;
        const id = ++request.current;
        setBusy(suggestAddress ? 'address' : 'confirm');
        setFeedback('');
        try {
            const { data } = await window.axios.post('/job-location/resolve', {
                latitude: Number(latitude), longitude: Number(longitude), suggest_address: suggestAddress,
            }, { headers: { Accept: 'application/json' } });
            if (request.current !== id) return;
            if (suggestAddress) {
                if (data.address) setAddress(data.address);
                else setFeedback('An address could not be suggested. Enter a street address or landmark.');
            } else {
                onConfirm({ latitude: Number(latitude), longitude: Number(longitude), address: address.trim(),
                    area: data.area, areaLabel: data.area_label });
            }
        } catch (error) {
            if (request.current === id) setFeedback(errorMessage(error));
        } finally {
            if (request.current === id) setBusy('');
        }
    }

    return <section aria-label="Set job location" className="sl-surface-card min-w-0 space-y-3 rounded-2xl p-4">
        <h3 className="text-base font-bold">Set job location</h3>
        <div className="grid gap-2">
            <button type="button" onClick={useDevice} disabled={busy === 'gps'} className={action}><FiCrosshair className="mr-1 inline" aria-hidden="true" />{busy === 'gps' ? 'Finding location…' : 'Use My Current Location'}</button>
            <button type="button" onClick={() => { request.current += 1; setBusy(''); setShowMap(true); }} className={action}><FiMapPin className="mr-1 inline" aria-hidden="true" />Choose Another Location</button>
            {accountLocation?.latitude != null && accountLocation?.longitude != null && <button type="button" className={action} onClick={() => placePin(accountLocation.latitude, accountLocation.longitude, accountLocation.address || '')}>Use saved account location</button>}
        </div>
        {showMap && <>
            {accuracy !== null && <p className="text-sm text-slate-700">Estimated accuracy: {Math.round(accuracy)} m. Check the pin before confirming.</p>}
            <JobPinPicker latitude={validPin ? Number(latitude) : null} longitude={validPin ? Number(longitude) : null} accountLocation={accountLocation} onChange={placePin} />
            <details className="text-sm"><summary className="cursor-pointer font-semibold">Enter coordinates manually</summary>
                <div className="mt-2 grid grid-cols-2 gap-2">
                    <label>Latitude<input className={input} inputMode="decimal" value={latitude} onChange={event => placePin(event.target.value, longitude)} /></label>
                    <label>Longitude<input className={input} inputMode="decimal" value={longitude} onChange={event => placePin(latitude, event.target.value)} /></label>
                </div>
            </details>
            <label className="block text-sm font-semibold">Job address or landmark<input className={input} maxLength={255} value={address} onChange={event => setAddress(event.target.value)} /></label>
            <button type="button" className={action} disabled={!validPin || Boolean(busy)} onClick={() => resolve(true)}>Suggest address</button>
            <p className="text-xs text-slate-600">Address suggestions use OpenStreetMap. Check the address or enter a landmark.</p>
        </>}
        {feedback && <p role="alert" className="text-sm text-red-800">{feedback}</p>}
        {showMap && <button type="button" className="block min-h-11 w-full rounded-xl bg-[#0965e8] px-3 py-2 text-sm font-bold text-white disabled:opacity-50" disabled={!validPin || !address.trim() || Boolean(busy)} onClick={() => resolve(false)}>{busy === 'confirm' ? 'Checking coverage…' : 'Confirm Job Location'}</button>}
        {onCancel && <button type="button" className={action} onClick={onCancel}>Cancel change</button>}
    </section>;
}

export default function JobContextFields({ value, onChange, onEdit }) {
    const update = patch => onChange(current => ({ ...current, ...patch }));
    return <section aria-label="Confirmed job location and time" className="sl-discovery-fields min-w-0 rounded-2xl p-4 text-sm">
        <h3 className="text-base font-bold">Confirmed job location</h3>
        <p className="mt-1 break-words">{value.address}</p>
        <p className="text-xs text-slate-700">{value.areaLabel}</p>
        <button type="button" onClick={onEdit} className={`mt-2 ${action}`}>Change Location</button>
        <div className="mt-3 grid grid-cols-2 gap-2">
            <label className="min-w-0">Date (optional)<input type="date" min={manilaDateInput()} value={value.date} onChange={event => update({ date: event.target.value })} className={input} /></label>
            <label className="min-w-0">Time (Philippine time)<input type="time" value={value.time} onChange={event => update({ time: event.target.value })} className={input} /></label>
        </div>
        <p className="mt-2 text-xs text-slate-700">Choose a date and time to check one-hour appointment availability.</p>
    </section>;
}
