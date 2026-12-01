import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, router } from '@inertiajs/react';
import {
    FiBell, FiCalendar, FiCamera, FiCheckCircle, FiChevronDown, FiChevronLeft,
    FiClipboard, FiClock, FiCoffee, FiCompass, FiGrid, FiMapPin, FiMessageCircle,
    FiMonitor, FiSearch, FiSettings, FiStar, FiTool, FiUser,
} from 'react-icons/fi';
import UserAvatar from '../../Components/UserAvatar';
import ReviewModal from '../../Components/ReviewModal';
import ProblemScanner from '../../Components/ProblemScanner';
import ProjectPlanner from '../../Components/ProjectPlanner';
import NotificationsView from './NotificationsView';
import JobContextFields from './JobContextFields';
import { groupCategories, searchCategories } from './catalog';
import './DesktopDashboard.css';

const groups = {
    'Home & Construction': { icon: FiTool, photo: 'carpentry' },
    'Repair & Technology': { icon: FiMonitor, photo: 'appliance-repair' },
    'Food & Events': { icon: FiCoffee, photo: 'event-setup-food-service' },
    'Personal Services': { icon: FiUser, photo: 'tailoring' },
};
const photographedServices = new Set([
    'plumbing', 'electrical', 'carpentry', 'masonry', 'painting', 'cleaning',
    'aircon-services', 'appliance-repair', 'computer-services', 'automotive-services',
    'cooking-food-preparation', 'baking-pastry', 'event-setup-food-service', 'bartending',
    'tailoring', 'hair-beauty', 'wellness-massage', 'driving',
]);
const navigation = [
    ['explore', 'Explore Services'], ['bookings', 'My Bookings'], ['messages', 'Messages'],
];
const views = new Set(['explore', 'discovery', 'bookings', 'messages', 'notifications', 'scanner', 'planner']);
const asset = slug => '/marketplace/' + slug + '.webp';

function readView() {
    const query = new URLSearchParams(window.location.search);
    const view = query.get('desktop') || { notifications: 'notifications', history: 'bookings', bookings: 'bookings', upcoming: 'bookings', chats: 'messages' }[query.get('tab')];
    return views.has(view) ? view : 'explore';
}

function AreaSelect({ areas, value, onChange, required = false }) {
    const id = useId();
    return <label className="sl-market-field" htmlFor={id}>
        <span id={id + '-label'}>Job area</span>
        <span className="sl-market-input"><FiMapPin aria-hidden="true" />
            <select id={id} aria-labelledby={id + '-label'} value={value} onChange={event => onChange(event.target.value)} required={required}>
                <option value="">Choose a pilot area</option>
                {Object.entries(areas).map(([slug, label]) => <option key={slug} value={slug}>{label}</option>)}
            </select><FiChevronDown aria-hidden="true" />
        </span>
    </label>;
}

function EmptyState({ Icon, title, children, action }) {
    return <div className="sl-market-empty">
        <span className="sl-market-icon"><Icon aria-hidden="true" /></span>
        <h3>{title}</h3>
        <p>{children}</p>
        {action}
    </div>;
}

function Upcoming({ appointment, onExplore, onDetails }) {
    return appointment?.exists ? <article className="sl-market-appointment">
        <span className="sl-market-date"><strong>{appointment.day}</strong>{appointment.month}</span>
        <div><h3>{appointment.type}</h3><p>{appointment.repairer} · {appointment.time}</p></div>
        <button className="sl-market-secondary" type="button" onClick={() => onDetails(appointment.id)}>View details</button>
    </article> : <EmptyState Icon={FiCalendar} title="No upcoming booking"
        action={<button className="sl-market-secondary" type="button" onClick={onExplore}>Explore services</button>}>
        Your next confirmed appointment will appear here.
    </EmptyState>;
}

function ProviderCard({ provider, onBooking }) {
    const { repairer_profile: profile, suggestion, review_summary: reviews } = provider;
    const availability = {
        available: 'Available at selected time',
        unavailable: 'Unavailable at selected time',
        not_checked: 'Availability not assessed',
    };
    return <article className="sl-market-provider">
        <span className="sl-market-provider-avatar"><UserAvatar name={provider.name} /></span>
        <div className="sl-market-provider-copy">
            <h3>{profile.business_name}</h3>
            {!!profile.skills.length && <p>{profile.skills.map(skill => skill.name).join(' · ')}</p>}
            {profile.bio && <p className="sl-market-bio">{profile.bio}</p>}
            <div className="sl-market-provider-meta">
                <span><FiMapPin aria-hidden="true" />{suggestion.distance_km == null ? 'Distance unavailable' : 'About ' + suggestion.distance_km + ' km straight-line'}</span>
                <span data-availability={suggestion.availability}><FiCalendar aria-hidden="true" />{availability[suggestion.availability]}</span>
                <span><FiStar aria-hidden="true" />{reviews?.count ? Number(reviews.average).toFixed(1) + ' · ' + reviews.count + (reviews.count === 1 ? ' review' : ' reviews') : 'No reviews yet'}</span>
                {provider.qualification_reviewed && <span className="sl-market-reviewed"><FiCheckCircle aria-hidden="true" />Qualification reviewed</span>}
            </div>
        </div>
        <button type="button" className="sl-market-primary" onClick={() => onBooking(provider)} aria-label={'Request booking with ' + profile.business_name}>Request Booking</button>
    </article>;
}

export default function DesktopDashboard({
    user, appointment, categories, selectedCategory, onSelectCategory, repairers,
    pilotAreas, jobContext, onJobContextChange, suggestionsLoading, suggestionsError,
    onRepairerSelect, onSwitchToWork, conversations, notifications, unreadNotificationsCount,
    onOpenNotification, history, completionJobs, pendingReviewsCount,
}) {
    const [view, setView] = useState(readView);
    const [search, setSearch] = useState('');
    const [pickedService, setPickedService] = useState(null);
    const [group, setGroup] = useState('');
    const [accountOpen, setAccountOpen] = useState(false);
    const [reviewingJob, setReviewingJob] = useState(null);
    const [searchHint, setSearchHint] = useState('');
    const dropdown = useRef(null);
    const heading = useRef(null);
    const grouped = useMemo(() => groupCategories(categories), [categories]);
    const currentGroup = grouped[group] ? group : Object.keys(grouped)[0];
    const matches = searchCategories(categories, search);

    useEffect(() => {
        const restore = () => {
            const next = readView();
            setView(next);
            if (next === 'discovery') {
                const slug = window.history.state?.skilllinkDesktopService;
                const category = categories.find(item => item.slug === slug);
                if (category) onSelectCategory(category);
            }
        };
        restore();
        window.addEventListener('popstate', restore);
        return () => window.removeEventListener('popstate', restore);
    }, [categories, onSelectCategory]);

    useEffect(() => {
        if (!accountOpen) return;
        const closeOutside = event => {
            if (!dropdown.current?.contains(event.target)) setAccountOpen(false);
        };
        const closeWithEscape = event => {
            if (event.key !== 'Escape') return;
            setAccountOpen(false);
            dropdown.current?.querySelector('button')?.focus();
        };
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('keydown', closeWithEscape);
        return () => {
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('keydown', closeWithEscape);
        };
    }, [accountOpen]);

    function navigate(next, category = null) {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        if (next === 'explore') url.searchParams.delete('desktop');
        else url.searchParams.set('desktop', next);
        const current = window.history.state;
        if (next !== view || (category && current?.skilllinkDesktopService !== category.slug)) {
            window.history.pushState({ ...current, skilllinkDesktopService: category?.slug ?? null }, '', url);
        }
        if (category) {
            onSelectCategory(category);
            setGroup(category.service_group);
        }
        setView(next);
        setAccountOpen(false);
        window.scrollTo(0, 0);
        window.requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    }

    function changeArea(area) {
        onJobContextChange(current => current.area === area ? current : {
            ...current, area, address: '', latitude: null, longitude: null,
        });
    }

    function findProviders(event) {
        event.preventDefault();
        const category = pickedService ?? matches.find(item => item.name.toLocaleLowerCase() === search.trim().toLocaleLowerCase())
            ?? (matches.length === 1 ? matches[0] : null);
        if (category) navigate('discovery', category);
        else setSearchHint(matches.length ? 'Choose one of the matching services below.' : 'Select a service from the catalog.');
    }

    const explore = () => navigate('explore');
    const openDetails = id => router.visit('/bookings/' + id + '?from=desktop-bookings&mode=client');
    const openChat = id => router.visit('/test-chat/' + id + '?from=desktop-messages&mode=client');

    return <div className="sl-market">
        <header className="sl-market-header">
            <div className="sl-market-width sl-market-bar">
                <button type="button" onClick={explore} className="sl-market-brand">
                    <span aria-hidden="true">S</span>SkillLink
                </button>
                <nav aria-label="Customer navigation">
                    {navigation.map(([key, label]) => {
                        const active = view === key || (key === 'explore' && ['discovery', 'scanner', 'planner'].includes(view));
                        return <button key={key} type="button" aria-current={active ? 'page' : undefined} onClick={() => navigate(key)}>
                            {label}
                        </button>;
                    })}
                </nav>
                <div className="sl-market-header-actions">
                    <button type="button" className="sl-market-bell" aria-label={'Notifications' + (unreadNotificationsCount ? ', ' + unreadNotificationsCount + ' unread' : '')}
                        aria-current={view === 'notifications' ? 'page' : undefined} onClick={() => navigate('notifications')}>
                        <FiBell aria-hidden="true" />
                        {unreadNotificationsCount > 0 && <span aria-hidden="true">{unreadNotificationsCount}</span>}
                    </button>
                    <div className="sl-market-account" ref={dropdown}>
                        <button type="button" className="sl-market-account-button" onClick={() => setAccountOpen(!accountOpen)}
                            aria-label="Account options" aria-expanded={accountOpen} aria-controls="desktop-account-options">
                            <span className="sl-market-avatar"><UserAvatar name={user.name} /></span><FiChevronDown aria-hidden="true" />
                        </button>
                        {accountOpen && <div id="desktop-account-options" className="sl-market-account-panel">
                            <strong>{user.name}</strong>
                            <Link href="/settings?section=client-profile&from=home"><FiSettings aria-hidden="true" />Settings</Link>
                            <button type="button" onClick={onSwitchToWork}><FiTool aria-hidden="true" />{user.is_repairer ? 'Switch to provider' : 'Offer services'}</button>
                            <button type="button" onClick={() => router.post('/logout')}>Sign out</button>
                        </div>}
                    </div>
                </div>
            </div>
        </header>

        <main className="sl-market-width sl-market-main">
            {view === 'explore' && <>
                <section className="sl-market-hero" aria-labelledby="marketplace-heading">
                    <img src={asset('hero')} alt="" fetchPriority="high" />
                    <div className="sl-market-hero-content">
                        <p className="sl-market-greeting">Hi, {user.name?.trim().split(/\s+/)[0] || 'there'}</p>
                        <h1 id="marketplace-heading" ref={heading} tabIndex={-1}>Find the right help<br />for today.</h1>
                        <form className="sl-market-search" onSubmit={findProviders}>
                            <label className="sl-market-field">
                                <span>Service</span>
                                <span className="sl-market-input"><FiSearch aria-hidden="true" />
                                    <input type="search" placeholder="Try plumbing or carpentry" value={search}
                                        onChange={event => { setSearch(event.target.value); setPickedService(null); setSearchHint(''); }} required />
                                </span>
                            </label>
                            <AreaSelect areas={pilotAreas} value={jobContext.area} onChange={changeArea} required />
                            <button className="sl-market-primary" type="submit">Find Providers</button>
                        </form>
                        {(searchHint || (search.trim() && !pickedService && matches.length > 0)) && <div className="sl-market-matches">
                            {searchHint && <p role="status">{searchHint}</p>}
                            {matches.slice(0, 6).map(category => <button key={category.slug} type="button"
                                onClick={() => { setPickedService(category); setSearch(category.name); setSearchHint(''); }}>{category.name}</button>)}
                        </div>}
                    </div>
                </section>

                <section className="sl-market-section" aria-labelledby="services-heading">
                    <h2 id="services-heading">Explore Services</h2>
                    <div className="sl-market-groups" aria-label="Service groups">
                        {Object.keys(grouped).map(name => {
                            const Icon = groups[name]?.icon ?? FiGrid;
                            return <button type="button" key={name} aria-pressed={currentGroup === name} onClick={() => setGroup(name)}>
                                <Icon aria-hidden="true" />{name}
                            </button>;
                        })}
                    </div>
                    <div className="sl-market-grid" aria-label={currentGroup}>
                        {(grouped[currentGroup] || []).map(category => <button className="sl-market-service" type="button" key={category.slug}
                            onClick={() => navigate('discovery', category)}>
                            <img src={asset(photographedServices.has(category.slug) ? category.slug : groups[currentGroup]?.photo ?? 'carpentry')}
                                alt="" width="640" height="400" loading="lazy" />
                            <span>{category.name}</span>
                        </button>)}
                    </div>
                </section>

                <section className="sl-market-section" aria-labelledby="assistance-heading">
                    <h2 id="assistance-heading">Not sure where to start?</h2>
                    <div className="sl-market-assistance">
                        <article><span className="sl-market-icon"><FiCamera aria-hidden="true" /></span>
                            <div><h3>Problem Scanner</h3><p>Upload a photo to get preliminary guidance and identify a service.</p>
                                <button type="button" className="sl-market-secondary" onClick={() => navigate('scanner')}>Scan a Problem</button></div>
                        </article>
                        <article><span className="sl-market-icon"><FiClipboard aria-hidden="true" /></span>
                            <div><h3>Project Planner</h3><p>Describe your project to get a starting plan and suggested services.</p>
                                <button type="button" className="sl-market-secondary" onClick={() => navigate('planner')}>Plan a Project</button></div>
                        </article>
                    </div>
                </section>

                <section className="sl-market-section" aria-labelledby="appointment-heading">
                    <div className="sl-market-section-heading"><h2 id="appointment-heading">Upcoming booking</h2>
                        <button className="sl-market-text-button" type="button" onClick={() => navigate('bookings')}>My Bookings</button>
                    </div>
                    <Upcoming appointment={appointment} onExplore={() => document.getElementById('services-heading')?.scrollIntoView()} onDetails={openDetails} />
                </section>
            </>}

            {view === 'discovery' && <>
                <button className="sl-market-back" type="button" onClick={explore}><FiChevronLeft aria-hidden="true" />Explore Services</button>
                <h1 className="sl-market-title" tabIndex={-1} ref={heading}>Provider Discovery</h1>
                <div className="sl-market-discovery">
                    <aside className="sl-market-filters" aria-label="Provider filters">
                        <label className="sl-market-field"><span>Service</span><span className="sl-market-input">
                            <select value={selectedCategory?.slug ?? ''} onChange={event => {
                                const category = categories.find(item => item.slug === event.target.value);
                                if (category) navigate('discovery', category);
                            }}>
                                <option value="" disabled>Choose a service</option>
                                {Object.entries(grouped).map(([name, items]) => <optgroup key={name} label={name}>
                                    {items.map(item => <option key={item.slug} value={item.slug}>{item.name}</option>)}
                                </optgroup>)}
                            </select><FiChevronDown aria-hidden="true" />
                        </span></label>
                        <JobContextFields idPrefix="desktop-job" resetPinOnAreaChange value={jobContext}
                            onChange={onJobContextChange} pilotAreas={pilotAreas} accountLocation={user.location} />
                    </aside>
                    <section className="sl-market-results" aria-label="Suggested providers" aria-busy={suggestionsLoading}>
                        <div className="sl-market-section-heading"><h2>{selectedCategory?.name || 'Suggested providers'}</h2>
                            {jobContext.area && <span><FiMapPin aria-hidden="true" />{pilotAreas[jobContext.area]}</span>}
                        </div>
                        {!selectedCategory || !jobContext.area ? <EmptyState Icon={FiCompass} title="Set up your search">
                            Choose a service and job area to see suggested providers.
                        </EmptyState> : suggestionsLoading ? <p className="sl-market-feedback" role="status">Loading suggested providers…</p>
                            : suggestionsError ? <p className="sl-market-feedback" role="alert">{suggestionsError}</p>
                                : repairers.length ? repairers.map(provider => <ProviderCard key={provider.user_id} provider={provider} onBooking={onRepairerSelect} />)
                                    : <EmptyState Icon={FiSearch} title="No providers found">Try another service or job area.</EmptyState>}
                    </section>
                </div>
            </>}

            {view === 'bookings' && <div className="sl-market-secondary-view">
                <h1 className="sl-market-title" tabIndex={-1} ref={heading}>My Bookings</h1>
                <section><h2>Upcoming booking</h2><Upcoming appointment={appointment} onExplore={explore} onDetails={openDetails} /></section>
                {completionJobs.length > 0 && <section><h2>Work updates</h2>
                    {completionJobs.map(job => <article className="sl-market-row" key={job.id}>
                        <div><h3>{job.service_type}</h3><p>{job.status === 'completion_disputed' ? 'Issue reported' : 'Work needs your confirmation'}</p>
                            {job.completion_issue_reason && <p>{job.completion_issue_reason}</p>}</div>
                        <button type="button" className="sl-market-secondary" onClick={() => openDetails(job.id)}>View completion details</button>
                    </article>)}
                </section>}
                <section><div className="sl-market-section-heading"><h2>Booking history</h2>
                    {pendingReviewsCount > 0 && <span>{pendingReviewsCount} awaiting review</span>}
                </div>
                    {!history.length && <EmptyState Icon={FiClock} title="No completed bookings">Your completed bookings and reviews will appear here.</EmptyState>}
                    {history.map(job => <article className="sl-market-row" key={job.id}>
                        <div><h3>{job.service_type}</h3><p>{job.repairer_profile?.business_name || 'Service provider'} · {new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' }).format(new Date(job.scheduled_at))}</p>
                            {job.review && <p><FiStar aria-hidden="true" /> Your rating {job.review.rating}/5</p>}</div>
                        <div className="sl-market-row-actions">
                            <button type="button" className="sl-market-secondary" onClick={() => openDetails(job.id)}>View details</button>
                            {job.client_accepted_at && !job.review && <button type="button" className="sl-market-secondary" onClick={() => setReviewingJob(job)}>Leave a review</button>}
                        </div>
                    </article>)}
                </section>
            </div>}

            {view === 'messages' && <div className="sl-market-secondary-view">
                <h1 className="sl-market-title" tabIndex={-1} ref={heading}>Messages</h1>
                {!conversations.length && <EmptyState Icon={FiMessageCircle} title="No messages yet">Your booking conversations will appear here.</EmptyState>}
                {conversations.map(chat => <button className="sl-market-row sl-market-message" type="button" key={chat.id} onClick={() => openChat(chat.booking_id)}>
                    <span className="sl-market-provider-avatar"><UserAvatar name={chat.other_user_name} /></span>
                    <span><strong>{chat.other_user_name}</strong><small>{chat.service_type} · Booking #{chat.booking_id}</small>
                        <span>{chat.last_message_content || 'No messages yet'}</span></span>
                    {chat.last_message_time && <time dateTime={chat.last_message_at}>{chat.last_message_time}</time>}
                </button>)}
            </div>}

            {view === 'notifications' && <div className="sl-market-secondary-view">
                <h1 className="sl-market-title" tabIndex={-1} ref={heading}>Notifications</h1>
                <NotificationsView notifications={notifications} onOpen={onOpenNotification} />
            </div>}

            {(view === 'scanner' || view === 'planner') && <div className="sl-market-secondary-view sl-market-ai">
                {view === 'scanner'
                    ? <ProblemScanner onBack={explore} catalogCategories={categories} onSelectCategory={category => navigate('discovery', category)} />
                    : <ProjectPlanner onBack={explore} catalogCategories={categories} onSelectCategory={category => navigate('discovery', category)} />}
            </div>}
        </main>
        {reviewingJob && <ReviewModal booking={reviewingJob} onClose={() => setReviewingJob(null)} />}
    </div>;
}
