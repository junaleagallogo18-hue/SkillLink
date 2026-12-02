import React, { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, router, usePage } from '@inertiajs/react';
import { FiAward, FiBell, FiBriefcase, FiCalendar, FiChevronDown, FiCreditCard, FiLogOut, FiMessageCircle, FiUser } from 'react-icons/fi';
import UserAvatar from '../Components/UserAvatar';
import SkillLinkLogo from '../Components/SkillLinkLogo';
import '../Pages/Dashboard/DesktopDashboard.css';

const customerHome = '/app?mode=client';
const paymentHistory = mode => '/settings/payment-history?mode=' + mode;
const customerAccount = '/settings?section=client-profile&mode=client';
const providerAccount = '/settings?section=client-profile&mode=provider';
const providerServiceProfile = '/settings?section=provider-profile&mode=provider';
const customerItems = [
    ['explore', 'Explore Services', customerHome],
    ['bookings', 'My Bookings', customerHome + '&desktop=bookings'],
    ['messages', 'Messages', customerHome + '&desktop=messages'],
    ['payments', 'Payments', paymentHistory('client')],
];
const providerItems = [
    ['jobs', 'Jobs', '/app', FiBriefcase],
    ['chats', 'Messages', '/app?tab=chats', FiMessageCircle],
    ['notifications', 'Notifications', '/app?tab=notifications', FiBell],
    ['schedule', 'Schedule', '/app?tab=schedule', FiCalendar],
    ['payments', 'Payments', paymentHistory('provider'), FiCreditCard],
    ['qualifications', 'TESDA Qualifications', '/provider/tesda-qualifications', FiAward],
    ['account', 'Account', providerAccount, FiUser],
];
const desktopQuery = '(min-width: 768px)';
function subscribeToViewport(callback) {
    const media = window.matchMedia(desktopQuery);
    media.addEventListener('change', callback);
    return () => media.removeEventListener('change', callback);
}
function desktopViewport() {
    return window.matchMedia(desktopQuery).matches;
}
export function useDesktopViewport() {
    return useSyncExternalStore(subscribeToViewport, desktopViewport);
}

export function bookingWorkspaceMode(query, participantRole, user) {
    const requested = query.get('mode');
    const mode = requested === 'client' || requested === 'provider' ? requested : participantRole;
    return mode === 'provider' && user?.is_repairer ? 'provider' : 'client';
}

function WorkspaceLink({ href, onClick, disabled, active, className, children, ...props }) {
    const current = active ? 'page' : undefined;
    return onClick || disabled
        ? <button type="button" onClick={onClick} disabled={disabled} aria-current={current} className={className} {...props}>{children}</button>
        : <Link href={href} aria-current={current} className={className} {...props}>{children}</Link>;
}

function CustomerHeader({ user, active, count, navigate, switchRole }) {
    const [open, setOpen] = useState(false);
    const menu = useRef(null);
    useEffect(() => {
        if (!open) return;
        const dismiss = event => { if (!menu.current?.contains(event.target)) setOpen(false); };
        const escape = event => {
            if (event.key !== 'Escape') return;
            setOpen(false);
            menu.current?.querySelector('button')?.focus();
        };
        document.addEventListener('pointerdown', dismiss);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', dismiss);
            document.removeEventListener('keydown', escape);
        };
    }, [open]);
    const visit = key => navigate && (() => { setOpen(false); navigate(key); });

    return <header className="sl-market-header">
        <div className="sl-market-width sl-market-bar">
            <WorkspaceLink href={customerHome} onClick={visit('explore')} className="sl-market-brand"><SkillLinkLogo /></WorkspaceLink>
            <nav aria-label="Customer navigation">
                {customerItems.map(([id, label, href]) => <WorkspaceLink key={id} href={href} onClick={id !== 'payments' ? visit(id) : undefined}
                    active={id === active}>{label}</WorkspaceLink>)}
            </nav>
            <div className="sl-market-header-actions">
                <WorkspaceLink href={customerHome + '&tab=notifications'} onClick={visit('notifications')} active={active === 'notifications'}
                    className="sl-market-bell" aria-label={'Notifications' + (count ? ', ' + count + ' unread' : '')}>
                    <FiBell aria-hidden="true" />{count > 0 && <span aria-hidden="true">{count}</span>}
                </WorkspaceLink>
                <div className="sl-market-account" ref={menu}>
                    <button type="button" className="sl-market-account-button" onClick={() => setOpen(!open)}
                        aria-label="Account options" aria-expanded={open} aria-controls="desktop-account-options" aria-current={active === 'account' ? 'page' : undefined}>
                        <span className="sl-market-avatar"><UserAvatar name={user.name} /></span>
                        <span className="hidden text-sm font-semibold xl:inline">Account</span><FiChevronDown aria-hidden="true" />
                    </button>
                    {open && <div id="desktop-account-options" className="sl-market-account-panel">
                        <strong className="break-all">{user.name}</strong>
                        <Link href={customerAccount} onClick={() => setOpen(false)} aria-current={active === 'account' ? 'page' : undefined}><FiUser aria-hidden="true" />Account</Link>
                        {user.is_admin && <Link href="/admin"><FiAward aria-hidden="true" />Administrator Workspace</Link>}
                        <WorkspaceLink href={user.is_repairer ? '/app?mode=provider' : '/become-repairer'}
                            onClick={switchRole && (() => { setOpen(false); switchRole(); })}>
                            <FiBriefcase aria-hidden="true" />{user.is_repairer ? 'Switch to provider' : 'Offer services'}
                        </WorkspaceLink>
                        <Link href="/logout" method="post" as="button"><FiLogOut aria-hidden="true" />Sign out</Link>
                    </div>}
                </div>
            </div>
        </div>
    </header>;
}

function ProviderSidebar({ user, active, count, navigate, switchRole, onSchedule, businessName }) {
    return <aside className="sl-provider-sidebar">
        <div>
            <Link href="/app" className="mb-7 block px-3"><SkillLinkLogo variant="light" className="mb-1 w-36" />
                <span className="sl-provider-meta text-xs font-semibold uppercase tracking-wide">Provider workspace</span>
            </Link>
            <nav aria-label="Provider workspace navigation" className="grid gap-1.5">
                {providerItems.map(([id, label, href, Icon], index) => <WorkspaceLink key={id} href={href} active={id === active}
                    onClick={navigate && index < 4 ? () => navigate(id) : undefined}
                    disabled={onSchedule === false && ['jobs', 'chats'].includes(id)}
                    className="sl-provider-nav-item">
                    <Icon className="size-5 shrink-0" aria-hidden="true" />{label}
                    {id === 'notifications' && count > 0 && <span aria-label={count + ' unread'} className="ml-auto rounded-full bg-[#882830] px-2 py-0.5 text-xs text-white">{count}</span>}
                </WorkspaceLink>)}
            </nav>
            {user.is_admin && <Link href="/admin" className="sl-provider-nav-item mt-2"><FiAward className="size-5 shrink-0" aria-hidden="true" />Administrator Workspace</Link>}
        </div>
        <div className="mt-6 space-y-3 border-t border-[#45607e] pt-5">
            <div className="flex min-w-0 items-center gap-3 px-2">
                <span className="size-9 shrink-0"><UserAvatar name={user.name} /></span>
                <div className="min-w-0"><p className="truncate text-sm font-bold">{businessName || user.name}</p>
                    <p className="sl-provider-meta truncate text-xs">{businessName ? user.name : 'Provider account'}</p>
                </div>
            </div>
            <WorkspaceLink href={customerHome} onClick={switchRole} className="block w-full rounded-lg border border-[#7892af] px-2 py-2 text-center text-xs font-bold text-white hover:bg-[#223f62]">Switch to Customer</WorkspaceLink>
            <Link href="/logout" method="post" as="button" className="sl-provider-meta flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold hover:bg-[#223f62]"><FiLogOut aria-hidden="true" />Log Out</Link>
        </div>
    </aside>;
}

export function ProviderHeading({ title, description, navigation }) {
    return <>
        <header className="sl-provider-heading"><h1>{title}</h1>{description && <p>{description}</p>}</header>
        {navigation && <SectionLinks active={navigation} />}
    </>;
}

export default function DesktopWorkspace({ mode, user, active, count = 0, navigate, switchRole, onSchedule, businessName, children }) {
    const provider = mode === 'provider';
    return <div className={provider ? 'sl-auth-surface sl-provider-workspace min-h-dvh' : 'sl-market sl-auth-surface'}>
        <div className={provider ? 'hidden md:block' : 'sl-workspace-header hidden md:block'}>
            {provider ? <ProviderSidebar {...{ user, active, count, navigate, switchRole, onSchedule, businessName }} />
                : <CustomerHeader {...{ user, active, count, navigate, switchRole }} />}
        </div>
        <div className="sl-workspace-body">{children}</div>
    </div>;
}

function SectionLinks({ active }) {
    const { url, props: { status } } = usePage();
    const section = new URL(url, window.location.origin).searchParams.get('section');
    const history = paymentHistory('provider');
    const links = active === 'payments'
        ? [[history, 'Payment History', !section && status !== 'pending_confirmation'],
            [history + '&status=pending_confirmation', 'Outstanding Confirmations', !section && status === 'pending_confirmation'],
            ['/settings?section=gcash-qr&mode=provider', 'GCash QR', section === 'gcash-qr']]
        : [[providerAccount, 'Personal Information', !section || section === 'client-profile'],
            [providerServiceProfile, 'Service Profile', section === 'provider-profile']];
    return <nav aria-label={active === 'payments' ? 'Provider payment destinations' : 'Provider account destinations'}
        className="sl-provider-section-nav flex flex-wrap gap-1.5 rounded-xl border border-[var(--sl-border)] bg-[var(--sl-card)] p-2">
        {links.map(([href, label, selected]) => <Link key={href} href={href} aria-current={selected ? 'page' : undefined}
            className="rounded-lg border border-transparent px-3 py-2 text-sm font-semibold text-[#174c91] hover:bg-[var(--sl-page)] aria-current:border-[#92b3e0] aria-current:bg-[var(--sl-services)]">{label}</Link>)}
    </nav>;
}

export function WorkspaceRoute({ children }) {
    const desktop = useDesktopViewport();
    const { component, url, props } = usePage();
    const user = props.auth?.user;
    if (!desktop || !user) return children;
    const query = new URL(url, window.location.origin).searchParams;
    const section = query.get('section');
    const from = query.get('from');
    const providerOnly = ['TesdaQualifications', 'Dashboard/Repairer/Availability'].includes(component)
        || ['payment', 'gcash-qr', 'provider-profile'].includes(section);
    const requested = props.mode || query.get('mode') || (providerOnly ? 'provider' : props.participantRole)
        || (section === 'client-profile' || component === 'RepairerRegister' ? 'client' : 'provider');
    const mode = component === 'BookingDetails' ? bookingWorkspaceMode(query, props.participantRole, user)
        : requested === 'provider' && user.is_repairer ? 'provider' : 'client';
    const active = {
        PaymentHistory: 'payments', TesdaQualifications: 'qualifications',
        'Dashboard/Repairer/Availability': 'schedule', 'Chat/TestChat': mode === 'provider' ? 'chats' : 'messages',
        Settings: ['payment', 'gcash-qr'].includes(section) && mode === 'provider' ? 'payments' : 'account', RepairerRegister: 'account',
        BookingDetails: from === 'payment-history' ? 'payments' : from === 'notifications' ? 'notifications'
            : ['desktop-messages', 'conversation'].includes(from) ? (mode === 'provider' ? 'chats' : 'messages') : mode === 'provider' ? 'jobs' : 'bookings',
    }[component];
    return <DesktopWorkspace mode={mode} user={user} active={active} count={props.workspaceUnread} businessName={props.workspaceBusinessName}>
        {children}
    </DesktopWorkspace>;
}
