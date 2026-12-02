import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { FiArrowRight, FiChevronLeft, FiChevronRight, FiCreditCard } from 'react-icons/fi';
import { AccentIcon, MobilePageHeader } from '../Components/MobileUi';
import { PaymentDate, PaymentProgress, paymentMethodLabel, paymentState } from '../Components/PaymentProgress';
import usePaymentRefresh from '../Components/usePaymentRefresh';
import { useDesktopViewport } from '../Layouts/DesktopWorkspace';
import ProviderPayments from './ProviderPayments';

const historyProps = ['records', 'workspaceUnread', 'summary'];
const statuses = {
    all: { label: 'All statuses', tone: 'blue' },
    pending_confirmation: { label: 'Awaiting provider', providerLabel: 'Confirmation needed', tone: 'amber' },
    confirmed: { label: 'Receipt confirmed', tone: 'green' },
    method_selected: { label: 'Method selected', tone: 'indigo' },
};

function PaymentCard({ record, provider, bookingHref }) {
    const payment = { method: record.method, reportedAt: record.reported_at, confirmedAt: record.confirmed_at };
    const current = paymentState(payment, provider ? 'provider' : 'client');

    return <article className="sl-surface-card min-w-0 rounded-2xl p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
                <p className="text-xs font-semibold text-[var(--sl-text-muted)]">Booking #{record.booking_id}</p>
                <h2 className="mt-1 break-words text-lg font-bold">{record.service}</h2>
            </div>
            <span className="sl-tone-chip" data-tone={current.tone}>{current.label}</span>
        </div>
        <dl className="mt-4 grid gap-x-6 gap-y-3 rounded-xl bg-[var(--sl-page)] px-3 py-3 text-sm sm:grid-cols-2">
            <div>
                <dt className="text-[var(--sl-text-muted)]">{provider ? 'Customer' : 'Service provider'}</dt>
                <dd className="mt-0.5 break-words font-semibold">{record.counterpart || 'Name unavailable'}</dd>
            </div>
            <div>
                <dt className="text-[var(--sl-text-muted)]">Payment method</dt>
                <dd className="mt-0.5 break-words font-semibold">{paymentMethodLabel(record.method)}</dd>
            </div>
            {record.work_accepted_at && <div>
                <dt className="text-[var(--sl-text-muted)]">Work accepted</dt>
                <dd className="mt-0.5 font-semibold"><PaymentDate value={record.work_accepted_at} /></dd>
            </div>}
        </dl>
        <div className="mt-3"><PaymentProgress reportedAt={payment.reportedAt} confirmedAt={payment.confirmedAt} /></div>
        <Link href={bookingHref} aria-label={`${current.canConfirm ? 'Review payment for' : 'View'} booking #${record.booking_id}`}
            className="mt-3 inline-flex min-h-11 items-center gap-2 rounded-xl border border-[var(--sl-border)] px-3 text-sm font-semibold text-[#174c91] hover:bg-[var(--sl-services)]">
            {current.canConfirm ? 'Review and confirm receipt' : 'View booking details'} <FiArrowRight aria-hidden="true" />
        </Link>
    </article>;
}

export default function PaymentHistory({ mode, status, records, summary }) {
    usePaymentRefresh(historyProps);
    const provider = mode === 'provider';
    const desktop = useDesktopViewport();
    const query = new URLSearchParams({ mode, status, page: records.current_page });
    const back = provider ? '/settings?section=payment' : '/settings?section=client-profile';
    const filtersHref = key => '/settings/payment-history?' + new URLSearchParams({ mode, status: key });
    const bookingHref = id => `/bookings/${id}?from=payment-history&${query}#payment`;
    const pagination = (records.prev_page_url || records.next_page_url) && <nav aria-label="Payment history pages" className="flex flex-wrap items-center gap-3 text-sm">
        {records.prev_page_url && <Link className="sl-surface-card inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-[#174c91]" href={records.prev_page_url}><FiChevronLeft aria-hidden="true" /> Previous</Link>}
        <span>Page {records.current_page}</span>
        {records.next_page_url && <Link className="sl-surface-card inline-flex min-h-11 items-center gap-1 rounded-xl px-3 font-semibold text-[#174c91]" href={records.next_page_url}>Next <FiChevronRight aria-hidden="true" /></Link>}
    </nav>;

    if (provider && desktop) return <>
        <Head title={status === 'pending_confirmation' ? 'Outstanding Confirmations' : 'Payment History'} />
        <ProviderPayments key={status + ':' + records.current_page} records={records.data} {...{ status, summary, filtersHref, bookingHref, pagination }} />
    </>;

    return <main className="sl-auth-surface min-h-dvh px-4 py-4 sm:px-8 sm:py-8">
        <Head title="Payment History" />
        <div className="mx-auto max-w-[1380px] space-y-4 sm:space-y-5">
            <div className="border-b border-[var(--sl-border)] pb-3 sm:[&_h1]:text-3xl">
                <MobilePageHeader title="Payment History" href={back} />
                <p className="mt-1 text-sm text-[var(--sl-text-muted)]">
                    {provider ? 'Payment activity for services you provided.' : 'Payment activity for services you booked.'}
                    {' '}Dates are shown in Philippine time.
                </p>
                <p className="mt-1 text-sm text-[var(--sl-text-muted)]">Receipt confirmation is recorded by the provider. GCash transfers happen outside SkillLink.</p>
            </div>
            <nav aria-label="Payment status filters" className="flex flex-wrap gap-2">
                {Object.entries(statuses).map(([key, filter]) => <Link key={key} href={filtersHref(key)}
                    aria-current={status === key ? 'page' : undefined} data-tone={filter.tone}
                    className={`inline-flex min-h-11 items-center rounded-xl border px-3 text-sm font-semibold hover:bg-[var(--sl-tone)] ${status === key ? 'border-[var(--sl-icon-ink)] bg-[var(--sl-tone)] text-[var(--sl-icon-ink)]' : 'border-[var(--sl-border)] bg-white text-[var(--sl-text-muted)]'}`}>
                    {(provider && filter.providerLabel) || filter.label}
                </Link>)}
            </nav>
            {records.data.length ? <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-3">
                {records.data.map(record => <PaymentCard key={record.booking_id} record={record} provider={provider}
                    bookingHref={bookingHref(record.booking_id)} />)}
            </div> : <div className="sl-mobile-empty sl-surface-card">
                <AccentIcon Icon={FiCreditCard} />
                <h2>{status === 'all' ? 'No payment records yet' : 'No records match this status'}</h2>
                <p>{status === 'all' ? 'A booking appears here once a payment method is saved or a payment acknowledgment is recorded.' : 'Choose another status or view all payment records.'}</p>
                {status !== 'all' && <Link href={filtersHref('all')} className="min-h-11 content-center text-sm font-semibold text-[#174c91] underline">View all statuses</Link>}
            </div>}
            {pagination}
        </div>
    </main>;
}
