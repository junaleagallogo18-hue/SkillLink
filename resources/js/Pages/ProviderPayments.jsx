import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import { FiArrowRight, FiCheckCircle, FiClock, FiCreditCard } from 'react-icons/fi';
import { AccentIcon } from '../Components/MobileUi';
import { PaymentDate, PaymentProgress, paymentMethodLabel, paymentState } from '../Components/PaymentProgress';
import { ProviderHeading } from '../Layouts/DesktopWorkspace';

const summaryItems = [
    ['pending_confirmation', 'Awaiting your confirmation', 'amber', FiClock],
    ['confirmed', 'Receipt confirmed', 'green', FiCheckCircle],
    ['method_selected', 'Method selected', 'teal', FiCreditCard],
];
const stateFor = record => paymentState({
    method: record.method, reportedAt: record.reported_at, confirmedAt: record.confirmed_at,
}, 'provider');

export default function ProviderPayments({ records, status, summary, filtersHref, bookingHref, pagination }) {
    const [selectedId, select] = useState(null);
    const selected = records.find(record => record.booking_id === selectedId) || records[0];
    const pending = status === 'pending_confirmation';
    return <main className="sl-provider-content">
        <ProviderHeading title={pending ? 'Outstanding Confirmations' : 'Payment History'} navigation="payments"
            description={pending ? 'Review customer reports and confirm only after receiving payment.' : 'Track recorded cash and external GCash payments. Dates use Philippine time.'} />
        <div className="mb-5 grid gap-3 lg:grid-cols-3">
            {summaryItems.map(([key, label, tone, Icon]) => <Link key={key} href={filtersHref(key)} data-tone={tone}
                aria-current={key === status ? 'page' : undefined} className="sl-surface-card sl-semantic-card sl-summary-selection flex items-center gap-3 rounded-xl p-4">
                <AccentIcon Icon={Icon} tone={null} /><span><strong className="block text-xl tabular-nums">{summary?.[key] ?? 0}</strong><span className="text-sm font-semibold">{label}</span></span>
            </Link>)}
        </div>
        {status !== 'all' && <Link className="mb-4 inline-block text-sm font-semibold text-[#174c91] underline" href={filtersHref('all')}>View all payments</Link>}
        {!selected ? <div className="sl-mobile-empty sl-surface-card"><AccentIcon Icon={FiCreditCard} tone="teal" />
            <h2>{pending ? 'No outstanding confirmations' : 'No payment records in this view'}</h2>
            <p>{pending ? 'Customer reports that need your confirmation will appear here.' : 'Bookings appear here once payment activity is recorded.'}</p>
        </div> : <div className="sl-provider-payment-panels">
            <div className="sl-surface-card min-w-0 overflow-hidden rounded-xl">
                <table className="w-full table-fixed text-left text-sm [overflow-wrap:anywhere]">
                    <caption className="sr-only">Provider payment records</caption>
                    <thead className="bg-[var(--sl-scanner)] text-[var(--sl-navy)]"><tr>{['Booking', 'Service', 'Customer', 'Method', 'Payment status', 'Action'].map(label =>
                        <th key={label} scope="col" className={`px-2 py-3 font-semibold ${label === 'Booking' ? 'w-[13%]' : label === 'Payment status' ? 'w-[21%]' : ''}`}>{label}</th>)}</tr></thead>
                    <tbody className="divide-y divide-[var(--sl-border)]">{records.map(record => {
                        const state = stateFor(record);
                        return <tr key={record.booking_id} className={selected.booking_id === record.booking_id ? 'bg-[var(--sl-scanner)]/60' : ''}>
                            <th scope="row" className="px-3 py-3"><button type="button" aria-pressed={selected.booking_id === record.booking_id}
                                onClick={() => select(record.booking_id)} className="whitespace-nowrap font-bold text-[#075b51] underline underline-offset-4">#{record.booking_id}</button></th>
                            <td className="px-3 py-3">{record.service}</td><td className="px-3 py-3">{record.counterpart || 'Name unavailable'}</td>
                            <td className="px-3 py-3">{paymentMethodLabel(record.method)}</td>
                            <td className="px-3 py-3"><span className="sl-tone-chip" data-tone={state.tone}>{state.canConfirm ? 'Confirmation needed' : state.label}</span></td>
                            <td className="px-3 py-3"><Link className="font-semibold text-[#075b51] underline underline-offset-4" href={bookingHref(record.booking_id)}
                                aria-label={`${state.canConfirm ? 'Review receipt for' : 'Open'} booking #${record.booking_id}`}>{state.canConfirm ? 'Review receipt' : 'Open booking'}</Link></td>
                        </tr>;
                    })}</tbody>
                </table>
            </div>
            <section className="sl-surface-card sl-semantic-card rounded-xl p-4" data-tone="teal" aria-label="Selected payment">
                <p className="text-xs font-bold text-[var(--sl-text-muted)]">Booking #{selected.booking_id}</p>
                <h2 className="mt-1 text-lg font-bold">{selected.service}</h2>
                <p className="mb-3 text-sm">{selected.counterpart} · {paymentMethodLabel(selected.method)}</p>
                <p className="mb-3 text-sm font-semibold">{stateFor(selected).label}</p>
                {selected.work_accepted_at && <p className="mb-2 text-xs">Work accepted <PaymentDate value={selected.work_accepted_at} /></p>}
                <PaymentProgress reportedAt={selected.reported_at} confirmedAt={selected.confirmed_at} />
                <Link className="mt-3 inline-flex items-center gap-2 text-sm font-semibold text-[#075b51] underline underline-offset-4" href={bookingHref(selected.booking_id)}>
                    {stateFor(selected).canConfirm ? 'Review and confirm receipt' : 'View booking details'} <FiArrowRight aria-hidden="true" />
                </Link>
            </section>
        </div>}
        <div className="mt-4">{pagination}</div>
    </main>;
}
