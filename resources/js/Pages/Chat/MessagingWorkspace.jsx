import React, { useState } from 'react';
import { Link } from '@inertiajs/react';
import { FiMessageCircle, FiSearch } from 'react-icons/fi';
import UserAvatar from '../../Components/UserAvatar';
import ChatThread from './ChatThread';
import { applyConversationEvent } from '../Dashboard/conversationState';

export default function MessagingWorkspace({ conversations, currentUser, booking, counterpart, initialMessages, threadHref, detailsHref }) {
    const [search, setSearch] = useState('');
    const [selectedId, select] = useState(() => new URLSearchParams(window.location.search).get('booking'));
    const [sent, setSent] = useState(null);
    const summaries = sent ? applyConversationEvent(conversations, sent, null) : conversations;
    const active = summaries.find(row => String(row.booking_id) === String(booking?.id ?? selectedId));
    const activeBooking = booking || (active && { id: active.booking_id, service_type: active.service_type });
    const name = counterpart || active?.other_user_name || 'Booking participant';
    const query = search.trim().toLowerCase();
    const visible = summaries.filter(row => [row.other_user_name, row.service_type, String(row.booking_id), 'Booking #' + row.booking_id, row.last_message_content]
        .some(value => value?.toLowerCase().includes(query)));

    return <div className="sl-messaging-workspace sl-surface-card grid min-w-0 overflow-hidden rounded-2xl md:h-[clamp(30rem,calc(100dvh-13rem),58rem)] md:grid-cols-[minmax(16rem,1fr)_minmax(0,2.3fr)]">
        <aside aria-label="Conversation inbox" className="flex min-h-0 min-w-0 flex-col border-[var(--sl-border)] md:border-r">
            <div className="border-b border-[var(--sl-border)] p-4">
                <label className="flex items-center gap-2 rounded-xl border border-[var(--sl-control-border)] bg-[var(--sl-page)] px-3">
                    <FiSearch className="shrink-0" aria-hidden="true" />
                    <input type="search" aria-label="Search conversations" placeholder="Search conversations" value={search}
                        onChange={event => setSearch(event.target.value)} className="min-w-0 w-full border-0 bg-transparent py-2 text-sm" />
                </label>
            </div>
            <div className="min-h-0 overflow-y-auto p-2">
                {visible.length === 0 && <p className="p-4 text-sm text-[var(--sl-text-muted)]">{query ? 'No matching conversations.' : 'No booking conversations yet.'}</p>}
                {visible.map(row => {
                    const isActive = String(row.booking_id) === String(activeBooking?.id);
                    const className = 'mb-1 flex w-full min-w-0 items-start gap-3 rounded-xl border p-3 text-left hover:bg-[var(--sl-messages)] '
                        + (isActive ? 'border-[#a589cc] bg-[var(--sl-messages)]' : 'border-transparent');
                    const content = <>
                        <span data-tone="purple" className="sl-conversation-avatar block shrink-0"><UserAvatar name={row.other_user_name} /></span>
                        <span className="grid min-w-0 flex-1 gap-1">
                            <strong className="break-words text-sm">{row.other_user_name}</strong>
                            <small className="break-words text-xs text-[var(--sl-text-muted)]">{row.service_type} · Booking #{row.booking_id}</small>
                            <span className="truncate text-sm text-[var(--sl-text-muted)]">{row.last_message_content || 'No messages yet'}</span>
                            {row.last_message_time && <time dateTime={row.last_message_at} className="text-xs text-[var(--sl-text-muted)]">{row.last_message_time}</time>}
                        </span>
                    </>;
                    return threadHref
                        ? <Link key={row.booking_id} href={threadHref(row.booking_id)} className={className} aria-current={isActive ? 'true' : undefined} preserveState>{content}</Link>
                        : <button key={row.booking_id} type="button" className={className} aria-pressed={isActive} onClick={() => select(row.booking_id)}>{content}</button>;
                })}
            </div>
        </aside>
        <section aria-label="Active conversation" className="skilllink-chat hidden min-h-0 min-w-0 flex-col md:flex">
            {activeBooking ? <>
                <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b border-[var(--sl-border)] p-4">
                    <div className="min-w-0"><h2 className="break-words font-bold">{name}</h2>
                        <p className="text-sm text-[var(--sl-text-muted)]">{activeBooking.service_type} · Booking #{activeBooking.id}</p>
                    </div>
                    <Link href={detailsHref?.(activeBooking.id) || '/bookings/' + activeBooking.id}
                        className="inline-flex min-h-10 items-center rounded-lg border border-[var(--sl-border)] px-3 text-sm font-semibold text-[#174c91]">Booking details</Link>
                </header>
                <ChatThread key={activeBooking.id} booking={activeBooking} currentUser={currentUser} initialMessages={initialMessages}
                    onMessageSent={message => setSent({ bookingId: activeBooking.id, message })} />
            </> : <div className="grid flex-1 place-content-center justify-items-center gap-2 bg-[var(--sl-page)] p-5 text-center text-[var(--sl-text-muted)]">
                <FiMessageCircle aria-hidden="true" className="size-7 text-[#59308c]" />
                <p>Select a conversation to view its messages.</p>
            </div>}
        </section>
    </div>;
}
