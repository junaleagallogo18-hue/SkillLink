import React, { useEffect } from 'react';
import { FiAlertCircle, FiBell, FiCalendar, FiCheckCircle, FiChevronRight, FiClock, FiCreditCard, FiMessageCircle, FiXCircle } from 'react-icons/fi';
import { AccentIcon } from '../../Components/MobileUi';

const titles = {
    new_message: 'New message',
    booking_requested: 'New booking request',
    booking_approved: 'Booking approved',
    booking_rejected: 'Booking declined',
    completion_requested: 'Work completion needs confirmation',
    completion_disputed: 'Client reported a work issue',
    completion_accepted: 'Client accepted completed work',
    payment_declared: 'Client reported payment',
    payment_confirmed: 'Provider confirmed payment receipt',
    qualification_registry_match: 'Qualification match recorded',
    qualification_follow_up: 'Qualification clarification requested',
    qualification_unconfirmed: 'Unable to confirm your qualification',
};

const appearance = {
    new_message: [FiMessageCircle, 'purple'],
    booking_requested: [FiCalendar, 'amber'],
    booking_approved: [FiCalendar, 'blue'],
    booking_rejected: [FiXCircle, 'red'],
    completion_requested: [FiClock, 'amber'],
    completion_disputed: [FiAlertCircle, 'red'],
    completion_accepted: [FiCheckCircle, 'green'],
    payment_declared: [FiCreditCard, 'teal'],
    payment_confirmed: [FiCheckCircle, 'green'],
    qualification_registry_match: [FiCheckCircle, 'green'],
    qualification_follow_up: [FiMessageCircle, 'amber'],
    qualification_unconfirmed: [FiAlertCircle, 'red'],
};

export default function NotificationsView({ notifications = [], onOpen }) {
    useEffect(() => {
        const saved = window.sessionStorage.getItem('skilllink.notificationScroll');
        if (saved === null) return;
        window.sessionStorage.removeItem('skilllink.notificationScroll');
        const frame = window.requestAnimationFrame(() => window.scrollTo(0, Number(saved) || 0));
        return () => window.cancelAnimationFrame(frame);
    }, []);
    return <section aria-label="Notifications" className="sl-conversations">
        {notifications.length === 0 ? <div className="sl-mobile-empty"><AccentIcon Icon={FiBell} /><h2>No notifications yet</h2><p>Booking, message, and payment updates will appear here.</p></div> : notifications.map(notice => {
            const [Icon, tone] = appearance[notice.type] || [FiBell, 'blue'];
            return <button type="button" key={notice.id} onClick={() => onOpen(notice.id)}
                className="sl-conversation sl-notice" data-tone={tone} data-unread={!notice.read}>
                <AccentIcon Icon={Icon} tone={tone} />
                <span className="sl-conversation-copy">
                    <span className="sl-conversation-heading"><strong>{titles[notice.type] || 'Booking update'}</strong>
                        {!notice.read && <span className="sl-notice-unread">Unread</span>}
                    </span>
                    {notice.service_type && <span className="sl-tone-chip" data-tone="blue">{notice.service_type}</span>}
                    {notice.type === 'booking_requested' && notice.job_description && <span className="sl-notice-description">{notice.job_description}</span>}
                    <time dateTime={notice.created_at}>{notice.time}</time>
                </span>
                <FiChevronRight className="sl-shortcut-chevron" aria-hidden="true" />
            </button>;
        })}
    </section>;
}
