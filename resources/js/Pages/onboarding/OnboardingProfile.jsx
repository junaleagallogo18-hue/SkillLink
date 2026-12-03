import '../../skilllink.css';
import React, { useState } from 'react';
import { Head, useForm } from '@inertiajs/react';
import { FiArrowLeft } from 'react-icons/fi';
import RepairerFormFields, { ServiceCoverageFields } from '@/Components/RepairerFormFields';
import LocationPicker from '@/Components/LocationPicker';
import SkillLinkLogo from '@/Components/SkillLinkLogo';

export default function OnboardingProfile({ auth, availableSkills, pilotAreas }) {
    const [step, setStep] = useState(1);
    const cancellation = useForm({});

    const { data, setData, post, processing, errors } = useForm({
        // Basics
        name: auth.user.name || '',
        gender: '',
        location: '',
        latitude: null,
        longitude: null,
        date_of_birth: '',

        // Logic
        is_repairer: false,

        // Repairer Specifics
        business_name: '',
        skills: [],
        service_areas: [],
        bio: '',
    });

    // Keep the confirmed pin when moving between steps.
    const handleLocationChange = (locData) => {
        setData(prev => ({
            ...prev,
            latitude: locData.lat,
            longitude: locData.lng,
            location: locData.address // Auto-fill text address from the pin
        }));
    };

    const selectRole = (role) => {
        setData('is_repairer', role === 'repairer');
        setStep(2);
    };

    const [stepError, setStepError] = useState('');
    const locationFields = (
        <div>
            <p className="mb-1 text-sm font-medium text-gray-700">Saved location</p>
            <LocationPicker initialLat={data.latitude} initialLng={data.longitude} onLocationChange={handleLocationChange} />
            <input aria-label="Saved location address" type="text" value={data.location} readOnly
                className="mt-2 block w-full rounded-lg border-gray-300 bg-gray-100 text-xs text-gray-600"
                placeholder="Location address will appear here…" />
            {[errors.location, errors.latitude, errors.longitude].filter(Boolean).map(error => <p key={error} role="alert" className="mt-1 text-xs text-red-700">{error}</p>)}
        </div>
    );

    function finishProfile() {
        if (data.latitude == null || data.longitude == null || !data.location.trim()) {
            setStepError('Set the location pin and wait for its address before continuing.');
            return;
        }
        if (data.is_repairer && !data.service_areas.length) {
            setStepError('Select at least one service area.');
            return;
        }
        post('/onboarding/complete', {
            onError: validation => {
                if (validation.name || validation.gender || validation.date_of_birth) setStep(2);
                else if (validation.business_name || validation.bio || Object.keys(validation).some(key => key.startsWith('skills'))) setStep(3);
            },
        });
    }

    function submitPersonal(event) {
        event.preventDefault();
        setStepError('');
        if (data.is_repairer) setStep(3);
        else finishProfile();
    }

    function submitBusiness(event) {
        event.preventDefault();
        if (!data.business_name.trim() || !data.skills.length) {
            setStepError('Enter your business name and select at least one service.');
            return;
        }
        setStepError('');
        setStep(4);
    }

    const goBack = () => {
        setStepError('');
        setStep(step - 1);
    };

    return (
        <div className="skilllink-screen sl-auth-surface min-h-screen flex flex-col items-center justify-center py-12 px-4 font-sans">
            <Head title="Welcome to SkillLink" />
            <SkillLinkLogo className="mb-6 w-36" />
            <button
                type="button"
                onClick={() => cancellation.post('/onboarding/cancel')}
                disabled={processing || cancellation.processing}
                className="mb-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[#d0d9e5] bg-white px-4 text-sm font-semibold text-[#1553ab] hover:bg-[#e8f1ff] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0965e8] disabled:opacity-50"
            >
                <FiArrowLeft aria-hidden="true" />
                {cancellation.processing ? 'Signing out…' : 'Back to Sign In'}
            </button>

            {/* PROGRESS INDICATOR */}
            <div className="mb-8 flex flex-wrap items-center justify-center gap-2 text-sm font-medium text-gray-500">
                <span className={step >= 1 ? "text-[#0965e8]" : ""}>Role</span>
                <span>&rarr;</span>
                <span className={step >= 2 ? "text-[#0965e8]" : ""}>Personal</span>
                {data.is_repairer && (
                    <>
                        <span>&rarr;</span>
                        <span className={step >= 3 ? "text-[#0965e8]" : ""}>Business</span>
                        <span>&rarr;</span>
                        <span className={step === 4 ? "text-[#0965e8]" : ""}>Location</span>
                    </>
                )}
            </div>

            <div className="max-w-3xl w-full">

                {/* STEP 1: ROLE SELECTION */}
                {step === 1 && (
                    <div className="space-y-8 text-center animate-fade-in-up">
                        <div>
                            <h1 className="text-3xl font-extrabold text-gray-900">How do you want to use SkillLink?</h1>
                            <p className="mt-2 text-gray-500">Choose your primary goal to get started.</p>
                        </div>

                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mt-8">
                            <button onClick={() => selectRole('customer')} data-tone="blue" className="group relative flex flex-col items-center p-5 sm:p-8 sl-surface-card sl-action-tile rounded-2xl hover:border-blue-500 hover:shadow-sm transition-all duration-300">
                                <div className="h-20 w-20 bg-[var(--sl-icon-bg)] rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                                    <svg className="w-10 h-10 text-[#0965e8]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 11V7a4 4 0 00-8 0v4M5 9h14l1 12H4L5 9z"></path></svg>
                                </div>
                                <h3 className="text-xl font-bold text-gray-900 group-hover:text-[#0965e8]">Find a Service</h3>
                            </button>

                            <button onClick={() => selectRole('repairer')} data-tone="teal" className="group relative flex flex-col items-center p-5 sm:p-8 sl-surface-card sl-action-tile rounded-2xl hover:border-blue-500 hover:shadow-sm transition-all duration-300">
                                <div className="h-20 w-20 bg-[var(--sl-icon-bg)] rounded-full flex items-center justify-center mb-6 group-hover:scale-110 transition-transform">
                                    <svg className="w-10 h-10 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"></path></svg>
                                </div>
                                <h3 className="text-xl font-bold text-gray-900 group-hover:text-blue-600">Offer Services</h3>
                            </button>
                        </div>
                    </div>
                )}

                {/* STEP 2: BASIC INFO */}
                {step === 2 && (
                    <div className="sl-surface-card p-5 sm:p-8 rounded-xl animate-fade-in-right max-w-lg mx-auto">
                        <div className="mb-6">
                            <button onClick={goBack} className="text-sm text-gray-400 hover:text-gray-600 mb-4 flex items-center">
                                &larr; Back to Role Selection
                            </button>
                            <h2 className="text-2xl font-bold text-gray-900">Tell us about yourself</h2>
                        </div>

                        <form onSubmit={submitPersonal} className="space-y-5">
                            <div>
                                <label className="block text-sm font-medium text-gray-700">Full Name</label>
                                <input
                                    type="text"
                                    value={data.name}
                                    onChange={(e) => setData('name', e.target.value)}
                                    className="mt-1 block w-full rounded-lg border-gray-300 shadow-sm focus:ring-blue-500 focus:border-blue-500"
                                    required
                                />
                                {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-gray-700">Date of Birth</label>
                                <input
                                    type="date"
                                    value={data.date_of_birth}
                                    onChange={(e) => setData('date_of_birth', e.target.value)}
                                    className="mt-1 block w-full rounded-lg border-gray-300 shadow-sm focus:ring-blue-500 focus:border-blue-500"
                                    required
                                />
                                {errors.date_of_birth && <p className="text-red-500 text-xs mt-1">{errors.date_of_birth}</p>}
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                                <div>
                                    <label className="block text-sm font-medium text-gray-700">Gender</label>
                                    <select
                                        value={data.gender}
                                        onChange={(e) => setData('gender', e.target.value)}
                                        className="mt-1 block w-full rounded-lg border-gray-300 shadow-sm focus:ring-blue-500 focus:border-blue-500"
                                        required
                                    >
                                        <option value="" disabled>Select...</option>
                                        <option value="Male">Male</option>
                                        <option value="Female">Female</option>
                                        <option value="Other">Other</option>
                                    </select>
                                    {errors.gender && <p className="text-red-500 text-xs mt-1">{errors.gender}</p>}
                                </div>


                            </div>

                            {!data.is_repairer && locationFields}
                            {stepError && <p role="alert" className="text-sm text-red-800">{stepError}</p>}

                            <div className="pt-4">
                                <button
                                    type="submit"
                                    disabled={processing || cancellation.processing}
                                    className={`w-full py-3 px-4 text-white font-bold rounded-lg shadow-sm transition-transform transform active:scale-95 disabled:opacity-50 ${data.is_repairer ? 'bg-[#0965e8] hover:bg-[#0753be]' : 'bg-[#0965e8] hover:bg-blue-700'}`}
                                >
                                    {data.is_repairer ? 'Next' : 'Finish Setup'}
                                </button>
                            </div>
                        </form>
                    </div>
                )}

                {/* STEP 3: BUSINESS INFO */}
                {step === 3 && data.is_repairer && (
                    <div className="sl-surface-card p-5 sm:p-8 rounded-xl animate-fade-in-right max-w-lg mx-auto">
                        <div className="mb-6">
                            <button onClick={goBack} className="text-sm text-gray-400 hover:text-gray-600 mb-4 flex items-center">
                                &larr; Back to Personal Details
                            </button>
                            <h2 className="text-2xl font-bold text-gray-900">Business Profile</h2>
                        </div>

                        <form onSubmit={submitBusiness} className="space-y-5">
                            <RepairerFormFields
                                data={data}
                                setData={setData}
                                errors={errors}
                                availableSkills={availableSkills}
                                includeCoverage={false}
                            />

                            {stepError && <p role="alert" className="text-sm text-red-800">{stepError}</p>}
                            <div className="pt-4">
                                <button type="submit" disabled={processing || cancellation.processing} className="w-full py-3 bg-[#0965e8] text-white font-bold rounded-lg disabled:opacity-50">
                                    Continue to Location
                                </button>
                            </div>
                        </form>
                    </div>
                )}
                {step === 4 && data.is_repairer && (
                    <div className="sl-surface-card mx-auto max-w-lg rounded-xl p-5 sm:p-8">
                        <button type="button" onClick={goBack} className="mb-4 text-sm font-semibold text-[#0753be]">← Back to Business Profile</button>
                        <h2 className="mb-5 text-2xl font-bold">Service location and coverage</h2>
                        <form onSubmit={event => { event.preventDefault(); setStepError(''); finishProfile(); }} className="space-y-5">
                            {locationFields}
                            <ServiceCoverageFields {...{ data, setData, errors, pilotAreas }} />
                            {stepError && <p role="alert" className="text-sm text-red-800">{stepError}</p>}
                            <button type="submit" disabled={processing || cancellation.processing} className="w-full rounded-lg bg-[#0965e8] px-4 py-3 font-bold text-white disabled:opacity-50">
                                {processing ? 'Saving…' : 'Save and Continue'}
                            </button>
                        </form>
                    </div>
                )}
            </div>
        </div>
    );
}
