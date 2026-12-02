import React from 'react';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { FcGoogle } from 'react-icons/fc';
import SkillLinkLogo from '../../Components/SkillLinkLogo';
import '../AdminQualifications.css';

export default function AdminLogin({ signedIn }) {
    const form = useForm({});
    const passwordForm = useForm({ email: '', password: '' });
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
            </> : <><form onSubmit={event => {
                event.preventDefault();
                form.post('/admin/login');
            }}>
                <button className="sl-admin-primary" disabled={form.processing}>
                    <FcGoogle aria-hidden="true" />{form.processing ? 'Opening Google…' : 'Continue with Google'}
                </button>
            </form>
            <details open={passwordForm.hasErrors || undefined}>
                <summary className="cursor-pointer text-sm font-semibold">Use an existing SkillLink password</summary>
                <form className="mt-3 grid gap-3" onSubmit={event => {
                    event.preventDefault();
                    passwordForm.post('/admin/login/password', {
                        preserveState: true,
                        onFinish: () => passwordForm.reset('password'),
                    });
                }}>
                    <p className="sl-admin-muted">For an existing administrator who still needs to link Google.</p>
                    <label>Email<input type="email" name="email" autoComplete="username" required value={passwordForm.data.email}
                        onChange={event => passwordForm.setData('email', event.target.value)} /></label>
                    <label>SkillLink password<input type="password" name="password" autoComplete="current-password" required
                        value={passwordForm.data.password} onChange={event => passwordForm.setData('password', event.target.value)} /></label>
                    {(passwordForm.errors.email || passwordForm.errors.password) && <p role="alert" className="sl-admin-error">
                        {passwordForm.errors.email || passwordForm.errors.password}
                    </p>}
                    <button className="sl-admin-primary" disabled={passwordForm.processing}>
                        {passwordForm.processing ? 'Signing in…' : 'Sign in and link Google'}
                    </button>
                </form>
            </details></>}
            <Link href={signedIn ? '/app' : '/login'}>Back to SkillLink</Link>
        </section>
    </main>;
}
