import React from 'react';
import { usePage } from '@inertiajs/react';

export default function CalendarConnectionCard({ status, setup = false }) {
    const { flash } = usePage().props;
    return <section className="sl-surface-card sl-semantic-card h-fit space-y-3 rounded-xl p-4 sm:p-5" data-tone="indigo">
        <h2 className="text-lg font-bold">Google Calendar (optional)</h2>
        <p className="text-sm text-slate-700">SkillLink uses your saved hours and bookings to determine availability. Connect Calendar to export accepted bookings and request guest invitations.</p>
        {setup && flash?.error && <p role="alert" className="text-sm text-red-800">{flash.error}</p>}
        {setup && flash?.message && <p role="status" className="text-sm text-green-800">{flash.message}</p>}
        {status === 'connected' && <p className="text-sm font-semibold text-green-800">Calendar connected</p>}
        {status === 'reconnect_required' && <p className="text-sm font-semibold text-amber-900">Calendar access expired or was revoked. Reconnect to resume exports.</p>}
        <a href={setup ? '/auth/calendar/connect?setup=1' : '/auth/calendar/connect'} className="inline-flex min-h-11 items-center rounded-xl border border-[var(--sl-control-border)] bg-white px-4 py-2 text-sm font-semibold text-[#0753be]">
            {status === 'not_connected' ? 'Connect Google Calendar' : 'Reconnect Google Calendar'}
        </a>
    </section>;
}
