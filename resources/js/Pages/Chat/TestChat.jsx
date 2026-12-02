import '../../skilllink.css';
import React, { useEffect } from 'react';
import { Head, Link, usePoll } from '@inertiajs/react';
import { FiArrowLeft } from 'react-icons/fi';
import ChatThread from './ChatThread';
import MessagingWorkspace from './MessagingWorkspace';
import { ProviderHeading, useDesktopViewport } from '../../Layouts/DesktopWorkspace';

export default function TestChat({ booking, currentUser, initialMessages, conversations = [], counterpart, participantRole }) {
    const desktop = useDesktopViewport();
    const params = new URLSearchParams(window.location.search);
    const from = params.get('from');
    const providerDesktop = desktop && (params.get('mode') || participantRole) === 'provider';
    const backUrl = from === 'notifications'
        ? `/app?tab=notifications${params.get('mode') === 'client' ? '&mode=client' : ''}`
        : from === 'desktop-messages' ? '/app?desktop=messages&mode=client' : '/app';
    const threadHref = id => `/test-chat/${id}${window.location.search}`;
    const detailsHref = id => `/bookings/${id}?from=conversation${params.has('mode') ? '&mode=' + encodeURIComponent(params.get('mode')) : ''}`;
    const { start, stop } = usePoll(8000, { only: ['conversations', 'workspaceUnread'], showProgress: false }, { autoStart: false });

    useEffect(() => {
        if (desktop) start();
        return stop;
    }, [desktop, start, stop]);

    return <>
        <Head title="Messages" />
        {desktop ? <main className={providerDesktop ? 'sl-provider-content sl-provider-messages' : 'skilllink-screen sl-auth-surface px-6 py-6'}>
            {providerDesktop ? <>
                <ProviderHeading title="Messages" />
                <MessagingWorkspace conversations={conversations} currentUser={currentUser} booking={booking}
                    counterpart={counterpart} initialMessages={initialMessages} threadHref={threadHref}
                    detailsHref={detailsHref} />
            </> : <div className="mx-auto max-w-[1440px] space-y-4">
                    <Link href={backUrl} className="inline-flex items-center gap-2 text-sm font-semibold text-[#174c91]"><FiArrowLeft aria-hidden="true" />{from === 'notifications' ? 'Notifications' : 'Dashboard'}</Link>
                    <h1 className="text-3xl font-bold">Messages</h1>
                <MessagingWorkspace conversations={conversations} currentUser={currentUser} booking={booking}
                    counterpart={counterpart} initialMessages={initialMessages} threadHref={threadHref}
                    detailsHref={detailsHref} />
            </div>}
        </main> : <div className="skilllink-screen sl-auth-surface skilllink-chat mx-auto flex h-dvh max-w-4xl flex-col border-x border-[var(--sl-border)]">
            <header className="flex items-center justify-between gap-3 border-b border-[var(--sl-border)] bg-white px-4 py-3 shadow-sm">
                <div className="flex min-w-0 items-center gap-3">
                    <Link href={backUrl} aria-label="Back" className="rounded-full p-2 text-[#174c91] hover:bg-[var(--sl-page)]"><FiArrowLeft className="size-5" aria-hidden="true" /></Link>
                    <div className="min-w-0"><h2 className="text-sm font-bold">SkillLink / Job #{booking.id}</h2>
                        <span className="sl-tone-chip" data-tone="blue">{booking.service_type}</span></div>
                </div>
                <span className="max-w-[36%] truncate rounded-full bg-[var(--sl-page)] px-2 py-1 text-xs">{currentUser.name}</span>
            </header>
            <ChatThread key={booking.id} booking={booking} currentUser={currentUser} initialMessages={initialMessages} />
        </div>}
    </>;
}
