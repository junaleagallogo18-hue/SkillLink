import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { router } from '@inertiajs/react';
import {
    FiCalendar, FiCamera, FiChevronDown, FiChevronLeft,
    FiClipboard, FiClock, FiCoffee, FiCompass, FiGrid, FiMapPin,
    FiMonitor, FiSearch, FiStar, FiTool, FiUser,
} from 'react-icons/fi';
import UserAvatar from '../../Components/UserAvatar';
import { BookingStatus, bookingTone } from '../../Components/MobileUi';
import MessagingWorkspace from '../Chat/MessagingWorkspace';
import ReviewModal from '../../Components/ReviewModal';
import ProblemScanner from '../../Components/ProblemScanner';
import ProjectPlanner from '../../Components/ProjectPlanner';
import NotificationsView from './NotificationsView';
import JobContextFields, { JobLocationEditor } from './JobContextFields';
import { ServiceQualificationBadge, ServiceQualificationFilter } from '../../Components/ServiceQualification';
import { ProviderRankingStrategyFilter } from '../../Components/ProviderRankingStrategyFilter';
import { groupCategories, searchCategories } from './catalog';
import { marketplacePhoto as asset, servicePhoto } from './marketplaceImages';
import DesktopWorkspace from '../../Layouts/DesktopWorkspace';

const groups = {
    'Home & Construction': { icon: FiTool },
    'Repair & Technology': { icon: FiMonitor },
    'Food & Events': { icon: FiCoffee },
    'Personal Services': { icon: FiUser },
};
const views = new Set(['explore', 'discovery', 'bookings', 'messages', 'notifications', 'scanner', 'planner']);

function readView() {
    const query = new URLSearchParams(window.location.search);
    const view = query.get('desktop') || { notifications: 'notifications', history: 'bookings', bookings: 'bookings', upcoming: 'bookings', chats: 'messages' }[query.get('tab')];
    return views.has(view) ? view : 'explore';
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
        <div><BookingStatus status="confirmed" /><h3>{appointment.type}</h3><p>{appointment.repairer} · {appointment.time}</p></div>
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
                <span data-availability={suggestion.availability}><FiCalendar aria-hidden="true" />{suggestion.schedule_configured === false ? 'Working hours not set' : availability[suggestion.availability]}</span>
                <span><FiStar aria-hidden="true" />{reviews?.count ? Number(reviews.average).toFixed(1) + ' · ' + reviews.count + (reviews.count === 1 ? ' review' : ' reviews') : 'No reviews yet'}</span>
            </div>
            {provider.qualification_status && <div className="mt-2">
                <ServiceQualificationBadge status={provider.qualification_status} titles={provider.reviewed_qualifications} />
            </div>}
        </div>
        <button type="button" className="sl-market-primary" onClick={() => onBooking(provider)} aria-label={'Request booking with ' + profile.business_name}>Request Booking</button>
    </article>;
}

export default function DesktopDashboard({
    user, appointment, categories, selectedCategory, onSelectCategory, repairers,
    jobContext, onJobContextChange, onConfirmLocation, onCancelLocationEdit, locationEdit, suggestionsLoading, suggestionsError, qualificationFilter, onQualificationFilterChange, rankingStrategy, onRankingStrategyChange,
    onRepairerSelect, onSwitchToWork, conversations, notifications, unreadNotificationsCount,
    onOpenNotification, history, completionJobs, pendingReviewsCount,
}) {
    const [view, setView] = useState(readView);
    const [search, setSearch] = useState('');
    const [pickedService, setPickedService] = useState(null);
    const [group, setGroup] = useState('');
    const [reviewingJob, setReviewingJob] = useState(null);
    const [searchHint, setSearchHint] = useState('');
    const heading = useRef(null);
    const grouped = useMemo(() => groupCategories(categories), [categories]);
    const currentGroup = grouped[group] ? group : Object.keys(grouped)[0];
    const matches = searchCategories(categories, search);

    useEffect(() => {
        const restore = () => {
            const next = readView();
            setView(next);
            if (next === 'discovery') {
                const slug = new URLSearchParams(window.location.search).get('service');
                const category = categories.find(item => item.slug === slug);
                if (category) onSelectCategory(category);
            }
        };
        restore();
        window.addEventListener('popstate', restore);
        return () => window.removeEventListener('popstate', restore);
    }, [categories, onSelectCategory]);

    function navigate(next, category = null) {
        const url = new URL(window.location.href);
        url.searchParams.delete('tab');
        if (next === 'explore') url.searchParams.delete('desktop');
        else url.searchParams.set('desktop', next);
        if (category) url.searchParams.set('service', category.slug);
        else url.searchParams.delete('service');
        url.searchParams.delete('provider');
        const current = window.history.state;
        if (next !== view || (category && current?.skilllinkDesktopService !== category.slug)) {
            window.history.pushState({ ...current, skilllinkDesktopService: category?.slug ?? null }, '', url);
        }
        if (category) {
            onSelectCategory(category);
            setGroup(category.service_group);
        }
        setView(next);
        window.scrollTo(0, 0);
        window.requestAnimationFrame(() => heading.current?.focus({ preventScroll: true }));
    }

    function findProviders(event) {
        event.preventDefault();
        const category = pickedService ?? matches.find(item => item.name.toLocaleLowerCase() === search.trim().toLocaleLowerCase())
            ?? (matches.length === 1 ? matches[0] : null);
        if (category) navigate('discovery', category);
        else setSearchHint(matches.length ? 'Choose one of the matching services below.' : 'Select a service from the catalog.');
    }

    const [editingLocation, setEditingLocation] = useState(false);
    useEffect(() => { if (locationEdit) setEditingLocation(true); }, [locationEdit]);
    const explore = () => navigate('explore');
    const openDetails = id => router.visit('/bookings/' + id + '?from=desktop-bookings&mode=client');

    return <DesktopWorkspace mode="client" user={user}
        active={['discovery', 'scanner', 'planner'].includes(view) ? 'explore' : view}
        count={unreadNotificationsCount} navigate={navigate} switchRole={onSwitchToWork}>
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
                            <img src={servicePhoto(category)}
                                alt="" width="640" height="400" loading="lazy" />
                            <span>{category.name}</span>
                        </button>)}
                    </div>
                </section>

                <section className="sl-market-section" aria-labelledby="assistance-heading">
                    <h2 id="assistance-heading">Not sure where to start?</h2>
                    <div className="sl-market-assistance">
                        <article data-tone="teal"><span className="sl-market-icon"><FiCamera aria-hidden="true" /></span>
                            <div><h3>Problem Scanner</h3><p>Upload a photo to get preliminary guidance and identify a service.</p>
                                <button type="button" className="sl-tone-action" onClick={() => navigate('scanner')}>Scan a Problem</button></div>
                        </article>
                        <article data-tone="indigo"><span className="sl-market-icon"><FiClipboard aria-hidden="true" /></span>
                            <div><h3>Project Planner</h3><p>Describe your project to get a starting plan and suggested services.</p>
                                <button type="button" className="sl-tone-action" onClick={() => navigate('planner')}>Plan a Project</button></div>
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
                        <h2>Provider filters</h2>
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
                        {selectedCategory && (!jobContext.area || editingLocation
                            ? <JobLocationEditor value={jobContext} accountLocation={user.location}
                                onConfirm={location => { onConfirmLocation(location); setEditingLocation(false); }}
                                onCancel={jobContext.area ? () => { onCancelLocationEdit(); setEditingLocation(false); } : undefined} />
                            : <><JobContextFields value={jobContext} onChange={onJobContextChange} onEdit={() => setEditingLocation(true)} />
                                <ServiceQualificationFilter value={qualificationFilter} onChange={onQualificationFilterChange} />
                                <ProviderRankingStrategyFilter value={rankingStrategy} onChange={onRankingStrategyChange} /></>)}
                    </aside>
                    <section className="sl-market-results" aria-label="Suggested providers" aria-busy={suggestionsLoading}>
                        <div className="sl-market-section-heading"><h2>{selectedCategory?.name || 'Suggested providers'}</h2>
                            {jobContext.area && <span><FiMapPin aria-hidden="true" />{jobContext.areaLabel}</span>}
                        </div>
                        {!selectedCategory || !jobContext.area || editingLocation ? <EmptyState Icon={FiCompass} title="Set up your search">
                            Confirm the job location to see suggested providers.
                        </EmptyState> : suggestionsLoading ? <p className="sl-market-feedback" role="status">Loading suggested providers…</p>
                            : suggestionsError ? <p className="sl-market-feedback" role="alert">{suggestionsError}</p>
                                : repairers.length ? repairers.map(provider => <ProviderCard key={provider.user_id} provider={provider} onBooking={onRepairerSelect} />)
                                    : <EmptyState Icon={FiSearch} title="No providers found">Try another service, job area, or qualification filter.</EmptyState>}
                    </section>
                </div>
            </>}

            {view === 'bookings' && <div>
                <h1 className="sl-market-title" tabIndex={-1} ref={heading}>My Bookings</h1>
                <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
                    <div className="min-w-0 space-y-5">
                        <section><h2>Upcoming booking</h2><Upcoming appointment={appointment} onExplore={explore} onDetails={openDetails} /></section>
                        {completionJobs.length > 0 && <section className="sl-section-divider"><h2>Work updates</h2>
                            {completionJobs.map(job => <article className="sl-market-row sl-semantic-card" data-tone={bookingTone(job.status)} key={job.id}>
                                <div><BookingStatus status={job.status} /><h3>{job.service_type}</h3>
                                    {job.completion_issue_reason && <p>{job.completion_issue_reason}</p>}</div>
                                <button type="button" className="sl-market-secondary" onClick={() => openDetails(job.id)}>View completion details</button>
                            </article>)}
                        </section>}
                    </div>
                    <section className="min-w-0 border-[var(--sl-border)] lg:border-l lg:pl-6"><div className="sl-market-section-heading"><h2>Booking history</h2>
                        {pendingReviewsCount > 0 && <span>{pendingReviewsCount} awaiting review</span>}
                    </div>
                        {!history.length && <EmptyState Icon={FiClock} title="No completed bookings">Your completed bookings and reviews will appear here.</EmptyState>}
                        {history.map(job => <article className="sl-market-row sl-semantic-card" data-tone={bookingTone(job.status)} key={job.id}>
                            <div><BookingStatus status={job.status} /><h3>{job.service_type}</h3><p>{job.repairer_profile?.business_name || 'Service provider'} · {new Intl.DateTimeFormat('en-PH', { dateStyle: 'medium', timeZone: 'Asia/Manila' }).format(new Date(job.scheduled_at))}</p>
                                {job.review && <p><FiStar aria-hidden="true" /> Your rating {job.review.rating}/5</p>}</div>
                            <div className="sl-market-row-actions">
                                <button type="button" className="sl-market-secondary" onClick={() => openDetails(job.id)}>View details</button>
                                {job.client_accepted_at && !job.review && <button type="button" className="sl-market-secondary" onClick={() => setReviewingJob(job)}>Leave a review</button>}
                            </div>
                        </article>)}
                    </section>
                </div>
            </div>}

            {view === 'messages' && <div>
                <h1 className="sl-market-title" tabIndex={-1} ref={heading}>Messages</h1>
                <MessagingWorkspace conversations={conversations} currentUser={user}
                    detailsHref={id => `/bookings/${id}?from=desktop-messages&mode=client`} />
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
    </DesktopWorkspace>;
}
