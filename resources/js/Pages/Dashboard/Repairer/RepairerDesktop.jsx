import { AccentIcon, BookingStatus, bookingTone } from '../../../Components/MobileUi';
import { FiBriefcase, FiCheckCircle, FiInbox, FiXCircle } from 'react-icons/fi';
import MessagingWorkspace from '../../Chat/MessagingWorkspace';
import '../../../skilllink.css';
import DesktopWorkspace, { ProviderHeading } from '../../../Layouts/DesktopWorkspace';
import React, { useState, useEffect } from 'react';
import { Link, router, useForm, usePage } from '@inertiajs/react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import 'leaflet/dist/leaflet.css';
import L from 'leaflet';
import NotificationsView from '../NotificationsView';
import useMobileTab from '../useMobileTab';
import { formatManilaSchedule, nextConfirmedBooking } from './providerHomeBooking';

// --- 1. LEAFLET SETUP & HELPERS ---

delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
    iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
    iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
    shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

const createEmojiIcon = (type) => {
    const emoji = type === 'customer' ? '📍' : '🛠️';
    return L.divIcon({
        className: 'custom-emoji-marker',
        html: `<div style="font-size: 30px; line-height: 1; filter: drop-shadow(0 2px 2px rgba(0,0,0,0.3)); transform: translate(-50%, -50%);">${emoji}</div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
    });
};

function FitBounds({ markers }) {
    const map = useMap();
    useEffect(() => {
        if (markers.length > 0) {
            const validMarkers = markers.filter(m => m[0] !== 0 && !isNaN(m[0]));
            if (validMarkers.length > 0) {
                const bounds = L.latLngBounds(validMarkers);
                map.fitBounds(bounds, { padding: [50, 50], animate: false });
            }
        }
    }, [markers, map]);
    return null;
}

function MapInvalidator() {
    const map = useMap();
    useEffect(() => {
        const timer = window.setTimeout(() => map.invalidateSize(), 200);
        return () => window.clearTimeout(timer);
    }, [map]);
    return null;
}

function getDistance(lat1, lon1, lat2, lon2) {
    if (!lat1 || !lon1 || !lat2 || !lon2) return "N/A";
    const R = 6371;
    const dLat = (lat2 - lat1) * (Math.PI / 180);
    const dLon = (lon2 - lon1) * (Math.PI / 180);
    const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
              Math.cos(lat1 * (Math.PI / 180)) * Math.cos(lat2 * (Math.PI / 180)) *
              Math.sin(dLon / 2) * Math.sin(dLon / 2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    return (R * c).toFixed(1);
}

// --- 2. MAIN COMPONENT ---

export default function RepairerDesktop({
    user,
    profile,
    jobs = [],
    schedule = [],
    conversations = [],
    notifications = [],
    unreadNotificationsCount = 0,
    onOpenNotification,
    isGoogleConnected,
    onSwitchToCustomer,
    onApprove,
    onReject,
    onComplete
}) {
    // --- STATE ---
    const [isOnSchedule, setIsOnSchedule] = useState(schedule && schedule.some(day => day.is_active));
    const [activeTab, setActiveTab, , syncTab] = useMobileTab('jobs', { home: 'jobs', settings: 'jobs' });
    const { url } = usePage();
    const [selectedStatus, setSelectedStatus] = useState('pending');
    const [scheduleSaved, setScheduleSaved] = useState(false);

    // MODAL STATE
    const [selectedJobId, setSelectedJobId] = useState(null);
    const selectedJob = jobs.find(job => job.id === selectedJobId) ?? null;
    useEffect(() => {
        const params = new URL(url, window.location.origin).searchParams;
        if (params.get('job') !== 'pending' || params.get('from') !== 'notifications') {
            setSelectedJobId(null);
            return;
        }
        syncTab('jobs');
        setSelectedStatus('pending');
        setSelectedJobId(Number(params.get('booking')) || null);
    }, [url, syncTab]);
    useEffect(() => {
        if (!selectedJobId) return;
        const closeOnEscape = event => { if (event.key === 'Escape') setSelectedJobId(null); };
        document.addEventListener('keydown', closeOnEscape);
        return () => document.removeEventListener('keydown', closeOnEscape);
    }, [selectedJobId]);
    const setSelectedJob = job => setSelectedJobId(job?.id ?? null);

    const { data, setData, put, processing, errors } = useForm({
        schedule: (schedule && schedule.length > 0) ? schedule : []
    });

    const currentView = !isOnSchedule && isGoogleConnected && activeTab !== 'notifications' ? 'schedule' : activeTab;

    // --- ACTIONS ---
    const updateDay = (index, field, value) => {
        setScheduleSaved(false);
        setData('schedule', data.schedule.map((day, position) => position === index ? { ...day, [field]: value } : day));
    };

    const saveSchedule = () => {
        setScheduleSaved(false);
        put('/repairer/availability', {
            preserveScroll: true,
            onSuccess: () => {
                const newStatus = data.schedule.some(day => day.is_active);
                setIsOnSchedule(newStatus);
                setScheduleSaved(true);
            }
        });
    };

    const handleOpenChat = (bookingId) => {
        router.visit(`/test-chat/${bookingId}`);
    };

    const handleApproveAndClose = (id) => { onApprove(id); setSelectedJob(null); };
    const handleRejectAndClose = (id) => { onReject(id); setSelectedJob(null); };

    const handleCompleteAndClose = (id) => {
        onComplete(id);
        setSelectedJob(null);
    };

    const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

    // --- 3. SUB-COMPONENTS ---

    // THE DESKTOP MAP MODAL
    const JobDetailsModal = ({ job, onClose }) => {
        if (!job) return null;

        const repairerLat = parseFloat(profile?.location?.latitude ?? user?.location?.latitude);
        const repairerLng = parseFloat(profile?.location?.longitude ?? user?.location?.longitude);
        const customerLat = parseFloat(job.latitude);
        const customerLng = parseFloat(job.longitude);
        const hasCustomerLocation = !isNaN(customerLat) && !isNaN(customerLng);
        const hasRepairerLocation = !isNaN(repairerLat) && !isNaN(repairerLng);
        const mapCenter = hasCustomerLocation ? [customerLat, customerLng] : [repairerLat, repairerLng];
        const distance = hasCustomerLocation && hasRepairerLocation ? getDistance(repairerLat, repairerLng, customerLat, customerLng) : null;

        const openGoogleMaps = () => {
            if (!hasCustomerLocation || !hasRepairerLocation) return alert("Saved locations are unavailable.");
            window.open(`https://www.google.com/maps/dir/?api=1&origin=${repairerLat},${repairerLng}&destination=${customerLat},${customerLng}&travelmode=driving`, '_blank');
        };

        return (
            <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4">
                <div onClick={onClose} className="absolute inset-0 bg-black/60 backdrop-blur-sm transition-opacity"></div>

                <div role="dialog" aria-modal="true" aria-label="Booking request details" className="sl-surface-card w-[900px] max-w-[95vw] h-[600px] max-h-[90vh] rounded-2xl relative z-10 shadow-2xl flex overflow-hidden animate-scale-up">

                    {/* LEFT SIDE: MAP */}
                    <div className="w-1/2 bg-[#f4f6f8] relative h-full">
                        {(hasCustomerLocation || hasRepairerLocation) ? <MapContainer zoomAnimation={false} fadeAnimation={false} markerZoomAnimation={false}
                            key={job.id}
                            center={mapCenter}
                            zoom={13}
                            style={{ height: '100%', width: '100%' }}
                        >
                            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap contributors" />
                            {hasRepairerLocation && <Marker position={[repairerLat, repairerLng]} icon={createEmojiIcon('repairer')}>
                                <Popup><strong>You (Repairer)</strong></Popup>
                            </Marker>}
                            {hasCustomerLocation && (
                                <Marker position={[customerLat, customerLng]} icon={createEmojiIcon('customer')}>
                                    <Popup><strong>Client service location</strong>{distance && <><br/>{distance} km away</>}</Popup>
                                </Marker>
                            )}
                            {hasCustomerLocation && hasRepairerLocation && <FitBounds markers={[[repairerLat, repairerLng], [customerLat, customerLng]]} />}
                            <MapInvalidator />
                        </MapContainer> : <p className="p-8 text-sm text-[#647084]">No saved coordinates are available for this booking.</p>}

                        {/* Overlay Info */}
                        {distance && <div className="absolute bottom-6 left-6 z-[500] bg-white/90 backdrop-blur-md px-4 py-3 rounded-xl shadow-sm border border-white/50">
                             <div className="flex items-center gap-3">
                                <span className="text-2xl">🚗</span>
                                <div>
                                    <p className="text-[10px] text-gray-500 font-bold uppercase tracking-wider">Est. Trip</p>
                                    <p className="font-semibold text-[#172335] leading-none text-lg">{distance} km</p>
                                </div>
                             </div>
                        </div>}

                        {/* Google Maps Button */}
                        {hasCustomerLocation && hasRepairerLocation && (
                            <button
                                onClick={openGoogleMaps}
                                // Changed button to Brown
                                className="absolute bottom-6 right-6 z-[500] bg-[#0965e8] text-white h-14 w-14 rounded-full shadow-sm flex items-center justify-center text-2xl hover:bg-[#0753be] active:scale-95 transition-transform border-4 border-white"
                                title="Open in Google Maps"
                            >
                                🗺️
                            </button>
                        )}
                    </div>

                    {/* RIGHT SIDE: DETAILS */}
                    <div className="w-1/2 p-8 flex flex-col h-full bg-[var(--sl-page)]">
                        <div className="flex justify-between items-start mb-6">
                            <div>
                                <span className={`inline-block px-3 py-1 rounded-lg text-xs font-bold uppercase tracking-wider mb-2 ${
                                    job.status === 'pending' ? 'bg-orange-50 text-orange-700' : 'bg-[#edf4ff] text-[#172335]'
                                }`}>
                                    {job.status === 'pending' ? 'New Request' : job.status}
                                </span>
                                <h2 className="text-3xl font-semibold text-[#172335] leading-tight">{job.service_type}</h2>
                            </div>
                            <button onClick={onClose} className="bg-[#f4f6f8] hover:bg-[#edf4ff] p-2 rounded-full transition-colors text-[#172335]">
                                ✕
                            </button>
                        </div>

                        <div className="space-y-6 flex-grow overflow-y-auto pr-2">
                            {/* Customer Row */}
                            <div className="flex items-center gap-4">
                                <div className="h-12 w-12 bg-[#f4f6f8] rounded-full flex items-center justify-center text-xl font-semibold text-[#647084] border border-[var(--sl-border)]">
                                    {job.customer?.name?.charAt(0) || '?'}
                                </div>
                                <div>
                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Customer Name</p>
                                    <p className="font-bold text-[#172335] text-lg">{job.customer?.name}</p>
                                </div>
                            </div>

                            {/* Date Row */}
                            <div className="flex items-center gap-4">
                                <div className="h-12 w-12 flex items-center justify-center text-xl bg-[#edf4ff] rounded-xl text-[#172335]">📅</div>
                                <div>
                                    <p className="text-[10px] text-gray-400 font-bold uppercase">Scheduled Date</p>
                                    <p className="font-bold text-[#172335] text-lg">
                                        {new Date(job.scheduled_at).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                                        <span className="text-gray-400 text-sm mx-2">|</span>
                                        {new Date(job.scheduled_at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                                    </p>
                                </div>
                            </div>

                            {/* Description Box */}
                            <div className="bg-[#f4f6f8] p-5 rounded-2xl border border-[var(--sl-border)]">
                                <p className="text-[10px] text-gray-400 font-bold uppercase mb-2">Issue Description</p>
                                <p className="text-gray-700 font-medium leading-relaxed text-sm">
                                    "{job.problem_description || 'No description provided.'}"
                                </p>
                            </div>
                        </div>

                        {/* Footer Actions */}
                        <div className="pt-6 border-t border-[var(--sl-border)] mt-auto">
                            {job.status === 'pending' ? (
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => handleRejectAndClose(job.id)}
                                        className="py-4 rounded-xl border-2 border-red-100 text-red-600 font-bold hover:bg-red-50 transition-colors"
                                    >
                                        Decline
                                    </button>
                                    <button
                                        onClick={() => handleApproveAndClose(job.id)}
                                        className="py-4 rounded-xl bg-[#0965e8] text-white font-bold shadow-sm hover:bg-[#0753be] transition-colors"
                                    >
                                        Accept Job
                                    </button>
                                </div>
                            ) : ['confirmed', 'in_progress'].includes(job.status) ? (
                                <div className="grid grid-cols-2 gap-4">
                                    <button
                                        onClick={() => handleOpenChat(job.id)}
                                        className="py-4 rounded-xl bg-[#edf4ff] text-[#172335] font-bold border border-[var(--sl-border)] hover:bg-[#edf4ff] transition-colors"
                                    >
                                        Message
                                    </button>
                                    <button
                                        onClick={() => handleCompleteAndClose(job.id)}
                                        className="py-4 rounded-xl bg-[#0965e8] text-white font-bold hover:bg-[#0753be] shadow-sm transition-colors"
                                    >
                                        Request Confirmation
                                    </button>
                                </div>
                            ) : (
                                <button onClick={() => router.visit(`/bookings/${job.id}`)} className="w-full py-4 rounded-xl bg-[#0965e8] text-white font-bold">
                                    View completion and payment
                                </button>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        );
    };

    const groups = [
        ['pending', 'Incoming requests', 'amber', jobs.filter(job => job.status === 'pending'), FiInbox],
        ['active', 'Active jobs', 'indigo', jobs.filter(job => ['confirmed', 'in_progress', 'completion_requested', 'completion_disputed'].includes(job.status)), FiBriefcase],
        ['completed', 'Completed bookings', 'green', jobs.filter(job => job.status === 'completed'), FiCheckCircle],
        ['closed', 'Cancelled or declined', 'red', jobs.filter(job => ['cancelled', 'rejected'].includes(job.status)), FiXCircle],
    ];
    const [, jobTitle, jobTone, selectedJobs] = groups.find(([key]) => key === selectedStatus) || groups[0];
    const nextJob = nextConfirmedBooking(jobs);

    const jobPanel = <>
        <div className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4" role="group" aria-label="Filter jobs">
            {groups.map(([key, label, tone, entries, Icon]) => <button type="button" key={key} data-tone={tone} aria-pressed={key === selectedStatus}
                onClick={() => setSelectedStatus(key)} className="sl-surface-card sl-semantic-card sl-summary-selection rounded-xl p-4 text-left">
                <span className="mb-2 flex items-center justify-between gap-2">
                    <strong className="text-2xl tabular-nums text-[var(--sl-icon-ink)]">{entries.length}</strong>
                    <AccentIcon Icon={Icon} tone={null} />
                </span>
                <span className="text-sm font-semibold">{label}</span>
            </button>)}
        </div>
        {nextJob && <div className="sl-surface-card sl-semantic-card mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl p-4" data-tone="blue">
            <div><p className="text-xs font-bold uppercase tracking-wide text-[var(--sl-icon-ink)]">Next confirmed booking</p>
                <p className="mt-1 font-semibold">{nextJob.service_type} · {nextJob.customer?.name || 'Customer'}</p><p className="text-sm">{formatManilaSchedule(nextJob.scheduled_at)}</p></div>
            <Link href={'/bookings/' + nextJob.id} className="sl-tone-action">View booking</Link>
        </div>}
        <section className="sl-surface-card overflow-hidden rounded-xl">
            <header className="border-b border-[var(--sl-border)] p-4"><h2 className="text-lg font-bold">{jobTitle}</h2></header>
            {!selectedJobs.length ? <p className="p-6 text-sm text-[var(--sl-text-muted)]">No bookings in this section.</p> :
                <div className="grid gap-2 p-3">
                    {selectedJobs.map(job => <article key={job.id} data-tone={bookingTone(job.status) || jobTone}
                        className="sl-semantic-card grid items-center gap-2 rounded-lg px-4 py-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
                        <div className="min-w-0"><p className="text-xs text-[var(--sl-text-muted)]">Booking #{job.id}</p>
                            <h3 className="break-words font-bold">{job.service_type}</h3><p className="text-sm">{job.customer?.name || 'Customer'}</p></div>
                        <time dateTime={job.scheduled_at} className="text-sm">{formatManilaSchedule(job.scheduled_at)}</time>
                        <BookingStatus status={job.status} />
                        {job.status === 'pending'
                            ? <button type="button" className="sl-tone-action" onClick={() => setSelectedJob(job)}>Review request</button>
                            : <Link href={'/bookings/' + job.id} className="rounded-lg border border-[var(--sl-control-border)] bg-[var(--sl-card)] px-3 py-2 text-sm font-semibold">View booking</Link>}
                    </article>)}
                </div>}
        </section>
    </>;

    // 4. SCHEDULE VIEW
    const schedulePanel = (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_clamp(16rem,32%,29rem)]">
             <div data-tone="indigo" className="sl-surface-card sl-semantic-card p-5 rounded-xl h-fit order-last">
                <h3 className="font-bold text-lg mb-2 text-[#172335]">Calendar Sync</h3>
                <p className="text-sm text-gray-500 mb-6">Weekly availability is saved in SkillLink. Connect Calendar to add accepted bookings to Google Calendar; this does not block busy times automatically.</p>
                {isGoogleConnected ? (
                    <div className="flex items-center gap-2 text-green-700 font-bold bg-green-50 p-3 rounded-lg"><span>✓</span> Google Calendar Connected</div>
                ) : (
                    <a href="/auth/calendar/connect" className="block w-full text-center bg-[#0965e8] text-white py-2 rounded-lg font-bold hover:bg-[#0753be]">Connect Google Calendar</a>
                )}
            </div>
            <div className="sl-surface-card rounded-xl overflow-hidden">
                <div className="p-5 border-b border-[var(--sl-border)] bg-[var(--sl-planner)] flex justify-between items-center">
                    <h3 className="font-bold text-lg text-[#172335]">Weekly Availability</h3>
                    {processing && <span className="text-xs text-[#0965e8] animate-pulse">Saving...</span>}
                </div>
                <div className="divide-y divide-[#faf9f6]">
                    {data.schedule.map((day, index) => (
                        <div key={day.day_of_week} className="p-4 flex items-center justify-between hover:bg-[#f4f6f8] transition-colors">
                            <div className="flex items-center gap-4 w-1/3">
                                <input type="checkbox" aria-label={DAYS[day.day_of_week] + ' available'} checked={day.is_active} onChange={(e) => updateDay(index, 'is_active', e.target.checked)} className="w-5 h-5 rounded text-[#172335] focus:ring-[#0965e8] border-gray-300 cursor-pointer"/>
                                <span className={`font-bold ${day.is_active ? 'text-[#172335]' : 'text-gray-400'}`}>{DAYS[day.day_of_week]}</span>
                            </div>
                            <div className="flex-1 flex justify-end">
                                {day.is_active ? (
                                    <div className="flex items-center gap-3">
                                        <input type="time" aria-label={DAYS[day.day_of_week] + ' start time'} value={day.start_time} onChange={(e) => updateDay(index, 'start_time', e.target.value)} className="bg-white border border-[var(--sl-border)] rounded-lg text-sm px-3 py-2 text-[#172335]"/>
                                        <span className="text-gray-400 font-bold">-</span>
                                        <input type="time" aria-label={DAYS[day.day_of_week] + ' end time'} value={day.end_time} onChange={(e) => updateDay(index, 'end_time', e.target.value)} className="bg-white border border-[var(--sl-border)] rounded-lg text-sm px-3 py-2 text-[#172335]"/>
                                    </div>
                                ) : (<span className="text-sm text-gray-400 italic py-2">Unavailable</span>)}
                            </div>
                        </div>
                    ))}
                </div>
                <div className="p-6 bg-[#f4f6f8] border-t border-[var(--sl-border)]">
                    {scheduleSaved && <p role="status" className="mb-2 text-sm font-semibold text-green-800">Availability saved.</p>}
                    {Object.keys(errors).length > 0 && <p role="alert" className="mb-2 text-sm font-semibold text-red-800">{Object.values(errors)[0]}</p>}
                    <button onClick={saveSchedule} disabled={processing} className="w-full bg-[#0965e8] text-white py-3 rounded-xl font-bold shadow-sm hover:bg-[#0753be] disabled:opacity-50 transition-all transform active:scale-95">
                        {processing ? 'Saving...' : (isOnSchedule ? 'Update Availability' : 'Set Schedule & Go Online')}
                    </button>
                </div>
            </div>
        </div>
    );

    // --- MAIN LAYOUT ---
    return (
        <DesktopWorkspace mode="provider" user={user} active={currentView}
            count={unreadNotificationsCount} businessName={profile?.business_name} onSchedule={isOnSchedule}
            switchRole={onSwitchToCustomer} navigate={setActiveTab}>
            <JobDetailsModal job={selectedJob} onClose={() => setSelectedJob(null)} />
            <main className={currentView === 'chats' ? 'sl-provider-content sl-provider-messages' : 'sl-provider-content'}>
                <ProviderHeading title={{ jobs: 'Jobs', chats: 'Messages', notifications: 'Notifications', schedule: 'Schedule' }[currentView] || 'Jobs'}
                    description={{ jobs: 'Review incoming requests and manage your service bookings.', notifications: 'Booking, message, and payment updates.', schedule: 'Set when customers can request your services.' }[currentView]} />
                {currentView === 'jobs' && jobPanel}

                {currentView === 'chats' && <MessagingWorkspace conversations={conversations} currentUser={user}
                    detailsHref={id => `/bookings/${id}?from=desktop-messages&mode=provider`} />}
                {currentView === 'notifications' && <div className="sl-provider-inbox sl-surface-card rounded-xl p-3"><NotificationsView notifications={notifications} onOpen={onOpenNotification} /></div>}
                {currentView === 'schedule' && schedulePanel}
            </main>
        </DesktopWorkspace>
    );
}
