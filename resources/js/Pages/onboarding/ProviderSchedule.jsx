import React from 'react';
import { Head, Link } from '@inertiajs/react';
import CalendarConnectionCard from '@/Components/CalendarConnectionCard';
import SkillLinkLogo from '@/Components/SkillLinkLogo';
import WeeklyAvailabilityEditor from '@/Components/WeeklyAvailabilityEditor';

export default function ProviderSchedule({ step, schedule, calendarStatus }) {
    const planningHours = step === 'availability';
    const title = planningHours ? 'Set your working hours' : 'Connect your calendar';

    return <main className="skilllink-screen sl-auth-surface min-h-screen px-4 py-6 sm:py-10">
        <Head title={title} />
        <div className="mx-auto max-w-xl space-y-4">
            <SkillLinkLogo className="w-36" />
            <h1 className="text-2xl font-bold">{title}</h1>
            {planningHours
                ? <WeeklyAvailabilityEditor schedule={schedule} setup />
                : <CalendarConnectionCard status={calendarStatus} setup />}
            <Link href={planningHours ? '/onboarding/calendar' : '/onboarding/qualifications'} className="inline-flex min-h-11 items-center rounded-xl border border-[var(--sl-control-border)] bg-white px-4 py-2 text-sm font-semibold">
                {!planningHours && calendarStatus === 'connected' ? 'Continue to TESDA Qualifications' : 'Set Up Later'}
            </Link>
        </div>
    </main>;
}
