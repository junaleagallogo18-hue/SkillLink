import React from 'react';
import { Link } from '@inertiajs/react';
import { FiArrowLeft, FiChevronRight, FiMessageCircle } from 'react-icons/fi';
import UserAvatar from './UserAvatar';
import './MobileUi.css';

export function AccentIcon({ Icon, tone = 'blue' }) {
    return <span className="sl-accent-icon" data-tone={tone || undefined}><Icon aria-hidden="true" /></span>;
}

const bookingStatuses = {
    pending: ['Pending request', 'amber'],
    confirmed: ['Confirmed', 'blue'],
    in_progress: ['In progress', 'indigo'],
    completion_requested: ['Awaiting confirmation', 'amber'],
    completion_disputed: ['Issue reported', 'red'],
    completed: ['Completed', 'green'],
    rejected: ['Declined', 'red'],
    cancelled: ['Cancelled', 'red'],
};

export function bookingTone(status) {
    return bookingStatuses[status]?.[1];
}

export function BookingStatus({ status }) {
    if (!status) return null;
    const [label, tone] = bookingStatuses[status] ?? [status.replaceAll('_', ' '), undefined];
    return <span className="sl-tone-chip sl-booking-status" data-tone={tone}>{label}</span>;
}

export function MobilePageHeader({ title, href, onBack }) {
    const arrow = <FiArrowLeft aria-hidden="true" />;
    return <header className="sl-mobile-page-header">
        {href
            ? <Link href={href} aria-label="Back">{arrow}</Link>
            : <button type="button" onClick={onBack} aria-label="Back">{arrow}</button>}
        <h1>{title}</h1>
    </header>;
}

export function MobileShortcut({ Icon, tone, title, detail, onClick, href }) {
    const icon = <AccentIcon Icon={Icon} tone={tone} />;
    const content = <>{icon}<span className="sl-shortcut-copy"><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
        <FiChevronRight className="sl-shortcut-chevron" aria-hidden="true" /></>;
    return href
        ? <Link href={href} className="sl-shortcut" data-tone={tone}>{content}</Link>
        : <button type="button" onClick={onClick} className="sl-shortcut" data-tone={tone}>{content}</button>;
}

export function Conversations({ conversations, onOpen, grid = false }) {
    if (!conversations.length) return <div className="sl-mobile-empty sl-surface-card">
        <AccentIcon Icon={FiMessageCircle} tone="purple" />
        <h2>No messages yet</h2>
        <p>Your booking conversations will appear here.</p>
    </div>;

    return <section className={grid ? 'sl-conversations sl-conversations-grid' : 'sl-conversations'} aria-label="Booking conversations">
        {conversations.map(conversation => <button type="button" key={conversation.id}
            className="sl-conversation sl-message-row" data-tone="purple" onClick={() => onOpen(conversation.booking_id)}>
            <span className="sl-conversation-avatar"><UserAvatar name={conversation.other_user_name} /></span>
            <span className="sl-conversation-copy">
                <span className="sl-conversation-heading"><strong>{conversation.other_user_name}</strong>
                    {conversation.last_message_time && <time dateTime={conversation.last_message_at}>{conversation.last_message_time}</time>}
                </span>
                <span className="sl-conversation-meta"><span className="sl-tone-chip" data-tone="blue">{conversation.service_type || 'Service'}</span><small>Booking #{conversation.booking_id}</small></span>
                <span className="sl-conversation-preview">{conversation.last_message_content || 'No messages yet'}</span>
            </span>
        </button>)}
    </section>;
}
