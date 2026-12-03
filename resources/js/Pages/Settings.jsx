import '../skilllink.css';
import React, { useEffect, useState } from 'react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout';
import { Head, Link, usePage, useForm, router } from '@inertiajs/react';
import ProfileEditor from '@/Components/ProfileEditor';
import { FiClock, FiCreditCard, FiFileText } from 'react-icons/fi';
import { AccentIcon, MobilePageHeader, MobileShortcut } from '../Components/MobileUi';
import { ProviderHeading, useDesktopViewport } from '../Layouts/DesktopWorkspace';

export default function Settings({ hasGcashQr = false, hasGoogleLogin = false, accountLocation, providerProfile, availableSkills = [], serviceQualifications = [] }) {
    // Get the logged-in user from the backend
    const { auth, errors: pageErrors, flash } = usePage().props;
    const user = auth.user;
    const query = new URLSearchParams(window.location.search);
    const section = query.get('section');
    const desktop = useDesktopViewport();
    const providerDesktop = desktop && user.is_repairer && query.get('mode') !== 'client'
        && (section !== 'client-profile' || query.get('mode') === 'provider');
    const openedFrom = new URLSearchParams(window.location.search).get('from');
    const providerPaymentView = Boolean(user.is_repairer) && section === 'payment';
    const providerQrView = Boolean(user.is_repairer) && section === 'gcash-qr';
    const providerProfileView = Boolean(user.is_repairer) && section === 'provider-profile';
    const clientProfileView = section === 'client-profile' || (!user.is_repairer && !section);
    const compactMobileView = providerPaymentView || providerQrView || clientProfileView || providerProfileView;
    const title = providerPaymentView ? 'Payment Settings' : providerQrView ? 'GCash QR' : 'Account Settings';
    const mobileBackHref = openedFrom === 'home'
        ? (clientProfileView ? '/app?tab=home&mode=client' : '/app?tab=home')
        : openedFrom === 'notifications' ? '/app?tab=notifications' : (clientProfileView ? '/app?tab=settings&mode=client' : '/app?tab=settings');
    const { data, setData, post, processing, errors, reset } = useForm({ qr_image: null });
    const [qrFeedback, setQrFeedback] = useState('');
    useEffect(() => {
        if (!qrFeedback) return;
        const timer = window.setTimeout(() => setQrFeedback(''), 5000);
        return () => window.clearTimeout(timer);
    }, [qrFeedback]);
    const [qrError, setQrError] = useState('');
    const [removingQr, setRemovingQr] = useState(false);
    const [previewUrl, setPreviewUrl] = useState(null);
    const [qrVersion, setQrVersion] = useState(0);
    useEffect(() => {
        if (!providerDesktop || !data.qr_image) { setPreviewUrl(null); return; }
        const url = URL.createObjectURL(data.qr_image);
        setPreviewUrl(url);
        return () => URL.revokeObjectURL(url);
    }, [providerDesktop, data.qr_image]);
    const uploadQr = event => {
        event.preventDefault();
        setQrFeedback(''); setQrError('');
        post('/provider/gcash-qr', { forceFormData: true, onSuccess: () => { reset('qr_image'); setQrVersion(version => version + 1); setQrFeedback('GCash QR saved.'); }, onError: errors => setQrError(Object.values(errors)[0] || 'Could not save QR.') });
    };

    const removeQr = () => {
        if (removingQr) return;
        setRemovingQr(true); setQrFeedback(''); setQrError('');
        router.delete('/provider/gcash-qr', { onSuccess: () => setQrFeedback('GCash QR removed.'), onError: errors => setQrError(Object.values(errors)[0] || 'Could not remove QR.'), onFinish: () => setRemovingQr(false) });
    };

    const qrForm = <form onSubmit={uploadQr} className="sl-form-surface mt-4 space-y-3">
        <label htmlFor="gcash-qr-file" className="block text-sm font-medium">{hasGcashQr ? 'Replace QR image' : 'Upload QR image'}</label>
        <input key={qrVersion} id="gcash-qr-file" type="file" accept="image/png,image/jpeg" onChange={event => setData('qr_image', event.target.files?.[0] || null)} className="block w-full text-sm" />
        {errors.qr_image && <p role="alert" className="text-sm text-red-700">{errors.qr_image}</p>}
        {qrError && <p role="alert" className="text-sm text-red-700">{qrError}</p>}
        {qrFeedback && <p role="status" className="text-sm text-green-800">{qrFeedback}</p>}
        <button type="submit" disabled={!data.qr_image || processing} className="rounded-xl bg-[var(--sl-brand)] px-4 py-3 text-sm font-semibold text-white">Save QR</button>
    </form>;

    if (providerDesktop) {
        const personal = section === 'client-profile' || !section;
        return <main className="sl-provider-content">
            <Head title={providerQrView ? 'GCash QR' : providerPaymentView ? 'Payments' : 'Account'} />
            {providerQrView ? <>
                <ProviderHeading title="GCash QR" navigation="payments" description="Manage the QR customers use for external GCash payments." />
                <div className="grid gap-4 lg:grid-cols-2">
                    <section className="sl-surface-card sl-semantic-card rounded-xl p-5" data-tone="teal">
                        <h2 className="font-bold">Current configuration</h2>
                        <span className="sl-tone-chip my-3" data-tone={hasGcashQr ? 'green' : 'amber'}>{hasGcashQr ? 'QR configured' : 'QR missing'}</span>
                        {hasGcashQr && <>
                            <img src={'/provider/gcash-qr/image?v=' + qrVersion} alt="Your saved GCash QR" className="max-h-56 max-w-full rounded-lg bg-white object-contain" />
                            <button type="button" disabled={removingQr || processing} onClick={removeQr} className="sl-destructive mt-3 text-sm font-semibold">{removingQr ? 'Removing…' : 'Remove QR'}</button>
                        </>}
                        <p className="mt-3 text-sm">Customers can see this QR after accepting completed work and selecting GCash. Transfers take place outside SkillLink.</p>
                    </section>
                    <section className="sl-surface-card rounded-xl p-5">
                        <h2 className="font-bold">Upload a QR image</h2>
                        <p className="mt-1 text-sm text-[var(--sl-text-muted)]">Use a JPEG or PNG up to 2 MB.</p>
                        {previewUrl && <img src={previewUrl} alt="Selected QR image preview" className="mt-3 max-h-48 max-w-full rounded-lg object-contain" />}
                        {qrForm}
                    </section>
                </div>
            </> : providerPaymentView ? <>
                <ProviderHeading title="Payments" navigation="payments" />
                <div className="grid gap-3 lg:grid-cols-2">
                    <MobileShortcut Icon={FiCreditCard} tone="teal" title="GCash QR" href="/settings?section=gcash-qr&mode=provider" />
                    <MobileShortcut Icon={FiClock} tone="teal" title="Payment History" href="/settings/payment-history?mode=provider" />
                </div>
            </> : <>
                <ProviderHeading title="Account" navigation="account" description={personal ? 'Personal information and Google sign-in.' : 'Business details, services and coverage.'} />
                {personal ? <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_clamp(16rem,32%,29rem)]">
                    <section className="sl-surface-card sl-semantic-card min-w-0 rounded-xl p-5" data-tone="slate">
                        <h2 className="text-lg font-bold">Personal Information</h2>
                        <p className="mt-1 break-words text-sm text-[var(--sl-text-muted)]">{user.email}</p>
                        <ProfileEditor key="provider-personal" role="client" user={user} location={accountLocation} desktopSections />
                    </section>
                    <section className="sl-surface-card rounded-xl p-5">
                        <h2 className="font-bold">Google sign-in</h2>
                        {flash?.message && <p role="status" className="mt-2 text-sm">{flash.message}</p>}
                        {pageErrors?.email && <p role="alert" className="mt-2 text-sm text-red-700">{pageErrors.email}</p>}
                        {hasGoogleLogin ? <p className="mt-2 text-sm">Google sign-in linked.</p>
                            : <button type="button" onClick={() => router.post('/auth/google/link')} className="mt-3 rounded-lg border border-[var(--sl-control-border)] px-3 py-2 text-sm font-semibold">Link Google sign-in</button>}
                        {user.is_admin && <Link className="mt-4 block text-sm font-semibold underline" href="/admin/qualifications">Open qualification review queue</Link>}
                    </section>
                </div> : <section className="sl-surface-card sl-semantic-card rounded-xl p-5" data-tone="slate">
                    <h2 className="mb-4 text-lg font-bold">Service Profile</h2>
                    <ProfileEditor key="provider-service" role="provider" user={user} location={providerProfile?.location}
                        profile={providerProfile} availableSkills={availableSkills} serviceQualifications={serviceQualifications} desktopSections />
                </section>}
            </>}
        </main>;
    }
    return (
        <AuthenticatedLayout
            user={user}
            header={<h2 className="font-semibold text-xl text-gray-800 leading-tight">{title}</h2>}
            hideMobileNavigation={compactMobileView}
        >
            <Head title={title} />
            {compactMobileView && <div className="bg-white px-4 sm:hidden">
                <MobilePageHeader href={providerQrView ? '/settings?section=payment' : mobileBackHref}
                    title={providerPaymentView || providerQrView ? title : providerProfileView ? 'Edit Service Profile' : 'Profile'} />
            </div>}

            <div className={compactMobileView ? 'py-4 sm:py-12' : 'py-12'}>
                <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">

                    {providerPaymentView && <div className="mx-auto grid max-w-4xl gap-3 lg:grid-cols-2">
                        <Link href="/settings" className="hidden w-fit text-sm font-semibold text-[#174c91] hover:underline sm:inline lg:col-span-2">← Account Settings</Link>
                        <MobileShortcut Icon={FiCreditCard} tone="teal" title="GCash QR"
                            detail="Upload, replace, or remove your GCash QR image" href="/settings?section=gcash-qr" />
                        <MobileShortcut Icon={FiClock} tone="blue" title="Payment History"
                            detail="View payment records for services you provided" href="/settings/payment-history?mode=provider" />
                    </div>}

                    {!providerPaymentView && !providerQrView && <>
                    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
                    <div className="min-w-0 space-y-6">
                        <div className={`${providerProfileView ? 'hidden sm:block ' : ''}sl-surface-card p-5 sm:p-8 rounded-2xl`}>
                            <h3 className="mb-4 hidden text-lg font-bold text-gray-900 sm:block">Profile Information</h3>
                            <div className={`${clientProfileView ? 'hidden sm:grid ' : 'grid '}grid-cols-1 md:grid-cols-2 gap-6`}>
                                <div>
                                    <label className="block text-sm font-medium text-gray-500">Full Name</label>
                                    <p className="mt-1 text-lg font-semibold text-gray-900 break-words">{user.name}</p>
                                </div>
                                <div>
                                    <label className="block text-sm font-medium text-gray-500">Email Address</label>
                                    <p className="mt-1 text-lg font-semibold text-gray-900">{user.email}</p>
                                </div>
                            </div>
                            {clientProfileView && <ProfileEditor role="client" user={user} location={accountLocation} />}
                            {flash?.message && <p role="status" className="mt-3 text-sm text-green-800">{flash.message}</p>}
                            {pageErrors?.email && <p role="alert" className="mt-3 text-sm text-red-700">{pageErrors.email}</p>}
                            {hasGoogleLogin ? (
                                <p className="mt-3 text-sm text-gray-600">Google sign-in linked.</p>
                            ) : (
                                <button type="button" onClick={() => router.post('/auth/google/link')} className="mt-3 rounded-xl border border-gray-200 px-4 py-2 text-sm font-semibold text-[#172335]">
                                    Link Google sign-in
                                </button>
                            )}
                        </div>

                        {providerProfileView && <div className="sl-surface-card rounded-2xl p-5 sm:p-8"><h2 className="mb-5 hidden text-lg font-semibold text-[#172335] sm:block">Edit Service Profile</h2><ProfileEditor role="provider" user={user} location={providerProfile?.location} profile={providerProfile} availableSkills={availableSkills} serviceQualifications={serviceQualifications} /></div>}
                    </div>
                    <div className="min-w-0 space-y-6">

                        {clientProfileView && <MobileShortcut Icon={FiClock} tone="blue" title="Payment History"
                            detail="View payment records for your bookings" href="/settings/payment-history?mode=client" />}
                        {user.is_repairer && !clientProfileView && !providerProfileView && <MobileShortcut Icon={FiCreditCard} tone="teal"
                            title="Payment Settings" detail="Manage your GCash QR and view provider payments" href="/settings?section=payment" />}

                        <div className={`${compactMobileView ? 'hidden sm:block ' : ''}sl-surface-card rounded-2xl p-5 sm:p-8`}>
                            {user.is_repairer ? <><h3 className="text-lg font-semibold text-gray-900">Provider account</h3><p className="mt-2 text-sm text-gray-500">Your provider profile is active.</p></> : <><h3 className="text-lg font-semibold text-gray-900">Offer Services</h3><p className="mt-2 text-sm text-gray-500">Set up a provider profile and choose the services you offer. This does not verify TESDA qualifications.</p><Link href="/become-repairer" className="mt-4 inline-flex rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white">Offer Services</Link></>}
                        </div>

                        {user.is_repairer && <div className={`${compactMobileView ? 'hidden sm:block ' : ''}sl-surface-card rounded-2xl p-5 sm:p-8`}>
                            <h3 className="flex items-center gap-2 text-lg font-semibold"><AccentIcon Icon={FiFileText} tone="green" />TESDA Qualifications</h3>
                            <p className="mt-2 text-sm text-gray-500">Keep your certificate submissions and screening results in your provider account.</p>
                            <Link href="/provider/tesda-qualifications" className="mt-4 inline-block rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white">Manage qualifications</Link>
                    </div>}

                    {user.is_admin && <div className={`${compactMobileView ? 'hidden sm:block ' : ''}sl-surface-card rounded-2xl p-5 sm:p-8`}><h3 className="text-lg font-semibold">Qualification review</h3><p className="mt-2 text-sm text-gray-500">Review submitted images and record a manual SkillLink registry outcome.</p><Link href="/admin/qualifications" className="mt-4 inline-block rounded-xl bg-[#0965e8] px-4 py-3 text-sm font-semibold text-white">Open review queue</Link></div>}
                    </div>
                    </div>

                    <div className={`${compactMobileView ? 'hidden sm:flex' : 'flex'} justify-end`}>
                        <Link href="/logout" method="post" as="button" className="sl-destructive font-semibold text-sm">Log Out</Link>
                    </div>
                    </>}

                    {providerQrView && <div className="mx-auto grid max-w-2xl gap-3">
                        <Link href="/settings?section=payment" className="hidden w-fit text-sm font-semibold text-[#174c91] hover:underline sm:inline">← Payment Settings</Link>
                        <section className="sl-surface-card rounded-2xl p-5 sm:p-8" aria-label="GCash QR settings">
                            <h3 className="flex items-center gap-2 text-lg font-semibold"><AccentIcon Icon={FiCreditCard} tone="teal" />GCash payment QR</h3>
                            <p className="mt-2 text-sm text-gray-500">Clients can view this QR only after accepting completed work and choosing external GCash payment. SkillLink does not verify transfers.</p>
                            {hasGcashQr && <div className="mt-4"><img src="/provider/gcash-qr/image" alt="Your saved GCash QR" className="max-h-56 max-w-full rounded-xl border border-gray-200" /><button type="button" disabled={removingQr} onClick={removeQr} className="sl-destructive mt-3 block text-sm font-semibold">{removingQr ? 'Removing…' : 'Remove QR'}</button></div>}
                            {qrForm}
                        </section>
                    </div>}

                </div>
            </div>
        </AuthenticatedLayout>
    );
}
