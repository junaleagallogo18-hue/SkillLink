import React, { useEffect, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import '../skilllink.css';
import { FiClipboard, FiFileText, FiUploadCloud } from 'react-icons/fi';
import { AccentIcon, MobilePageHeader } from '../Components/MobileUi';
import { ProviderHeading, useDesktopViewport } from '../Layouts/DesktopWorkspace';

const fields = [
    ['document_type', 'Document type'], ['holder_name', 'Holder name'],
    ['certificate_number', 'Certificate number'], ['qualification_title', 'Qualification'],
    ['nc_level', 'NC level'], ['issue_date', 'Issue date'],
    ['expiry_date', 'Expiry date'], ['issuing_office', 'Issuing office'],
];

const labels = {
    uploaded: 'Uploaded', processing: 'Processing', screening_complete: 'Screening complete',
    needs_clarification: 'Needs clarification', processing_failed: 'Processing failed',
};
const reviewLabels = {
    pending: 'Awaiting manual SkillLink review',
    registry_match: 'Registry match recorded by SkillLink',
    unconfirmed: 'Unable to confirm in registry',
    follow_up: 'Expiry or follow-up needed',
};
const registryResults = {
    match_found: 'Matching registry entry observed', no_match: 'No matching entry found',
    unavailable: 'Registry unavailable', expired: 'Entry indicates expiry',
    needs_follow_up: 'Lookup needs follow-up',
};

export default function TesdaQualifications({ qualifications = [] }) {
    const { data, setData, post, processing, errors, reset } = useForm({ certificate: null, consent: false });
    const [preview, setPreview] = useState(null);
    const [localError, setLocalError] = useState('');
    const actionError = usePage().props.errors?.qualification;

    useEffect(() => {
        if (!data.certificate) { setPreview(null); return; }
        const url = URL.createObjectURL(data.certificate);
        setPreview(url);
        return () => URL.revokeObjectURL(url);
    }, [data.certificate]);

    const choose = (event) => {
        const file = event.target.files?.[0] || null;
        setLocalError('');
        if (file && (!['image/jpeg', 'image/png'].includes(file.type) || file.size > 5 * 1024 * 1024)) {
            setData('certificate', null);
            setLocalError('Choose a JPEG or PNG image up to 5 MB.');
            return;
        }
        setData('certificate', file);
        setData('consent', false);
    };

    const submit = (event) => {
        event.preventDefault();
        post('/provider/tesda-qualifications', {
            forceFormData: true,
            onSuccess: () => { reset(); setPreview(null); },
        });
    };

    const desktop = useDesktopViewport();
    const [qualificationId, setQualificationId] = useState(null);
    const selected = qualifications.find(item => item.id === qualificationId) || qualifications[0];
    const displayed = desktop ? (selected ? [selected] : []) : qualifications;
    const submission = <section className="sl-qualification-section" aria-labelledby="submission-title">
        <div className="sl-tool-heading" data-tone="green"><AccentIcon Icon={FiUploadCloud} tone="green" /><h2 id="submission-title">Certificate Submission</h2></div>
        <form onSubmit={submit} className="sl-qualification-card">
            <label className="block text-sm font-semibold" htmlFor="certificate">Certificate image</label>
            <p className="text-sm text-[#50627a]">JPEG or PNG, up to 5 MB. To resubmit a clearer image, choose a new file here.</p>
            <input id="certificate" type="file" accept="image/jpeg,image/png" onChange={choose} className="sl-qualification-upload" />
            {preview && <img src={preview} alt="Certificate preview" className="max-h-72 max-w-full rounded-xl border border-[#dfe7f0] object-contain" />}
            {(localError || errors.certificate) && <p role="alert" className="text-sm text-red-700">{localError || errors.certificate}</p>}
            <label className="flex items-start gap-3 rounded-xl bg-[var(--sl-page)] p-3 text-sm leading-relaxed">
                <input type="checkbox" checked={data.consent} onChange={event => setData('consent', event.target.checked)} className="mt-1 size-4 shrink-0" />
                <span>I consent to sending this certificate image to Google's Gemini service for preliminary screening, including any retry I request. Authorized SkillLink reviewers may inspect it for qualification review.</span>
            </label>
            {errors.consent && <p role="alert" className="text-sm text-red-700">{errors.consent}</p>}
            <button type="submit" disabled={!data.certificate || !data.consent || processing} className="sl-qualification-primary">
                {processing ? 'Screening…' : 'Submit for screening'}
            </button>
        </form>
    </section>;
    const screening = <section className="sl-qualification-section" aria-labelledby="screening-title">
        <div className="sl-tool-heading" data-tone="teal"><AccentIcon Icon={FiFileText} tone="teal" /><h2 id="screening-title">AI Screening Results</h2></div>
        <p className="text-sm text-[#50627a]">AI screening transcribes visible fields and flags issues for review. Reload this page if screening was interrupted. Recovery can take up to two minutes to become available.</p>
        {actionError && <p role="alert" className="sl-qualification-issues" data-tone="red">{actionError}</p>}
        {!displayed.length && <p className="sl-qualification-card text-sm text-[#50627a]">No screening results yet.</p>}
        {displayed.map(item => <article key={item.id} className="sl-qualification-card">
            <SubmissionHeading item={item} />
            <Status tone={screeningTone(item.processing_status)}>{labels[item.processing_status] || 'Status unavailable'}</Status>
            {item.image_removed_at ? <p className="text-sm text-[#50627a]">Private image removed. Screening and review records are retained.</p>
                : <a href={'/provider/tesda-qualifications/' + item.id + '/image'} target="_blank" rel="noreferrer" className="w-fit break-words text-sm font-semibold text-[#1553ab] underline">View private image</a>}
            {item.extracted_details && <dl className="sl-qualification-fields">
                {fields.map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{item.extracted_details[key] || 'Not readable'}</dd></div>)}
            </dl>}
            {item.issues?.length > 0 && <div className="sl-qualification-issues" data-tone="amber"><strong>Identified issues</strong>
                <ul>{item.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
            </div>}
            {item.failure_reason && <p role="alert" className="sl-qualification-issues" data-tone="red">{item.failure_reason}</p>}
            <div className="flex flex-wrap gap-2">
                {item.can_retry && <button type="button"
                    onClick={() => router.post('/provider/tesda-qualifications/' + item.id + '/retry')} className="sl-qualification-primary">Retry screening</button>}
                {item.can_delete && <button type="button" className="sl-qualification-remove" onClick={() => {
                    if (window.confirm('Delete this submission and its image?')) router.delete('/provider/tesda-qualifications/' + item.id);
                }}>Delete</button>}
                {item.can_remove_image && <button type="button" className="sl-qualification-remove" onClick={() => {
                    if (window.confirm('Remove this private image? The screening results and manual review record will stay.')) router.delete('/provider/tesda-qualifications/' + item.id + '/image');
                }}>Remove private image</button>}
            </div>
        </article>)}
    </section>;
    const review = <section className="sl-qualification-section" aria-labelledby="review-title">
        <div className="sl-tool-heading" data-tone="blue"><AccentIcon Icon={FiClipboard} tone="blue" /><h2 id="review-title">Administrator Review</h2></div>
        <p className="text-sm text-[#50627a]">An administrator records the outcome of the TESDA registry lookup separately from AI screening.</p>
        {!displayed.length && <p className="sl-qualification-card text-sm text-[#50627a]">No submissions to review yet.</p>}
        {displayed.map(item => <article key={item.id} className="sl-qualification-card">
            <SubmissionHeading item={item} />
            <Status tone={reviewTone(item.verification_status)}>{reviewLabels[item.verification_status] || 'Awaiting manual review'}</Status>
            {item.registry_result && <p className="text-sm"><strong>Recorded outcome</strong> · {registryResults[item.registry_result] || 'Result unavailable'}</p>}
            {item.reviewed_at && <p className="text-sm text-[#50627a]"><strong>Reviewed</strong> · <time dateTime={item.reviewed_at}>{new Date(item.reviewed_at).toLocaleString()}</time></p>}
            {item.registry_checked_on && <p className="text-sm text-[#50627a]"><strong>Registry checked</strong> · {String(item.registry_checked_on).slice(0, 10)}</p>}
            {item.review_note && <p className="sl-qualification-issues" data-tone="blue"><strong>Reviewer feedback</strong><br />{item.review_note}</p>}
            {item.verification_status !== 'pending' && <p className="text-sm text-[#50627a]">This outcome documents SkillLink’s registry review. Official certification is issued by TESDA.</p>}
        </article>)}
    </section>;

    if (desktop) return <main className="sl-provider-content">
        <Head title="TESDA Qualifications" />
        <ProviderHeading title="TESDA Qualifications" description="Manage certificate submissions and view the screening and registry review for each qualification." />
        <div className="grid items-start gap-5 lg:grid-cols-[clamp(17rem,30%,28rem)_minmax(0,1fr)]">
            <div>
                <section className="sl-surface-card mb-5 rounded-xl p-3" aria-label="Qualification list">
                    <h2 className="px-2 py-2 font-bold">Your qualifications</h2>
                    {!qualifications.length && <p className="px-2 py-3 text-sm text-[var(--sl-text-muted)]">No certificates submitted.</p>}
                    {qualifications.map(item => <button key={item.id} type="button" onClick={() => setQualificationId(item.id)}
                        aria-pressed={item.id === selected?.id}
                        className="mb-1 grid w-full gap-1 rounded-lg border border-transparent px-3 py-2.5 text-left hover:bg-[var(--sl-page)] aria-pressed:border-[#85c0b9] aria-pressed:bg-[var(--sl-scanner)]">
                        <strong className="break-words text-sm">{item.extracted_details?.qualification_title || 'Certificate #' + item.id}</strong>
                        <span className="text-xs text-[var(--sl-text-muted)]">#{item.id} · {labels[item.processing_status] || 'Status unavailable'}</span>
                    </button>)}
                </section>
                {submission}
            </div>
            <div className="min-w-0" aria-label="Selected qualification">
                {selected && <h2 className="mb-4 text-lg font-bold">Qualification #{selected.id}</h2>}
                {screening}
                {review}
            </div>
        </div>
    </main>;

    return <main className="skilllink-screen sl-auth-surface sl-qualifications min-h-screen px-4 py-4 sm:px-8 sm:py-10">
        <Head title="TESDA Qualifications" />
        <div className="mx-auto max-w-[1380px]">
            <div className="mb-4 sm:hidden"><MobilePageHeader title="TESDA Qualifications" href="/app?tab=settings" /></div>
            <Link href="/app" className="hidden text-sm font-semibold text-[#0965e8] sm:inline">Back to dashboard</Link>
            <h1 className="hidden text-3xl font-semibold sm:my-4 sm:block">TESDA Qualifications</h1>
            {submission}{screening}{review}
        </div>
    </main>;
}

function SubmissionHeading({ item }) {
    return <div><h3 className="font-semibold">Qualification #{item.id}</h3>
        <p className="text-sm text-[#50627a]">Submitted {new Date(item.created_at).toLocaleDateString()}</p>
    </div>;
}

function Status({ tone, children }) {
    return <p className="sl-qualification-status" data-tone={tone}>{children}</p>;
}

const screeningTone = status => ({
    screening_complete: 'green', needs_clarification: 'amber', processing_failed: 'red',
}[status] || 'blue');

const reviewTone = status => ({
    registry_match: 'green', unconfirmed: 'red', follow_up: 'amber',
}[status] || 'blue');
