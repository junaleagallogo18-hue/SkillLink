import { formatManilaSchedule } from '../manilaTime';
import '../skilllink.css';
import React, { useEffect, useState } from 'react';
import { Head, Link, router, usePage } from '@inertiajs/react';
import { BookingStatus, bookingTone } from '../Components/MobileUi';
import { PaymentProgress, paymentMethodLabel, paymentState } from '../Components/PaymentProgress';
import usePaymentRefresh from '../Components/usePaymentRefresh';
import ReviewModal from '../Components/ReviewModal';
import BookingLocationsMap from './Dashboard/BookingLocationsMap';
import { bookingWorkspaceMode, ProviderHeading, useDesktopViewport } from '../Layouts/DesktopWorkspace';

const backLabels = new Map([
    ['notifications', 'Notifications'],
    ['desktop-bookings', 'My Bookings'],
    ['payment-history', 'Payment History'],
    ['desktop-messages', 'Messages'],
    ['conversation', 'Conversation'],
]);
const paymentProps = ['booking', 'hasGcashQr', 'workspaceUnread', 'calendarStatus'];

export default function BookingDetails({ booking, participantRole, customerName, hasGcashQr, serviceLocation, providerLocation, distanceKm, calendarStatus, appointmentEnd }) {
    const desktop = useDesktopViewport();
    const { url, props: { auth } } = usePage();
    const returnQuery = new URL(url, window.location.origin).searchParams;
    const mode = bookingWorkspaceMode(returnQuery, participantRole, auth?.user);
    const providerDesktop = desktop && mode === 'provider';
    const from = returnQuery.get('from');
    const focusPayment = returnQuery.get('focus') === 'payment';
    const paymentQuery = new URLSearchParams({ mode: participantRole });
    for (const key of ['status', 'page']) {
        if (returnQuery.has(key)) paymentQuery.set(key, returnQuery.get(key));
    }
    const backUrl = from === 'notifications'
        ? `/app?tab=notifications${mode === 'client' ? '&mode=client' : ''}`
        : from === 'desktop-bookings' ? '/app?desktop=bookings&mode=client'
            : from === 'payment-history' ? '/settings/payment-history?' + paymentQuery
                : from === 'desktop-messages' ? `/app?tab=chats&booking=${booking.id}&mode=${mode}`
                    : from === 'conversation' ? `/test-chat/${booking.id}?mode=${mode}`
                        : mode === 'client' && auth?.user?.is_repairer ? '/app?mode=client' : '/app';
    const backLabel = backLabels.get(from) ?? 'Back to dashboard';
    const [reason, setReason] = useState('');
    const [draftMethod, setDraftMethod] = useState(null);
    const [qrLoadFailed, setQrLoadFailed] = useState(false);
    const [reviewing, setReviewing] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [success, setSuccess] = useState('');
    usePaymentRefresh(paymentProps, busy || reviewing);
    useEffect(() => setQrLoadFailed(false), [hasGcashQr, booking.id]);
    useEffect(() => {
        if (!focusPayment) return;
        const frame = window.requestAnimationFrame(() => document.getElementById('payment')?.scrollIntoView());
        return () => window.cancelAnimationFrame(frame);
    }, [booking.id, focusPayment]);
    useEffect(() => {
        if (!success) return;
        const timer = window.setTimeout(() => setSuccess(''), 5000);
        return () => window.clearTimeout(timer);
    }, [success]);
    const client = participantRole === 'client';
    const accepted = booking.status === 'completed' && Boolean(booking.client_accepted_at);
    const legacy = booking.status === 'completed' && !booking.client_accepted_at;
    const method = draftMethod ?? booking.payment_method;
    const showQr = hasGcashQr && !qrLoadFailed;
    const payment = {
        method: booking.payment_method,
        reportedAt: booking.client_payment_reported_at,
        confirmedAt: booking.provider_payment_confirmed_at,
    };
    const currentPayment = paymentState(payment, participantRole);
    const workNeedsAction = client ? booking.status === 'completion_requested' || legacy : booking.status === 'completion_disputed';

    const submit = (suffix, data = {}) => {
        if (busy) return;
        setBusy(true);
        setError('');
        setSuccess('');
        router.post(`/bookings/${booking.id}/${suffix}`, data, {
            preserveScroll: true,
            onSuccess: page => {
                if (page.props.flash?.error) setError(page.props.flash.error);
                else {
                    if (suffix === 'payment-method') setDraftMethod(null);
                    setSuccess(page.props.flash?.message || 'Action saved.');
                }
            },
            onError: errors => setError(Object.values(errors)[0] || 'Please try again.'),
            onFinish: () => setBusy(false),
        });
    };

    return <main className={providerDesktop ? 'sl-provider-content' : 'skilllink-screen sl-auth-surface min-h-screen px-4 py-5 text-[#172335] sm:px-6 sm:py-8'}>
        <Head title={`Booking #${booking.id}`} />
        <div className={providerDesktop ? 'min-w-0 space-y-4' : 'mx-auto max-w-2xl space-y-4 lg:max-w-[1380px]'}>
            {success && <p role="status" className="rounded-xl bg-green-50 p-3 text-sm text-green-800">{success}</p>}
            {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
            {busy && <p role="status" className="text-sm text-[#647084]">Saving…</p>}
            <Link href={backUrl} className="inline-flex rounded-lg px-2 py-2 text-sm font-semibold text-[#0965e8]">← {backLabel}</Link>
            {providerDesktop && <ProviderHeading title={`Booking #${booking.id}`} description={booking.service_type} />}
            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-6">
                <div className="flex min-w-0 flex-col gap-4">
                <section className={`sl-surface-card rounded-2xl p-5 sm:p-7 ${providerDesktop ? 'sl-semantic-card' : ''}`} data-tone={providerDesktop ? bookingTone(booking.status) : undefined}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                        {providerDesktop ? <h2 className="text-lg font-semibold">Booking information</h2> : <p className="text-xs font-semibold uppercase tracking-wide text-[var(--sl-text-muted)]">Booking #{booking.id}</p>}
                        <BookingStatus status={booking.status} />
                    </div>
                    {!providerDesktop && <h1 className="mt-2 text-2xl font-semibold">{booking.service_type}</h1>}
                    {providerDesktop && !client && <p className="mt-2 text-sm"><strong>Customer</strong> · {customerName || 'Name unavailable'}</p>}
                        <p className="mt-2 text-sm text-[#647084]">{booking.repairer_profile?.business_name || 'Service provider'}</p>
                        <p className="mt-1 text-sm text-[#647084]">{formatManilaSchedule(booking.scheduled_at)} – {formatManilaSchedule(appointmentEnd, { hour: 'numeric', minute: '2-digit' })} (Philippine time)</p>
                        {booking.problem_description && <p className="mt-3 break-words text-sm text-[var(--sl-text-muted)]">{booking.problem_description}</p>}
                        <Link href={`/test-chat/${booking.id}`} className="mt-4 inline-flex min-h-11 items-center rounded-xl border border-[#cbdcf6] px-4 text-sm font-semibold text-[#0965e8]">Open conversation</Link>
                    </section>

                    {!client && ['confirmed', 'in_progress', 'completion_requested', 'completion_disputed', 'completed'].includes(booking.status) && <section className="sl-surface-card rounded-2xl p-5 sm:p-7 lg:order-last">
                        <h2 className="text-lg font-semibold">Google Calendar (optional)</h2>
                        {booking.google_event_id ? <p className="mt-2 text-sm text-green-700">This booking was added to your Google Calendar. Guest updates were requested.</p> : <>
                            <p className="mt-2 text-sm text-[#647084]">This booking is saved in SkillLink. Google Calendar is separate.</p>
                            {calendarStatus === 'connected' ? <button type="button" disabled={busy} onClick={() => submit('sync-calendar')} className="mt-4 rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Export to Google Calendar</button> : <a href="/auth/calendar/connect" className="mt-4 inline-flex min-h-11 items-center rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white">{calendarStatus === 'reconnect_required' ? 'Reconnect Google Calendar' : 'Connect Google Calendar'}</a>}
                            {calendarStatus === 'reconnect_required' && <p className="mt-2 text-sm text-amber-900">Reconnect Calendar, then return here to retry the export.</p>}
                        </>}
                    </section>}

                    {serviceLocation && <section className="sl-surface-card rounded-2xl p-5 sm:p-7">
                        <h2 className="text-lg font-semibold">Saved service locations</h2>
                        <p className="mt-1 text-xs text-[#647084]">Saved locations for this booking, not live GPS tracking.</p>
                        <div className="my-4 grid gap-3 text-sm sm:grid-cols-2">
                            <div><strong className="block text-[#172335]">Client service address</strong><span className="text-[#647084]">{serviceLocation.address || 'Address not saved'}</span>{(serviceLocation.latitude == null || serviceLocation.longitude == null) && <p className="mt-1 text-xs text-[#647084]">Service location pin unavailable.</p>}</div>
                            <div><strong className="block text-[#172335]">Provider service location</strong><span className="text-[#647084]">{providerLocation?.address || 'Address or area not saved'}</span></div>
                        </div>
                        <p className="mb-2 text-sm font-semibold text-[#172335]">{distanceKm == null ? 'Distance unavailable' : `About ${distanceKm} km between saved pins`}</p>
                        <p className="mb-3 text-xs text-[#647084]">Approximate straight-line distance, not driving distance or live location.</p>
                        {(providerLocation?.latitude == null || providerLocation?.longitude == null) && <p className="mb-3 text-xs text-[#647084]">Provider service pin unavailable, so distance cannot be calculated.</p>}
                        <div className={reviewing ? 'invisible' : undefined} aria-hidden={reviewing || undefined}>
                            <BookingLocationsMap serviceLocation={serviceLocation} providerLocation={providerLocation} />
                        </div>
                    </section>}

                </div>
                <div className="min-w-0 space-y-4">
                    <section data-tone={workNeedsAction ? 'amber' : undefined} className={`sl-surface-card rounded-2xl p-5 sm:p-7 ${workNeedsAction ? 'sl-semantic-card' : ''}`}>
                        <h2 className="text-lg font-semibold">Work completion</h2>
                        {['confirmed', 'in_progress'].includes(booking.status) && <p className="mt-2 text-sm text-[#647084]">The provider can request client confirmation when the work is finished.</p>}
                        {booking.status === 'completion_requested' && <p className="mt-2 text-sm text-[#647084]">Provider reports the work is finished. Client confirmation is pending.</p>}
                        {booking.status === 'completion_disputed' && <p className="mt-2 text-sm text-[#647084]">Client reported an issue. Work completion is not accepted.</p>}
                        {booking.completion_issue_reason && !accepted && <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-900"><strong>Issue reported:</strong> {booking.completion_issue_reason}</div>}
                        {legacy && <p className="mt-2 text-sm text-[#647084]">This is a historical completed booking. It has not been confirmed through the new client acceptance step.</p>}
                        {accepted && <p className="mt-2 text-sm font-semibold text-green-700">Work accepted by client.</p>}

                        {!client && ['confirmed', 'in_progress', 'completion_disputed'].includes(booking.status) && <button type="button" disabled={busy} onClick={() => submit('complete')} className="mt-4 rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">{booking.status === 'completion_disputed' ? 'Request confirmation again' : 'Work finished — request client confirmation'}</button>}
                        {client && (booking.status === 'completion_requested' || legacy) && <button type="button" disabled={busy} onClick={() => submit('accept-completion')} className="mt-4 rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">Accept completed work</button>}
                        {client && booking.status === 'completion_requested' && <div className="mt-5 border-t border-gray-100 pt-4"><label htmlFor="completion-reason" className="block text-sm font-semibold">Report an issue</label><textarea id="completion-reason" maxLength={300} value={reason} onChange={event => setReason(event.target.value)} rows={3} className="mt-2 w-full rounded-xl border border-gray-200 p-3 text-sm" placeholder="Briefly explain what still needs attention" /><button type="button" disabled={busy || reason.trim().length < 5} onClick={() => submit('report-issue', { reason })} className="mt-2 rounded-xl border border-amber-300 px-4 py-2.5 text-sm font-semibold text-amber-900 disabled:opacity-50">Send issue to provider</button></div>}
                    </section>

                    {accepted && <section data-tone={currentPayment.canConfirm ? 'amber' : undefined} className={`sl-surface-card rounded-2xl p-5 sm:p-7 ${currentPayment.canConfirm ? 'sl-semantic-card' : ''}`}>
                        <h2 id="payment" className="text-lg font-semibold">Payment status</h2>
                        <p className="mt-2 text-sm text-[#647084]">Payment happens in person or in your own GCash app. SkillLink cannot verify a transfer automatically.</p>
                        {payment.method && <p className="mt-2 text-sm"><strong>Saved payment method</strong> · {paymentMethodLabel(payment.method)}</p>}
                        <div className="my-4 space-y-3">
                            <p aria-live="polite"><span className="sl-tone-chip" data-tone={currentPayment.tone}>{currentPayment.label}</span></p>
                            <PaymentProgress reportedAt={payment.reportedAt} confirmedAt={payment.confirmedAt} />
                        </div>
                        {client && !payment.reportedAt && !payment.confirmedAt && <>
                            <fieldset disabled={busy} className="mt-4 space-y-2"><legend className="text-sm font-semibold">Payment method</legend>
                                <label className="flex items-center gap-2 text-sm"><input type="radio" name="payment_method" checked={method === 'cash'} onChange={() => setDraftMethod('cash')} /> Cash in person</label>
                                <label className="flex items-center gap-2 text-sm"><input type="radio" name="payment_method" checked={method === 'gcash_qr'} onChange={() => setDraftMethod('gcash_qr')} /> Pay externally using GCash QR</label>
                            </fieldset>
                            {method === 'gcash_qr' && !showQr && <p className="mt-3 rounded-xl bg-[var(--sl-pending)] p-3 text-sm text-amber-900">The provider’s GCash QR is unavailable. Ask the provider for an updated QR if you still need to pay.{payment.method === 'gcash_qr' && ' If you already sent the payment, you can still report it below.'}</p>}
                            {method && payment.method !== method && <button type="button" disabled={busy || (method === 'gcash_qr' && !showQr)} onClick={() => submit('payment-method', { payment_method: method })} className="mt-4 rounded-xl bg-[#0965e8] px-4 py-2.5 text-sm font-semibold text-white">Save payment method</button>}
                            {payment.method === 'gcash_qr' && method === 'gcash_qr' && showQr && <div className="mt-4"><img src={`/bookings/${booking.id}/gcash-qr`} alt="Provider GCash QR for external payment" onError={() => setQrLoadFailed(true)} className="max-h-72 max-w-full rounded-xl border border-gray-200" /><p className="mt-2 text-xs text-[#647084]">Pay in your own GCash app, then report that you sent payment.</p></div>}
                            {currentPayment.canReport && payment.method === method && <button type="button" disabled={busy} onClick={() => submit('report-payment')} className="mt-4 block rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white">{method === 'cash' ? 'I paid in person' : 'I sent GCash payment'}</button>}
                        </>}
                        {currentPayment.canConfirm && <>
                            <p className="text-sm text-[var(--sl-text-muted)]">Confirm only after you check that you received the payment.</p>
                            <button type="button" disabled={busy} onClick={() => submit('confirm-payment')} className="mt-3 rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white">Confirm payment received</button>
                        </>}
                    </section>}

                    {client && accepted && !booking.review && <button type="button" onClick={() => setReviewing(true)} className="rounded-xl border border-[#cbdcf6] bg-white px-4 py-3 text-sm font-semibold text-[#0965e8]">Leave a review</button>}
                </div>
            </div>
        </div>
        {reviewing && <ReviewModal booking={booking} onClose={() => setReviewing(false)} />}
    </main>;
}
