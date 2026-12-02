import React from 'react';
import { FiCheckCircle, FiClock } from 'react-icons/fi';

const dates = new Intl.DateTimeFormat('en-PH', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Manila',
});
const methods = new Map([['cash', 'Cash in person'], ['gcash_qr', 'GCash QR (external)']]);

export function paymentMethodLabel(method) {
    return methods.get(method) || method || 'Method not recorded';
}

export function PaymentDate({ value }) {
    return <time dateTime={value}>{dates.format(new Date(value))}</time>;
}

export function paymentState({ method, reportedAt, confirmedAt }, role) {
    const customer = role === 'client';
    if (confirmedAt) {
        return { label: customer ? 'Provider confirmed receipt' : 'You confirmed receipt', tone: 'green' };
    }
    if (reportedAt) {
        return {
            label: customer ? 'Awaiting provider receipt confirmation' : 'Action required — Confirm payment received',
            tone: 'amber', canConfirm: !customer,
        };
    }
    return {
        label: customer ? (method ? 'Payment method selected. Report after paying.' : 'Select a payment method')
            : 'Awaiting customer payment report',
        tone: 'amber', canReport: customer && Boolean(method),
    };
}

export function PaymentProgress({ reportedAt, confirmedAt }) {
    const milestones = [['Customer payment reported', reportedAt], ['Provider receipt confirmed', confirmedAt]];
    return <ol aria-label="Payment milestones" className="grid gap-2 text-sm sm:grid-cols-2">
        {milestones.map(([label, value]) => {
            const Icon = value ? FiCheckCircle : FiClock;
            return <li key={label} data-tone={value ? 'green' : 'amber'}
                className="flex items-start gap-2 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-tone)] p-3 text-[var(--sl-icon-ink)]">
                <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
                <span className="min-w-0"><strong className="block">{label}</strong>
                    <span className="text-xs">{value ? <PaymentDate value={value} /> : 'Pending'}</span>
                </span>
            </li>;
        })}
    </ol>;
}
