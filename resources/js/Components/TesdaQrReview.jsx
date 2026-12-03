import React, { useEffect, useId, useRef, useState } from 'react';
import axios from 'axios';
import qrWorkerUrl from './tesdaQr.worker.js?worker&url';

const messages = {
    scanning: 'Scanning the private certificate…',
    detected: 'Official TESDA link validated. Open it and compare the specific qualification.',
    none: 'No QR detected. Try selecting the QR area or scan it with a phone.',
    unreadable: 'The QR was unreadable. Try selecting a tighter area or scan it with a phone.',
    unsupported: 'The link was not accepted. Use an official TESDA learner record.',
    image_error: 'The private certificate image could not be loaded.',
    decoder_error: 'The local QR decoder could not start or finish.',
    validation_error: 'The official record link could not be validated. Refresh and try again.',
    timeout: 'The QR scan took too long. Select a smaller area or scan with a phone.',
};

const initialRegion = { x: 50, y: 50, width: 45, height: 45 };

function decodeQr(image, region, signal) {
    return new Promise((resolve, reject) => {
        const asset = new URL(qrWorkerUrl, import.meta.url);
        // Vite serves modules on another port. Start the module worker from the page origin in development.
        const bootstrap = import.meta.env.DEV && asset.origin !== window.location.origin
            ? URL.createObjectURL(new Blob(['import ' + JSON.stringify(asset.href) + ';'], { type: 'text/javascript' })) : null;
        let worker;
        function finish(callback, value) {
            worker?.terminate();
            signal.removeEventListener('abort', stop);
            if (bootstrap) URL.revokeObjectURL(bootstrap);
            callback(value);
        }
        const stop = () => finish(reject, signal.reason);
        try {
            signal.throwIfAborted();
            worker = new Worker(bootstrap ?? asset.href, { type: 'module' });
            signal.addEventListener('abort', stop, { once: true });
            worker.onmessage = event => finish(resolve, event.data);
            worker.onerror = event => finish(reject, event);
            worker.postMessage({ image, region });
        } catch (error) {
            finish(reject, error);
        }
    });
}

export default function TesdaQrReview({ image, endpoint, documentId, onSelect }) {
    const [status, setStatus] = useState('');
    const [records, setRecords] = useState([]);
    const [selected, setSelected] = useState(0);
    const [region, setRegion] = useState(initialRegion);
    const [recordLink, setRecordLink] = useState('');
    const linkId = useId();
    const active = useRef(null);
    useEffect(() => () => active.current?.abort(), []);

    async function check({ area, link } = {}) {
        active.current?.abort();
        const controller = new AbortController();
        active.current = controller;
        const { signal } = controller;
        const timeout = setTimeout(() => {
            controller.abort();
            setStatus('timeout');
        }, 35000);
        const source = link ? 'record_link' : 'certificate_qr';
        setStatus('scanning');
        setSelected(0);
        setRecords([]);
        onSelect(null);
        let failure = 'image_error';
        try {
            let destinations = link ? [link] : [];
            if (!link) {
                const response = await fetch(image, { cache: 'no-store', signal });
                if (!response.ok || !response.headers.get('Content-Type')?.startsWith('image/')) {
                    throw new Error('Private certificate image unavailable');
                }
                const blob = await response.blob();
                failure = 'decoder_error';
                const result = await decodeQr(blob, area, signal);
                if (!result.destinations) {
                    setStatus(result.status);
                    return;
                }
                destinations = result.destinations;
            }
            failure = 'validation_error';
            const validated = await Promise.all(destinations.filter(value => value.length <= 2048).map(async destination => {
                const { data } = await axios.post(endpoint, { destination, document_id: documentId, source }, {
                    signal, headers: { Accept: 'application/json' },
                });
                return data;
            }));
            if (signal.aborted) return;
            const accepted = validated.filter(value => value.status === 'detected');
            setRecords(accepted);
            setStatus(accepted.length ? 'detected' : 'unsupported');
            onSelect(accepted[0] ?? null);
        } catch {
            if (!signal.aborted) setStatus(failure);
        } finally {
            clearTimeout(timeout);
        }
    }

    function adjust(key, value) {
        const next = { ...region, [key]: value };
        next.x = Math.min(next.x, 100 - next.width);
        next.y = Math.min(next.y, 100 - next.height);
        setRegion(next);
    }

    return <div className="sl-admin-notice" data-tone={status === 'detected' ? 'green' : 'blue'}>
        <h3>Certificate QR</h3>
        <p className="sl-admin-muted">Scan the certificate locally, then compare the specific TESDA qualification.</p>
        <div className="sl-admin-actions">
            <button type="button" className={status === 'detected' ? 'sl-admin-button' : 'sl-admin-primary'}
                onClick={() => check()} disabled={status === 'scanning'}>Scan certificate QR</button>
            {records[selected] && <a className="sl-admin-primary" href={records[selected].destination} target="_blank" rel="noopener noreferrer">Open TESDA Record ↗</a>}
        </div>
        <p role="status">{messages[status]}</p>
        {records.length > 1 && <label>TESDA record to compare <select value={selected} onChange={event => {
            const index = Number(event.target.value);
            setSelected(index);
            onSelect(records[index]);
        }}>{records.map((record, index) => <option key={record.destination} value={index}>Record {index + 1} · {record.host}</option>)}</select></label>}
        <details className="sl-admin-qr-options">
            <summary>Select the QR area</summary>
            <div className="sl-admin-qr-region">
                <img src={image} alt="Certificate for selecting the QR region" loading="lazy" />
                <span aria-hidden="true" style={{ left: region.x + '%', top: region.y + '%', width: region.width + '%', height: region.height + '%' }} />
            </div>
            <div className="sl-admin-qr-sliders">
                {[['x', 'Horizontal position'], ['y', 'Vertical position'], ['width', 'Width'], ['height', 'Height']].map(([key, label]) =>
                    <label key={key}>{label}<input type="range" value={region[key]}
                        min={key === 'width' || key === 'height' ? 5 : 0}
                        max={key === 'x' ? 100 - region.width : key === 'y' ? 100 - region.height : 100}
                        onChange={event => adjust(key, Number(event.target.value))} /></label>)}
            </div>
            <button type="button" className="sl-admin-button" disabled={status === 'scanning'} onClick={() => check({ area: region })}>Scan selected area</button>
        </details>
        <details className="sl-admin-qr-options">
            <summary>Use a phone to scan the QR</summary>
            <p><a href={image} target="_blank" rel="noreferrer">Open the full-size certificate ↗</a>, scan its QR with a phone, and inspect the official TESDA learner record.</p>
            <label htmlFor={linkId}>Official TESDA learner record link</label>
            <div className="sl-admin-actions">
                <input id={linkId} type="url" value={recordLink} maxLength={2048}
                    onChange={event => setRecordLink(event.target.value)} placeholder="https://t2mis.tesda.gov.ph/…" />
                <button type="button" className="sl-admin-button" disabled={!recordLink.trim() || status === 'scanning'}
                    onClick={() => check({ link: recordLink.trim() })}>Validate record link</button>
            </div>
        </details>
    </div>;
}
