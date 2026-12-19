import React, { useState, useMemo, useEffect, useRef } from 'react';
import { Head, router } from '@inertiajs/react'; 
import MobileDashboard from './Dashboard/MobileDashboard'; 
import DesktopDashboard from './Dashboard/DesktopDashboard';
import BookingModal from '../Components/BookingModal';
import RepairerDashboard from './Dashboard/Repairer/RepairerDashboard';
import { filterProvidersByCategory } from './Dashboard/catalog';
import { applyConversationEvent, sortConversations } from './Dashboard/conversationState';

// Keep the active draft through Inertia history restores without putting a job pin in browser history or storage.
let discoveryDraft;

export default function Dashboard({ 
    auth, 
    profile, 
    appointment, 
    userLocation,
    quickAccess, 
    history = [], // Ensure default empty array
    completionJobs = [],
    topServices,
    jobs = [], 
    schedule = [],
    repairers = [], 
    calendarStatus,
    scheduleConfigured,
    conversations = [],
    notifications = [],
    unreadNotificationsCount = 0,
    jobCounts = { pending: 0, active: 0, completed: 0 },
    repairerReviews = [],
    serviceCategories = [],
    pilotAreas = {},
}) {
    
    const user = { ...auth.user, location: userLocation };    
    const isRepairer = user.is_repairer || user.role === 'repairer'; 

    const [isWorkMode, setIsWorkMode] = useState(() => isRepairer && new URLSearchParams(window.location.search).get('mode') !== 'client');
    const [selectedRepairer, setSelectedRepairer] = useState(null);
    const [bookingFeedback, setBookingFeedback] = useState('');
    useEffect(() => {
        if (!bookingFeedback) return;
        const timer = window.setTimeout(() => setBookingFeedback(''), 5000);
        return () => window.clearTimeout(timer);
    }, [bookingFeedback]);
    const restoredDraft = discoveryDraft?.userId === user.user_id ? discoveryDraft : null;
    const [selectedCategory, setSelectedCategory] = useState(() => {
        const slug = new URLSearchParams(window.location.search).get('service');
        return serviceCategories.find(category => category.slug === slug) ?? null;
    });
    const [qualificationFilter, setQualificationFilter] = useState(restoredDraft?.qualificationFilter ?? 'all');
    const [rankingStrategy, setRankingStrategy] = useState(restoredDraft?.rankingStrategy ?? 'balanced');
    const [locationEdit, setLocationEdit] = useState(0);
    const [locationRevision, setLocationRevision] = useState(0);
    const editingBooking = useRef(null);
    const resumeBooking = useRef(null);
    const [jobContext, setJobContext] = useState(restoredDraft?.jobContext ?? { area: '', address: '', latitude: null, longitude: null, date: '', time: '' });
    const [suggestedProviders, setSuggestedProviders] = useState([]);
    const [suggestionsLoading, setSuggestionsLoading] = useState(false);
    const [suggestionsError, setSuggestionsError] = useState('');
    const [conversationSummaries, setConversationSummaries] = useState(() => sortConversations(conversations));

    useEffect(() => {
        discoveryDraft = { userId: user.user_id, jobContext, qualificationFilter, rankingStrategy };
    }, [user.user_id, jobContext, qualificationFilter, rankingStrategy]);

    useEffect(() => () => {
        if (window.location.pathname !== '/app') discoveryDraft = undefined;
    }, []);

    useEffect(() => setConversationSummaries(sortConversations(conversations)), [conversations]);

    useEffect(() => {
        if (!selectedCategory?.slug || !jobContext.area) {
            setSuggestedProviders([]);
            setSuggestionsLoading(false);
            setSuggestionsError('');
            return;
        }
        const controller = new AbortController();
        const data = { category: selectedCategory.slug, area: jobContext.area, qualification: qualificationFilter,
            strategy: rankingStrategy, latitude: jobContext.latitude, longitude: jobContext.longitude };
        if (jobContext.date && jobContext.time) data.scheduled_at = `${jobContext.date} ${jobContext.time}`;
        setSuggestedProviders([]);
        setSuggestionsLoading(true);
        setSuggestionsError('');
        window.axios.post('/provider-suggestions', data, { headers: { Accept: 'application/json' }, signal: controller.signal })
            .then(({ data }) => {
                if (controller.signal.aborted) return;
                setSuggestedProviders(data.providers || []);
                if (resumeBooking.current) {
                    const provider = data.providers?.find(row => row.repairer_profile.id === resumeBooking.current);
                    resumeBooking.current = null;
                    if (provider) setSelectedRepairer(provider);
                    else setBookingFeedback('The previous provider is unavailable for this location or filter. Choose a provider from the updated results.');
                }
            })
            .catch(error => {
                if (controller.signal.aborted) return;
                resumeBooking.current = null;
                setSuggestionsError(Object.values(error.response?.data?.errors || {})[0]?.[0] || 'Could not load suggested providers. Try changing the location or filters.');
            })
            .finally(() => { if (!controller.signal.aborted) setSuggestionsLoading(false); });
        return () => controller.abort();
    }, [selectedCategory?.slug, qualificationFilter, rankingStrategy, jobContext.area, jobContext.latitude, jobContext.longitude, jobContext.date, jobContext.time, locationRevision]);

    useEffect(() => {
        let refreshing = false;
        const refreshConversations = () => {
            if (refreshing || document.visibilityState === 'hidden') return;
            refreshing = true;
            router.reload({ only: ['conversations', 'notifications', 'unreadNotificationsCount', 'jobs', 'jobCounts', 'history', 'completionJobs', 'appointment'], preserveState: true, preserveScroll: true, onFinish: () => { refreshing = false; } });
        };
        const timer = window.setInterval(refreshConversations, 8000);
        document.addEventListener('visibilitychange', refreshConversations);

        const channel = `messages.${user.user_id}`;
        let removeListener;
        if (window.Echo) {
            const subscription = window.Echo.private(channel);
            const receive = event => {
                setConversationSummaries(current => applyConversationEvent(current, event, user.user_id));
                refreshConversations();
            };
            subscription.listen('.message.sent', receive);
            removeListener = () => subscription.stopListening('.message.sent', receive);
        }
        return () => {
            window.clearInterval(timer);
            document.removeEventListener('visibilitychange', refreshConversations);
            removeListener?.();
        };
    }, [user.user_id]);

    useEffect(() => {
        const restoreMode = () => setIsWorkMode(isRepairer && new URLSearchParams(window.location.search).get('mode') !== 'client');
        window.addEventListener('popstate', restoreMode);
        return () => window.removeEventListener('popstate', restoreMode);
    }, [isRepairer]);

    const switchMode = work => {
        const url = new URL(window.location.href);
        if (work) url.searchParams.delete('mode');
        else url.searchParams.set('mode', 'client');
        url.searchParams.delete('tab');
        window.history.pushState({ ...window.history.state, skilllinkMobileNavigation: true }, '', url);
        setIsWorkMode(work);
    };

    //  FIXED: Calculated HERE (Before it is used)
    const pendingReviewsCount = useMemo(() => {
        if (!history) return 0;
        return history.filter(job => job.status === 'completed' && job.client_accepted_at && !job.review).length;
    }, [history]);

    // --- LOGIC: FILTER REPAIRERS ---
    const filteredRepairers = useMemo(() => {
        let list = repairers.filter(r => r.user_id !== user.user_id);

        return selectedCategory ? suggestedProviders : filterProvidersByCategory(list, selectedCategory);
    }, [repairers, user.user_id, selectedCategory, suggestedProviders]);

    // --- HANDLERS ---
    const handleSwitchToWorkMode = () => {
        if (isRepairer) {
            switchMode(true);
        } else {
            router.get('/become-repairer');
        }
    };

    const openNotification = id => {
        window.sessionStorage.setItem('skilllink.notificationScroll', String(window.scrollY));
        router.post(`/notifications/${id}/open`, { mode: isWorkMode ? 'provider' : 'client' });
    };

    const confirmLocation = location => {
        const booking = editingBooking.current;
        resumeBooking.current = booking?.providerId ?? null;
        editingBooking.current = null;
        setSuggestedProviders([]);
        setSuggestionsError('');
        setSuggestionsLoading(true);
        setJobContext(previous => ({ ...previous, ...location, ...(booking?.date ? { date: booking.date, time: booking.time } : {}) }));
        setLocationRevision(value => value + 1);
    };

    const changeBookingLocation = ({ date, time }) => {
        editingBooking.current = { providerId: selectedRepairer?.repairer_profile?.id, date, time };
        setSelectedRepairer(null);
        setLocationEdit(value => value + 1);
    };

    const handleRepairerSelect = (repairerOrService) => {
        setSelectedRepairer(repairerOrService);
    };

    const handleCloseModal = () => {
        setSelectedRepairer(null); 
    };

    const serviceType = (selectedCategory || serviceCategories.find(category =>
        selectedRepairer?.repairer_profile?.skills?.some(skill => skill.slug === category.slug)))?.name;

    const handleBookingConfirm = (bookingDetails, callbacks = {}) => {
        if (!selectedRepairer) return;

        const profileData = selectedRepairer.repairer_profile; 
        const realProfileId = profileData?.id;
        


        if (!realProfileId || !serviceType) {
            callbacks.onError?.('Choose a provider with an active service category.');
            callbacks.onFinish?.();
            return;
        }

        router.post('/bookings', {
            repairer_profile_id: realProfileId, 
            service_type: serviceType, 
            scheduled_at: `${bookingDetails.date} ${bookingDetails.time}`, 
            problem_description: bookingDetails.notes || 'No details provided', 
            service_area: bookingDetails.jobArea,
            job_address: bookingDetails.jobAddress,
            job_latitude: bookingDetails.jobLatitude,
            job_longitude: bookingDetails.jobLongitude,
        }, {
            onSuccess: page => {
                setBookingFeedback(page.props.flash?.message || 'Booking request sent.');
                setSelectedRepairer(null);
            },
            onError: (errors) => {
                callbacks.onError?.(Object.values(errors)[0] || 'Booking request could not be sent.');
            },
            onFinish: () => callbacks.onFinish?.(),
        });
    };

    // --- SHARED DATA BUNDLE ---
    // Now this works because pendingReviewsCount is defined above
    const sharedProps = {
        user,
        appointment,
        quickAccess,
        history,
        completionJobs,
        topServices,
        
        conversations: conversationSummaries,
        notifications,
        unreadNotificationsCount,
        onOpenNotification: openNotification,
        categories: serviceCategories,
        pilotAreas,
        jobContext,
        onJobContextChange: setJobContext,
        onConfirmLocation: confirmLocation,
        onCancelLocationEdit: () => { editingBooking.current = null; },
        locationEdit,
        suggestionsLoading,
        suggestionsError,
        qualificationFilter,
        onQualificationFilterChange: setQualificationFilter,
        rankingStrategy,
        onRankingStrategyChange: setRankingStrategy,
        selectedCategory,
        onSelectCategory: setSelectedCategory,
        
        pendingReviewsCount, // 
        
        repairers: filteredRepairers,
        allRepairers: repairers,
        
        onRepairerSelect: handleRepairerSelect, 
        onSwitchToWork: handleSwitchToWorkMode 
    };

    // --- RENDER ---

    if (isWorkMode) {
        return (
            <RepairerDashboard 
                user={user} 
                profile={profile} 
                jobs={jobs}
                schedule={schedule}
                calendarStatus={calendarStatus}
                scheduleConfigured={scheduleConfigured}
                conversations={conversationSummaries}
                notifications={notifications}
                unreadNotificationsCount={unreadNotificationsCount}
                jobCounts={jobCounts}
                onOpenNotification={openNotification}
                reviews={repairerReviews}
                onSwitchToCustomer={() => switchMode(false)}
            />
        );
    }

    return (
        <>
            <Head title="Dashboard" />
            {bookingFeedback && <p role="status" className="fixed left-4 right-4 top-4 z-[10000] mx-auto max-w-md rounded-xl bg-green-50 p-3 text-center text-sm font-semibold text-green-800 shadow-lg">{bookingFeedback}</p>}

            <div className="block md:hidden">
                <MobileDashboard {...sharedProps} />
            </div>

            <div className="hidden md:block">
                <DesktopDashboard {...sharedProps} />
            </div>
            
            <BookingModal 
                repairer={selectedRepairer} 
                serviceType={serviceType}
                onClose={handleCloseModal}
                onConfirm={handleBookingConfirm}
                jobContext={jobContext}
                onChangeLocation={changeBookingLocation}
            />
        </>
    );
}
