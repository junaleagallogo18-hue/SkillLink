import { formatManilaSchedule } from '../../manilaTime';
import React, { useState, useEffect, useRef } from 'react';
import { router } from '@inertiajs/react';
import { FiArrowRight, FiBell, FiBriefcase, FiCamera, FiChevronRight, FiClipboard, FiClock, FiHome, FiLogOut, FiMapPin, FiMessageCircle, FiSearch, FiSettings, FiStar, FiTool, FiUser, FiX } from 'react-icons/fi';
import ReviewModal from '../../Components/ReviewModal';
import SkillLinkLogo from '../../Components/SkillLinkLogo';
import ProblemScanner from '../../Components/ProblemScanner';
import ProjectPlanner from '../../Components/ProjectPlanner';
import styles from './MobileDashboard.module.css';
import { groupIcons } from './ServiceCatalog';
import { marketplacePhoto, servicePhoto } from './marketplaceImages';
import { AccentIcon, BookingStatus, bookingTone, Conversations, MobilePageHeader, MobileShortcut } from '../../Components/MobileUi';
import { filterProvidersBySearch, groupCategories, searchCategories } from './catalog';
import { aiServiceDestination } from './aiCategory';
import useMobileTab from './useMobileTab';
import NotificationsView from './NotificationsView';
import JobContextFields, { JobLocationEditor } from './JobContextFields';
import { ServiceQualificationBadge, ServiceQualificationFilter } from '../../Components/ServiceQualification';
import { ProviderRankingStrategyFilter } from '../../Components/ProviderRankingStrategyFilter';

const initials = name => String(name || '').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'S';

function EmptyState({ icon: Icon, title, children, action }) {
    return <div className={styles.empty}>
        <span className={styles.emptyIcon}><Icon aria-hidden="true" /></span>
        <h3>{title}</h3><p>{children}</p>{action}
    </div>;
}

function ProviderCard({ provider, onSelect, pilotAreas }) {
    const profile = provider.repairer_profile;
    const name = profile?.business_name || provider.name || 'Service provider';
    const areas = (profile?.service_areas || []).map(area => pilotAreas[area]).filter(Boolean);
    const reviews = provider.review_summary;
    const rating = Number(reviews?.average ?? profile?.rating);
    return <article className={styles.provider}>
        <div className={styles.providerTop}>
            <span className={styles.avatar} aria-hidden="true">{initials(name)}</span>
            <div className={styles.providerIdentity}>
                <h3>{name}</h3>
                <p><FiMapPin aria-hidden="true" />{areas.join(', ') || 'Service area not selected'}</p>
            </div>
        </div>
        {!!profile?.skills?.length && <div className={styles.skills}>
            {profile.skills.slice(0, 3).map(skill => <span key={skill.id}>{skill.name}</span>)}
        </div>}
        {provider.suggestion && <p className={styles.suggestionReason}>Service match · {provider.suggestion.distance_km === null ? 'Distance unavailable' : `about ${provider.suggestion.distance_km} km straight-line`} · {provider.suggestion.schedule_configured === false ? 'Working hours not set' : provider.suggestion.availability === 'not_checked' ? 'Availability not assessed' : provider.suggestion.availability === 'available' ? 'Available at selected time' : 'Unavailable at selected time'}</p>}
        {!provider.suggestion && provider.schedule_configured === false && <p className={styles.suggestionReason}>Working hours not set</p>}
        {provider.qualification_status && <ServiceQualificationBadge status={provider.qualification_status} titles={provider.reviewed_qualifications} />}
        <div className={styles.providerFooter}>
            {rating > 0 ? <span className={styles.rating}><FiStar aria-hidden="true" />{rating.toFixed(1)}<span>{reviews?.count ? reviews.count + (reviews.count === 1 ? " review" : " reviews") : "Rating"}</span></span> : <span className={styles.muted}>No reviews yet</span>}
            <button type="button" className={styles.primary} onClick={() => onSelect(provider)} aria-label={`View ${name}`}>View provider <FiArrowRight aria-hidden="true" /></button>
        </div>
    </article>;
}

const MobileDashboard = ({
    user, appointment, categories = [], selectedCategory, onSelectCategory,
    repairers = [], allRepairers = [], onRepairerSelect, onSwitchToWork,
    pilotAreas = {}, jobContext, onJobContextChange, onConfirmLocation, onCancelLocationEdit, locationEdit, suggestionsLoading = false, suggestionsError = '', qualificationFilter, onQualificationFilterChange, rankingStrategy, onRankingStrategyChange,
    history = [], completionJobs = [], conversations = [], notifications = [], unreadNotificationsCount = 0, onOpenNotification, pendingReviewsCount = 0,
}) => {
    const [activeTab, setActiveTab, backTo] = useMobileTab('home', { history: 'bookings', upcoming: 'bookings' });
    const [bookingsView, setBookingsView] = useState(() => new URLSearchParams(window.location.search).get('tab') === 'history' ? 'history' : 'upcoming');
    const [reviewingJob, setReviewingJob] = useState(null);
    const [search, setSearch] = useState('');
    const [searchOpen, setSearchOpen] = useState(false);
    const [activeGroup, setActiveGroup] = useState(null);
    const [providerId, setProviderId] = useState(() => new URLSearchParams(window.location.search).get('provider'));
    const selectedProvider = repairers.find(provider => String(provider.user_id) === providerId)
        ?? allRepairers.find(provider => String(provider.user_id) === providerId);
    const [providerReturn, setProviderReturn] = useState('services');
    const searchInputRef = useRef(null);
    const homeSearchRef = useRef(null);
    const searchSheetRef = useRef(null);

    useEffect(() => {
        const restoreServiceStep = () => {
            if (window.matchMedia('(min-width: 768px)').matches) return;
            const params = new URLSearchParams(window.location.search);
            const category = categories.find(item => item.slug === params.get('service'));
            setActiveGroup(category?.service_group || null);
            onSelectCategory(category || null);
            setProviderId(params.get('provider'));
        };
        restoreServiceStep();
        window.addEventListener('popstate', restoreServiceStep);
        return () => window.removeEventListener('popstate', restoreServiceStep);
    }, [categories, onSelectCategory]);

    useEffect(() => {
        const restoreBookingsView = event => setBookingsView(event.state?.skilllinkBookingView || (new URLSearchParams(window.location.search).get('tab') === 'history' ? 'history' : 'upcoming'));
        window.addEventListener('popstate', restoreBookingsView);
        return () => window.removeEventListener('popstate', restoreBookingsView);
    }, []);

    const openBookingsView = view => {
        if (view !== bookingsView) window.history.pushState({ ...window.history.state, skilllinkMobileNavigation: true, skilllinkBookingView: view }, '', window.location.href);
        setBookingsView(view);
    };

    const serviceStep = category => ({ skilllinkServiceStep: { group: category?.service_group, categorySlug: category?.slug } });
    useEffect(() => {
        if (locationEdit && window.matchMedia('(max-width: 767px)').matches) setActiveTab('job-location', serviceStep(selectedCategory));
    }, [locationEdit]);

    const selectServiceCategory = category => {
        setActiveGroup(category.service_group);
        onSelectCategory(category);
        setActiveTab(jobContext.area ? 'services' : 'job-location', serviceStep(category));
        window.scrollTo(0, 0);
    };

    const handleLogout = () => router.post('/logout');
    const handleOpenChat = (bookingId) => router.visit(`/test-chat/${bookingId}`);


    useEffect(() => {
        if (!searchOpen) return;
        searchInputRef.current?.focus();
        const onKeyDown = event => {
            if (event.key === 'Escape') { closeSearch(); return; }
            if (event.key !== 'Tab') return;
            const controls = [...(searchSheetRef.current?.querySelectorAll('button:not(:disabled), input:not(:disabled)') || [])];
            if (!controls.length) return;
            const first = controls[0];
            const last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        };
        const onBack = () => setSearchOpen(false);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('popstate', onBack);
        return () => {
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('popstate', onBack);
        };
    }, [searchOpen]);

    const goHome = () => {
        window.scrollTo({ top: 0, behavior: 'smooth' });
        onSelectCategory(null);
        setActiveGroup(null);
        setProviderId(null);
        setSearch('');
        setActiveTab('home');
    };
    const findProviders = () => {
        setActiveTab('services');
        setActiveGroup(null);
        onSelectCategory(null);
        setSearch('');
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const openAiProviders = category => {
        const destination = aiServiceDestination(categories, category);
        if (destination) selectServiceCategory(destination.category);
    };
    const openProvider = (provider, origin = 'services') => {
        setProviderId(String(provider.user_id));
        setProviderReturn(origin);
        setActiveTab('provider', { ...serviceStep(selectedCategory), skilllinkProviderId: provider.user_id });
        window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    const openSearch = () => {
        if (searchOpen) return;
        window.history.pushState({ ...window.history.state, skilllinkSearch: true }, '', window.location.href);
        setSearchOpen(true);
    };
    const closeSearch = () => {
        setSearch('');
        setSearchOpen(false);
        if (window.history.state?.skilllinkSearch) window.history.back();
        homeSearchRef.current?.focus();
    };
    const finishSearch = () => {
        setSearchOpen(false);
        setSearch('');
        if (window.history.state?.skilllinkSearch) {
            const { skilllinkSearch, ...state } = window.history.state;
            window.history.replaceState(state, '', window.location.href);
        }
    };
    const backFromServices = () => {
        if (selectedCategory && jobContext.area) {
            setActiveTab('job-location', serviceStep(selectedCategory));
        } else {
            goHome();
        }
    };
    const backFromProvider = () => {
        if (window.history.state?.skilllinkMobileNavigation) backTo(providerReturn);
        else setActiveTab(providerReturn, serviceStep(selectedCategory));
    };
    const groups = groupCategories(categories);
    const currentGroup = groups[activeGroup] ? activeGroup : Object.keys(groups)[0];
    const catalog = <section aria-labelledby="mobile-catalog-heading" className={styles.photoCatalog}>
        <h2 id="mobile-catalog-heading">Explore Services</h2>
        <div className={styles.photoTabs} aria-label="Service groups">
            {Object.keys(groups).map(group => {
                const Icon = groupIcons[group] || FiTool;
                return <button key={group} type="button" aria-pressed={currentGroup === group} onClick={() => setActiveGroup(group)}>
                    <Icon aria-hidden="true" />{group}
                </button>;
            })}
        </div>
        <div className={styles.photoGrid}>
            {(groups[currentGroup] || []).map(category => <button key={category.slug} type="button" onClick={() => selectServiceCategory(category)}>
                <img src={servicePhoto(category)} alt="" loading="lazy" width="640" height="400" />
                <strong>{category.name}</strong>
            </button>)}
        </div>
    </section>;
    const searchMatches = searchCategories(categories, search);
    const searchProviders = filterProvidersBySearch(allRepairers, categories, search);
    const tabTitle = { ai: 'Ask AI for Help', upcoming: 'Upcoming Booking', chats: 'Messages', bookings: 'My Bookings', notifications: 'Notifications', settings: 'Settings', scanner: 'Problem Scanner', planner: 'Project Planner' };

    return <div className={`${styles.dashboard} sl-auth-surface`}>
        {['home', 'settings', 'notifications'].includes(activeTab) && <header className={styles.header}>
            {activeTab === 'settings' || activeTab === 'notifications' ? <h1 className={styles.mainTabTitle}>{activeTab === 'settings' ? 'Settings' : 'Notifications'}</h1> : <SkillLinkLogo className="w-32" />}
            {activeTab === 'home' && <div className={styles.headerActions}><button type="button" className={styles.profileButton} onClick={() => router.visit('/settings?section=client-profile&from=home')} aria-label="Open profile">{initials(user?.name)}</button></div>}
        </header>}

        <main className={styles.main}>
            {activeTab === 'home' ? <>
                <section className={styles.photoHero} aria-label="Find a service">
                    <img src={marketplacePhoto('hero')} alt="" fetchPriority="high" />
                    <div><p>Hi, {user?.name?.trim().split(/\s+/)[0] || 'there'}</p><h1>Find the right help<br />for today.</h1></div>
                </section>
                <button ref={homeSearchRef} type="button" className={styles.homeSearch} aria-haspopup="dialog" aria-expanded={searchOpen} onClick={openSearch}>
                    <FiSearch aria-hidden="true" /><span>Search services or providers</span>
                </button>
                {catalog}
                <section className={styles.homeShortcuts} aria-labelledby="mobile-shortcuts-heading">
                    <h2 id="mobile-shortcuts-heading">Your activity and tools</h2>
                    <MobileShortcut Icon={FiClock} tone="blue" title="Upcoming Booking"
                        detail={appointment?.exists ? appointment.type + ' · ' + appointment.day + ' ' + appointment.month + ' · ' + appointment.time : 'No confirmed booking yet'}
                        onClick={() => { setBookingsView('upcoming'); setActiveTab('bookings'); }} />
                    <MobileShortcut Icon={FiMessageCircle} tone="purple" title="Messages" detail="Open booking conversations" onClick={() => setActiveTab('chats')} />
                    <MobileShortcut Icon={FiCamera} tone="teal" title="Problem Scanner" detail="Start with a photo" onClick={() => setActiveTab('scanner')} />
                    <MobileShortcut Icon={FiClipboard} tone="indigo" title="Project Planner" detail="Describe the work you have in mind" onClick={() => setActiveTab('planner')} />
                </section>
            </> : activeTab === 'job-location' ? <>
                <div className={styles.pageHeading}><MobilePageHeader title={selectedCategory?.name || 'Service'} onBack={() => { onCancelLocationEdit(); backTo('services'); }} /></div>
                <div className={styles.tabContent}><JobLocationEditor value={jobContext} accountLocation={user?.location}
                    onConfirm={location => { onConfirmLocation(location); setActiveTab('services', serviceStep(selectedCategory)); }} /></div>
            </> : activeTab === 'services' ? <>
                <div className={styles.pageHeading}><MobilePageHeader title={selectedCategory?.name || 'Explore Services'} onBack={backFromServices} /></div>
                <div className={styles.tabContent}>
                    {!selectedCategory && catalog}
                    {selectedCategory && !jobContext.area && <button type="button" className={styles.primary} onClick={() => setActiveTab('job-location', serviceStep(selectedCategory))}>Set Job Location</button>}
                    {selectedCategory && jobContext.area && <section aria-label={`${selectedCategory.name} providers`}>
                        <JobContextFields value={jobContext} onChange={onJobContextChange} onEdit={() => setActiveTab('job-location', serviceStep(selectedCategory))} />
                        <ServiceQualificationFilter value={qualificationFilter} onChange={onQualificationFilterChange} />
                        <div style={{ marginTop: 12 }}>
                            <ProviderRankingStrategyFilter value={rankingStrategy} onChange={onRankingStrategyChange} />
                        </div>
                        <h2 className={styles.providersHeading} style={{ marginTop: 18 }}>Suggested providers for {selectedCategory.name}</h2>
                        {jobContext.area && <p className={styles.resultCount}>{repairers.length} providers found in {jobContext.areaLabel}</p>}
                        {suggestionsLoading ? <p role="status" className={styles.searchHint}>Loading suggested providers…</p> : suggestionsError ? <p role="alert" className={styles.searchHint}>{suggestionsError}</p> : repairers.length ? <div className={styles.stack}>{repairers.map(provider => <ProviderCard pilotAreas={pilotAreas} key={provider.user_id || provider.id} provider={provider} onSelect={openProvider} />)}</div> : <EmptyState icon={FiSearch} title="No providers found" action={<button type="button" className={styles.primary} onClick={findProviders}>Explore Services</button>}>No providers match the selected filters.</EmptyState>}
                    </section>}
                </div>
            </> : activeTab === 'provider' && selectedProvider ? <>
                <div className={styles.pageHeading}><MobilePageHeader title="Provider details" onBack={backFromProvider} /></div>
                <div className={styles.tabContent}>
                    <section className={styles.providerDetail}>
                        <span className={styles.detailAvatar} aria-hidden="true">{initials(selectedProvider.repairer_profile?.business_name || selectedProvider.name)}</span>
                        <h2>{selectedProvider.repairer_profile?.business_name || selectedProvider.name}</h2>
                        {(selectedProvider.suggestion?.schedule_configured ?? selectedProvider.schedule_configured) === false && <p className={styles.suggestionReason}>Working hours not set</p>}
                        {selectedProvider.repairer_profile?.bio && <p>{selectedProvider.repairer_profile.bio}</p>}
                        {!!selectedProvider.repairer_profile?.skills?.length && <><h3>Services offered</h3><div className={styles.skills}>{selectedProvider.repairer_profile.skills.map(skill => <span key={skill.id}>{skill.name}</span>)}</div></>}
                        <h3>Service areas</h3>
                        <p><FiMapPin aria-hidden="true" /> {(selectedProvider.repairer_profile?.service_areas || []).map(area => pilotAreas[area]).filter(Boolean).join(', ') || 'Service area not selected'}</p>

                    </section>
                    {selectedCategory && jobContext.area && selectedProvider.suggestion
                        ? <button type="button" className={styles.detailBooking} onClick={() => onRepairerSelect(selectedProvider)}>Request booking <FiArrowRight aria-hidden="true" /></button>
                        : <div className={styles.stack}>{categories.filter(category => selectedProvider.repairer_profile?.skills?.some(skill => skill.slug === category.slug)).map(category =>
                            <button type="button" key={category.slug} className={styles.primary} onClick={() => selectServiceCategory(category)}>Find providers for {category.name}</button>)}</div>}
                </div>
            </> : <>
                {activeTab !== 'settings' && activeTab !== 'notifications' && <MobilePageHeader title={tabTitle[activeTab]} onBack={() => backTo('home')} />}
                <div className={styles.tabContent}>
                    {activeTab === 'bookings' && <div className={styles.bookingTabs}><button type="button" aria-current={bookingsView === 'upcoming' ? 'page' : undefined} onClick={() => openBookingsView('upcoming')}>Upcoming</button><button type="button" aria-current={bookingsView === 'history' ? 'page' : undefined} onClick={() => openBookingsView('history')}>History</button></div>}
                    {activeTab === 'ai' && <div className={styles.actionChoices}>
                        <button type="button" onClick={() => setActiveTab('scanner')}><FiCamera aria-hidden="true" /><span><strong>Problem Scanner</strong><small>Use the existing scanner</small></span><FiChevronRight aria-hidden="true" /></button>
                        <button type="button" onClick={() => setActiveTab('planner')}><FiTool aria-hidden="true" /><span><strong>Project Planner</strong><small>Use the existing planner</small></span><FiChevronRight aria-hidden="true" /></button>
                    </div>}
                    {activeTab === 'notifications' && <NotificationsView notifications={notifications} onOpen={onOpenNotification} />}
                    {activeTab === 'bookings' && bookingsView === 'upcoming' && (appointment?.exists ? <section className={styles.historyCard}>
                        <div className={styles.historyMeta}><BookingStatus status="confirmed" /></div>
                        <h2>{appointment.type}{appointment.repairer ? ` · ${appointment.repairer}` : ''}</h2><p>{appointment.day} {appointment.month} · {appointment.time}</p>
                        <div className={styles.bookingActions}><button type="button" className={styles.primary} onClick={() => router.visit(`/bookings/${appointment.id}`)}>View booking details</button>
                        <button type="button" className={styles.textButton} onClick={() => handleOpenChat(appointment.id)}>Open conversation</button></div>
                    </section> : <EmptyState icon={FiClock} title="No upcoming bookings" action={<button type="button" className={styles.primary} onClick={findProviders}>Explore Services</button>}>Find a service when you need one.</EmptyState>)}
                    {activeTab === 'chats' && <Conversations conversations={conversations} onOpen={handleOpenChat} />}
                    {activeTab === 'bookings' && bookingsView === 'history' && <div className={styles.stack}>
                        {completionJobs.map(job => <article className={`${styles.historyCard} sl-semantic-card`} data-tone={bookingTone(job.status)} key={job.id}>
                            <div className={styles.historyMeta}><BookingStatus status={job.status} /></div>
                            <h2>{job.service_type}</h2>{job.completion_issue_reason && <p>{job.completion_issue_reason}</p>}
                            <button type="button" className={styles.primary} onClick={() => router.visit(`/bookings/${job.id}`)}>View completion details</button>
                        </article>)}
                        {history.length === 0 && completionJobs.length === 0 && <EmptyState icon={FiClock} title="No completed jobs yet">Your completed services and reviews will appear here.</EmptyState>}
                        {history.map(job => <article className={`${styles.historyCard} sl-semantic-card`} data-tone={bookingTone(job.status)} key={job.id}>
                        <div className={styles.historyMeta}><BookingStatus status={job.status} /><time>{formatManilaSchedule(job.scheduled_at, { month: 'short', day: 'numeric', year: 'numeric' })}</time></div>
                        <h2>{job.service_type}</h2><p>{job.problem_description}</p>
                        <button type="button" className={styles.textButton} onClick={() => router.visit(`/bookings/${job.id}`)}>Work & payment details</button>
                        {job.client_accepted_at && (!job.review ? <button type="button" className={styles.primary} onClick={() => setReviewingJob(job)}><FiStar aria-hidden="true" />Leave a review</button> : <p className={styles.rating}><FiStar aria-hidden="true" />Your rating: {job.review.rating}</p>)}
                    </article>)}
                    </div>}
                    {activeTab === 'settings' && <div className={`${styles.settingsRows} sl-surface-card`}>
                        <button type="button" onClick={() => router.visit('/settings?section=client-profile')}><AccentIcon Icon={FiUser} tone="blue" /><span className={styles.settingsLabel}><strong>Profile</strong><small>Edit your account information</small></span><FiChevronRight aria-hidden="true" /></button>
                        <button type="button" onClick={() => router.visit('/settings/payment-history?mode=client')}><AccentIcon Icon={FiClock} tone="blue" /><span className={styles.settingsLabel}><strong>Payment History</strong><small>View payment records for your bookings</small></span><FiChevronRight aria-hidden="true" /></button>
                        {user?.is_admin && <button type="button" onClick={() => router.visit('/admin')}><AccentIcon Icon={FiClipboard} tone="blue" /><span className={styles.settingsLabel}><strong>Administrator Workspace</strong><small>Review qualification submissions</small></span><FiChevronRight aria-hidden="true" /></button>}
                        <button type="button" onClick={onSwitchToWork}><AccentIcon Icon={FiBriefcase} tone="teal" /><span className={styles.settingsLabel}><strong>{user?.is_repairer ? 'Switch to Provider' : 'Offer Services'}</strong><small>{user?.is_repairer ? 'Open your provider workspace' : 'Set up a provider profile'}</small></span><FiChevronRight aria-hidden="true" /></button>
                        <button type="button" onClick={handleLogout}><AccentIcon Icon={FiLogOut} tone="red" /><span className={styles.settingsLabel}><strong>Log Out</strong><small>End this session</small></span><FiChevronRight aria-hidden="true" /></button>
                    </div>}
                    {activeTab === 'scanner' && <div><ProblemScanner embedded onFindFixer={findProviders} catalogCategories={categories} onSelectCategory={openAiProviders} /></div>}
                    {activeTab === 'planner' && <div><ProjectPlanner embedded onFindFixer={findProviders} catalogCategories={categories} onSelectCategory={openAiProviders} /></div>}
                </div>
            </>}
        </main>

        {searchOpen && <div className={styles.searchOverlay} onMouseDown={event => { if (event.target === event.currentTarget) closeSearch(); }}>
            <section ref={searchSheetRef} className={styles.searchSheet} role="dialog" aria-modal="true" aria-label="Search services and providers">
                <div className={styles.searchSheetHeading}><h2>Search services and providers</h2><button type="button" onClick={closeSearch} aria-label="Close search"><FiX aria-hidden="true" /></button></div>
                <div className={styles.search}><FiSearch aria-hidden="true" /><input ref={searchInputRef} type="search" aria-label="Search providers or services" placeholder="Try table skirting" value={search} onChange={event => setSearch(event.target.value)} />{search && <button type="button" onClick={() => { setSearch(''); searchInputRef.current?.focus(); }} aria-label="Clear search"><FiX aria-hidden="true" /></button>}</div>
                {!search.trim() ? <p className={styles.searchHint}>Search by service, task, or provider name.</p> : <div className={styles.searchSheetResults}>
                    {searchMatches.length > 0 && <section className={styles.searchResults}><h3>Services</h3>{searchMatches.map(category => <button type="button" key={category.slug} onClick={() => { finishSearch(); selectServiceCategory(category); }}><FiTool aria-hidden="true" /><span>{category.name}<small>{category.service_group}</small></span><FiChevronRight aria-hidden="true" /></button>)}</section>}
                    {searchProviders.length > 0 && <section className={styles.searchResults}><h3>Providers</h3>{searchProviders.map(provider => <ProviderCard pilotAreas={pilotAreas} key={provider.user_id || provider.id} provider={provider} onSelect={item => {
                        const matched = searchMatches.find(category => item.repairer_profile?.skills?.some(skill => skill.slug === category.slug));
                        finishSearch();
                        if (matched) selectServiceCategory(matched);
                        else openProvider(item, 'services');
                    }} />)}</section>}
                    {!searchMatches.length && !searchProviders.length && <p className={styles.searchHint}>No matching services or providers found.</p>}
                </div>}
            </section>
        </div>}

        <nav className={styles.navigation} aria-label="Client navigation">
            <NavButton label="Home" icon={FiHome} isActive={activeTab === 'home'} onClick={goHome} />
            <NavButton label="Notifications" icon={FiBell} isActive={activeTab === 'notifications'} onClick={() => setActiveTab('notifications')} badge={unreadNotificationsCount > 0} badgeCount={unreadNotificationsCount} />
            <NavButton label="Settings" icon={FiSettings} isActive={activeTab === 'settings'} onClick={() => setActiveTab('settings')} />
        </nav>
        {reviewingJob && <ReviewModal booking={reviewingJob} onClose={() => setReviewingJob(null)} />}
    </div>;
};

function NavButton({ label, icon: Icon, isActive, onClick, badge, badgeCount }) {
    return <button type="button" onClick={onClick} className={`${styles.navButton} ${isActive ? styles.activeNav : ''}`} aria-current={isActive ? 'page' : undefined}>
        <span className={styles.navIcon}><Icon aria-hidden="true" />{badge && <span className={styles.badge} aria-label={badgeCount > 0 ? `${badgeCount} unread notifications` : 'Unread messages'}>{badgeCount > 0 ? badgeCount : ''}</span>}</span><span>{label}</span>
    </button>;
}

export default MobileDashboard;
