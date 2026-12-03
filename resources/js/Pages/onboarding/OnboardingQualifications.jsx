import React from 'react';
import { Head, Link } from '@inertiajs/react';
import SkillLinkLogo from '@/Components/SkillLinkLogo';

export default function OnboardingQualifications() {
    return <main className="skilllink-screen sl-auth-surface grid min-h-screen place-items-center p-4">
        <Head title="TESDA Qualifications" />
        <section className="sl-surface-card w-full max-w-lg space-y-4 rounded-2xl p-6 sm:p-8">
            <SkillLinkLogo className="w-36" />
            <h1 className="text-2xl font-bold">TESDA Qualifications</h1>
            <p>Your service profile is active. You can submit a TESDA certificate for review now or return from your provider workspace later.</p>
            <p className="text-sm text-slate-600">You can use SkillLink while your qualifications are awaiting review.</p>
            <div className="grid gap-3 sm:grid-cols-2">
                <Link href="/provider/tesda-qualifications?setup=1" className="sl-qualification-primary">Submit TESDA Certificate</Link>
                <Link href="/app" className="rounded-xl border border-slate-300 px-4 py-2.5 text-center text-sm font-semibold">Set Up Later</Link>
            </div>
        </section>
    </main>;
}
