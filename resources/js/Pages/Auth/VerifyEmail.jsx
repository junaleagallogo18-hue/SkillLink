import React from 'react';
import { Head, Link } from '@inertiajs/react';
import { FiMail } from 'react-icons/fi';
import { AccentIcon } from '../../Components/MobileUi';
import SkillLinkLogo from '../../Components/SkillLinkLogo';

export default function VerifyEmail() {
    return <main className="sl-auth-surface grid min-h-dvh place-items-center px-4 py-10">
        <Head title="Verify your email" />
        <section className="sl-surface-card w-full max-w-md rounded-2xl p-6 sm:p-8" aria-labelledby="email-verification-title">
            <SkillLinkLogo className="mb-6 w-36" />
            <AccentIcon Icon={FiMail} />
            <h1 id="email-verification-title" className="mt-4 text-xl font-bold">Verify your email</h1>
            <p className="mt-2 text-sm leading-relaxed text-[var(--sl-text-muted)]">Open the verification email from SkillLink and follow the link to confirm your address. If you can’t find it, check your spam folder.</p>
            <Link href="/logout" method="post" as="button" className="sl-destructive mt-5 min-h-11 text-sm font-semibold">Sign out</Link>
        </section>
    </main>;
}
