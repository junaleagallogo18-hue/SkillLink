import React from 'react';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { FcGoogle } from 'react-icons/fc';
import SkillLinkLogo from '../../Components/SkillLinkLogo';
import '../AdminQualifications.css';

export default function AdminLogin({ signedIn }) {
    const form = useForm({});
    const { errors } = usePage().props;
    return <main className="sl-admin-workspace sl-admin-login">
        <Head title="Administrator sign-in" />
        <section className="sl-admin-card" aria-labelledby="admin-sign-in-heading">
            <SkillLinkLogo variant="light" className="w-36" />
            <h1 id="admin-sign-in-heading">Administrator Workspace</h1>
            <p className="sl-admin-muted">Sign in with your designated SkillLink reviewer account.</p>
            {errors?.email && <p role="alert" className="sl-admin-notice" data-tone="red">{errors.email}</p>}
            {signedIn ? <>
                <p role="alert" className="sl-admin-notice" data-tone="amber">The current account does not have administrator access.</p>
                <Link href="/admin/logout" method="post" as="button" className="sl-admin-button">Sign out to switch accounts</Link>
            </> : <form onSubmit={event => {
                event.preventDefault();
                form.post('/admin/login');
            }}>
                <button className="sl-admin-primary" disabled={form.processing}>
                    <FcGoogle aria-hidden="true" />{form.processing ? 'Opening Google…' : 'Continue with Google'}
                </button>
            </form>}
            <Link href={signedIn ? '/app' : '/login'}>Back to SkillLink</Link>
        </section>
    </main>;
}
