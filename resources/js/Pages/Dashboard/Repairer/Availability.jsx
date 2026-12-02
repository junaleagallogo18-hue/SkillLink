import '../../../skilllink.css';
import React from 'react';
import { useForm, Head } from '@inertiajs/react';
import AuthenticatedLayout from '@/Layouts/AuthenticatedLayout'; // Assuming you use the default layout
import PrimaryButton from '@/Components/PrimaryButton';
import { ProviderHeading, useDesktopViewport } from '../../../Layouts/DesktopWorkspace';

const DAYS_OF_WEEK = [
    'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'
];

export default function Availability({ auth, schedule }) {
    const desktop = useDesktopViewport();
    // Initialize the form with the schedule passed from the Controller
    const { data, setData, put, processing, errors, recentlySuccessful } = useForm({
        schedule: schedule || []
    });

    const handleSubmit = (e) => {
        e.preventDefault();
        // Replace route('availability.update') with the actual URL string
        put('/repairer/availability', {
            preserveScroll: true,
        });
    };

    // Helper to update a specific day's field (e.g., changing Monday's start_time)
    const updateDay = (index, field, value) => {
        const newSchedule = [...data.schedule];
        newSchedule[index][field] = value;
        setData('schedule', newSchedule);
    };

    const editor = (
                <div className={desktop ? 'min-w-0' : 'max-w-4xl mx-auto sm:px-6 lg:px-8'}>
                    <div className="sl-surface-card overflow-hidden rounded-xl p-6">

                        <header className="mb-6">
                            <h3 className="text-lg font-medium text-gray-900">Weekly Schedule</h3>
                            <p className="mt-1 text-sm text-gray-600">
                                Set your standard working hours. Uncheck days you are off.
                            </p>
                        </header>

                        <form onSubmit={handleSubmit}>
                            <div className="space-y-4">
                                {data.schedule.map((day, index) => (
                                    <div
                                        key={day.day_of_week}
                                        className={`flex flex-col sm:flex-row items-start sm:items-center gap-3 justify-between p-3 rounded-lg border ${day.is_active ? 'bg-[var(--sl-services)] border-[var(--sl-border)]' : 'bg-[var(--sl-page)] border-[var(--sl-border)]'}`}
                                    >
                                        {/* Left: Checkbox & Day Name */}
                                        <div className="flex items-center space-x-3 sm:w-1/3">
                                            <input
                                                type="checkbox"
                                                checked={day.is_active}
                                                onChange={(e) => updateDay(index, 'is_active', e.target.checked)}
                                                className="w-5 h-5 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                                            />
                                            <span className={`font-medium ${day.is_active ? 'text-gray-900' : 'text-gray-400'}`}>
                                                {DAYS_OF_WEEK[day.day_of_week]}
                                            </span>
                                        </div>

                                        {/* Right: Time Inputs (Only show if Active) */}
                                        <div className="flex items-center space-x-2">
                                            <input
                                                type="time"
                                                value={day.start_time}
                                                disabled={!day.is_active}
                                                onChange={(e) => updateDay(index, 'start_time', e.target.value)}
                                                className="w-[112px] text-sm border-gray-300 focus:border-blue-500 focus:ring-blue-500 rounded-md shadow-sm disabled:bg-gray-100 disabled:text-gray-400"
                                            />
                                            <span className="text-gray-500">-</span>
                                            <input
                                                type="time"
                                                value={day.end_time}
                                                disabled={!day.is_active}
                                                onChange={(e) => updateDay(index, 'end_time', e.target.value)}
                                                className="w-[112px] text-sm border-gray-300 focus:border-blue-500 focus:ring-blue-500 rounded-md shadow-sm disabled:bg-gray-100 disabled:text-gray-400"
                                            />
                                        </div>
                                    </div>
                                ))}
                            </div>

                            {/* Success Message */}
                            {recentlySuccessful && (
                                <div className="mt-4 text-sm text-green-600">
                                    Schedule saved successfully!
                                </div>
                            )}

                            {/* Submit Button */}
                            <div className="mt-6 flex justify-end">
                                <PrimaryButton type="submit" disabled={processing}>
                                    {processing ? 'Saving...' : 'Save Schedule'}
                                </PrimaryButton>
                            </div>
                        </form>

                    </div>
                </div>
    );
    if (desktop && auth.user.is_repairer) return <main className="sl-provider-content">
        <Head title="Schedule" />
        <ProviderHeading title="Schedule" description="Manage your standard weekly availability." />
        {editor}
    </main>;
    return (
        <AuthenticatedLayout user={auth.user} header={<h2 className="font-semibold text-xl text-gray-800 leading-tight">Manage Availability</h2>}>
            <Head title="My Schedule" />
            <div className="py-12">{editor}</div>
        </AuthenticatedLayout>
    );
}
