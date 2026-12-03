import React, { useEffect, useId, useRef, useState } from 'react';
import { Head, Link, router, useForm, usePage } from '@inertiajs/react';
import '../skilllink.css';
import { FiClipboard, FiFileText, FiUploadCloud } from 'react-icons/fi';
import { AccentIcon, MobilePageHeader } from '../Components/MobileUi';
import { ProviderHeading, useDesktopViewport } from '../Layouts/DesktopWorkspace';
import { philippineDate } from '../tesdaDates';
import { certificateFields, prefillCertificate, applicableCertificateField } from '../tesdaCertificateFields';

const labels = {
    uploaded: 'Uploaded', processing: 'Processing', screening_complete: 'Screening complete',
    needs_clarification: 'Needs clarification', processing_failed: 'Processing failed',
    not_requested: 'Manual entry', unavailable: 'Historical Gemini transcription unavailable',
    withdrawn: 'Processing stopped',
};
const reviewLabels = {
    pending: 'Awaiting review',
    registry_match: 'Qualification match recorded',
    unconfirmed: 'Unable to confirm',
    follow_up: 'Clarification requested',
};
const registryResults = {
    match_found: 'Matching registry entry observed', no_match: 'No matching entry found',
    unavailable: 'Registry unavailable', expired: 'Entry indicates expiry',
    needs_follow_up: 'Lookup needs follow-up',
};

export default function TesdaQualifications({ qualifications = [], privacyNotice, selectedQualification, accountName, fromOnboarding }) {
    const upload = useForm({
        certificate: null, details: prefillCertificate(null), details_confirmed: false,
        review_consent: false, notice_version: privacyNotice.version,
    });
    const { data, post, processing, errors, reset } = upload;
    const { preview, scan, choose, localError } = useLocalCertificate(upload);
    const actionError = usePage().props.errors?.qualification;
    const formBusy = useRef(false);
    const reviewTarget = useRef(null);
    const fileInput = useRef(null);
    const hasLocalCertificate = useRef(false);
    const pendingRefresh = useRef(null);
    hasLocalCertificate.current = Boolean(data.certificate);

    function selectCertificate(event) {
        pendingRefresh.current?.cancel();
        choose(event);
    }

    useEffect(() => {
        let refreshedAt = 0;
        const refresh = () => {
            if (document.visibilityState !== 'visible' || formBusy.current || hasLocalCertificate.current || fileInput.current?.files?.length
                || Date.now() - refreshedAt < 1000) return;
            refreshedAt = Date.now();
            router.reload({
                only: ['qualifications'],
                onCancelToken: token => { pendingRefresh.current = token; },
                onFinish: () => { pendingRefresh.current = null; },
            });
        };
        window.addEventListener('focus', refresh);
        document.addEventListener('visibilitychange', refresh);
        window.addEventListener('pageshow', refresh);
        return () => {
            window.removeEventListener('focus', refresh);
            document.removeEventListener('visibilitychange', refresh);
            window.removeEventListener('pageshow', refresh);
            pendingRefresh.current?.cancel();
        };
    }, []);

    const submit = (event) => {
        event.preventDefault();
        if (scan.busy || !data.certificate || !data.review_consent || !data.details_confirmed) return;
        upload.transform(values => ({ ...values, ...(scan.details && { ocr_details: scan.details }) }));
        post('/provider/tesda-qualifications' + (fromOnboarding ? '?setup=1' : ''), {
            forceFormData: true,
            onStart: () => { formBusy.current = true; },
            onFinish: () => { formBusy.current = false; },
            onSuccess: () => {
                if (fileInput.current) fileInput.current.value = '';
                reset();
            },
        });
    };

    const desktop = useDesktopViewport();
    const [qualificationId, setQualificationId] = useState(selectedQualification);
    useEffect(() => {
        if (!selectedQualification) return;
        setQualificationId(selectedQualification);
        if (!desktop) requestAnimationFrame(() => reviewTarget.current?.scrollIntoView({ block: 'start' }));
    }, [selectedQualification, desktop]);
    const selected = qualifications.find(item => item.id === qualificationId) || qualifications[0];
    const displayed = desktop ? (selected ? [selected] : []) : qualifications;
    const availableDrafts = qualifications.filter(item => item.can_confirm);
    const finishSetup = fromOnboarding && <div className="sl-qualification-card mb-5">
        <p className="text-sm">Your service profile is active. You can go to your workspace while your qualifications are awaiting review.</p>
        <Link href="/app" className="sl-qualification-primary w-fit">Continue to Provider Workspace</Link>
    </div>;
    const submission = <section className="sl-qualification-section" aria-labelledby="submission-title">
        <div className="sl-tool-heading" data-tone="green"><AccentIcon Icon={FiUploadCloud} tone="green" /><h2 id="submission-title">Certificate Submission</h2></div>
        <div className="sl-qualification-card">
            <label className="block text-sm font-semibold" htmlFor="certificate">Certificate image</label>
            <p className="text-sm text-[#50627a]">Choose a JPEG or PNG up to 5 MB. Review the certificate details before sending it to an administrator.</p>
            <input id="certificate" ref={fileInput} type="file" accept="image/jpeg,image/png" onChange={selectCertificate} disabled={processing} className="sl-qualification-upload" />
            {preview && <img src={preview} alt="Certificate preview" className="max-h-72 max-w-full rounded-xl border border-[#dfe7f0] object-contain" />}
            {data.certificate && <CertificateScanStatus scan={scan} disabled={processing} />}
            {(localError || errors.certificate) && <p role="alert" className="text-sm text-red-700">{localError || errors.certificate}</p>}
        </div>
    </section>;
    const newDetails = data.certificate && <section className="sl-qualification-section" aria-label="New certificate details">
        {scan.busy ? <div className="sl-qualification-card"><h2 className="font-semibold">Reading certificate details</h2>
            <p className="text-sm text-[#50627a]">The editable fields will appear here when the local scan finishes.</p>
        </div> : <form onSubmit={submit} className="sl-qualification-card">
            <h2 className="font-semibold">Review certificate details</h2>
            <CertificateReviewFields form={upload} notice={privacyNotice} accountName={accountName} source={scan.details ? 'local_ocr' : null} />
            <button type="submit" disabled={!data.review_consent || !data.details_confirmed || processing} className="sl-qualification-primary">
                {processing ? 'Submitting…' : 'Submit for administrator review'}
            </button>
        </form>}
    </section>;
    const screening = <section className="sl-qualification-section" aria-labelledby="screening-title">
        <div className="sl-tool-heading" data-tone="teal"><AccentIcon Icon={FiFileText} tone="teal" /><h2 id="screening-title">Certificate Details</h2></div>
        <p className="text-sm text-[#50627a]">Compare any extracted fields with the original certificate before confirming your details.</p>
        {actionError && <p role="alert" className="sl-qualification-issues" data-tone="red">{actionError}</p>}
        {!displayed.length && <p className="sl-qualification-card text-sm text-[#50627a]">No certificate details yet.</p>}
        {displayed.map(item => <article key={item.id} className="sl-qualification-card">
            <SubmissionHeading item={item} />
            {item.needs_updated_consent && <Status tone="amber">Updated consent needed</Status>}
            <SubmissionPrivacy key={item.id} item={item} notice={privacyNotice} formBusy={formBusy} />
            <Status tone={screeningTone(item.processing_status)}>{transcriptionLabel(item)}</Status>
            {item.image_removed_at ? <p className="text-sm text-[#50627a]">Private image removed. Screening and review records are retained.</p>
                : <a href={'/provider/tesda-qualifications/' + item.id + '/image'} target="_blank" rel="noreferrer" className="w-fit break-words text-sm font-semibold text-[#1553ab] underline">View private image</a>}
            {item.replacement_id && !item.replacement_image_removed && <a href={'/provider/tesda-qualifications/' + item.id + '/image?replacement=1'}
                target="_blank" rel="noreferrer" className="w-fit break-words text-sm font-semibold text-[#1553ab] underline">View replacement certificate</a>}
            {item.extracted_details && !item.awaiting_provider_confirmation && <dl className="sl-qualification-fields">
                {Object.entries(certificateFields).filter(([key]) => applicableCertificateField(key, item.extracted_details.document_type)).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{item.extracted_details[key] || 'Not readable'}</dd></div>)}
            </dl>}
            {item.provider_confirmed_details && <details>
                <summary className="cursor-pointer font-semibold">Your confirmed certificate details</summary>
                <dl className="sl-qualification-fields">
                    {Object.entries(certificateFields).filter(([key]) => applicableCertificateField(key, item.provider_confirmed_details.document_type)).map(([key, label]) => <div key={key}><dt>{label}</dt><dd>{item.provider_confirmed_details[key] || 'Not entered'}</dd></div>)}
                </dl>
            </details>}
            {item.issues?.length > 0 && <div className="sl-qualification-issues" data-tone="amber"><strong>Identified issues</strong>
                <ul>{item.issues.map((issue, index) => <li key={index}>{issue}</li>)}</ul>
            </div>}
            {item.failure_reason && <p role="alert" className="sl-qualification-issues" data-tone="red">{item.failure_reason}</p>}
            <div className="flex flex-wrap gap-2">
                {item.can_delete && <button type="button" className="sl-qualification-remove" onClick={() => {
                    if (window.confirm('Delete this submission and its image?')) router.delete('/provider/tesda-qualifications/' + item.id);
                }}>Delete</button>}
                {item.can_remove_image && <button type="button" className="sl-qualification-remove" onClick={() => {
                    if (window.confirm('Remove this private image? The screening results and manual review record will stay.')) router.delete('/provider/tesda-qualifications/' + item.id + '/image');
                }}>Remove private image</button>}
                {item.replacement_id && !item.replacement_image_removed && ['registry_match', 'unconfirmed'].includes(item.verification_status)
                    && <button type="button" className="sl-qualification-remove" onClick={() => {
                        if (window.confirm('Remove the replacement image? The decision and response will stay.')) {
                            router.delete('/provider/tesda-qualifications/' + item.id + '/image?replacement=1', { preserveScroll: true });
                        }
                    }}>Remove replacement image</button>}
            </div>
        </article>)}
    </section>;
    const review = <section className="sl-qualification-section" aria-labelledby="review-title">
        <div className="sl-tool-heading" data-tone="blue"><AccentIcon Icon={FiClipboard} tone="blue" /><h2 id="review-title">Administrator Review</h2></div>
        <p className="text-sm text-[#50627a]">An administrator compares the certificate with the TESDA record and records the outcome.</p>
        {!displayed.length && <p className="sl-qualification-card text-sm text-[#50627a]">No submissions to review yet.</p>}
        {displayed.map(item => <article key={item.id} className="sl-qualification-card" ref={item.id === selectedQualification ? reviewTarget : undefined}>
            <SubmissionHeading item={item} />
            {item.awaiting_provider_confirmation ? <>
                <Status tone="amber">{['withdrawn', 'deletion_requested'].includes(item.consent_state)
                    ? 'Draft processing stopped' : 'Draft · Awaiting your confirmation'}</Status>
                {item.can_confirm ? <DraftReviewForm key={item.id + ':' + item.processing_status} item={item} notice={privacyNotice}
                    accountName={accountName} formBusy={formBusy} />
                    : <p className="text-sm">{item.screening_active ? 'Transcription is in progress.' : 'Check your consent and certificate before submitting this draft.'}</p>}
            </> : <>
            <Status tone={reviewTone(item.verification_status)}>{['pending', 'follow_up'].includes(item.verification_status) && ['withdrawn', 'deletion_requested'].includes(item.consent_state)
                ? 'Review stopped' : item.verification_status === 'follow_up' && item.clarification_response
                    ? 'Awaiting review' : reviewLabels[item.verification_status]}</Status>
            {item.registry_result && <p className="text-sm"><strong>Recorded outcome</strong> · {registryResults[item.registry_result] || 'Result unavailable'}</p>}
            {item.reviewed_at && <p className="text-sm text-[#50627a]"><strong>Reviewed</strong> · <time dateTime={item.reviewed_at}>{philippineDate(item.reviewed_at, true)}</time></p>}
            {item.registry_checked_on && <p className="text-sm text-[#50627a]"><strong>Registry checked</strong> · {philippineDate(item.registry_checked_on)}</p>}
            {item.review_note && <p className="sl-qualification-issues" data-tone="blue"><strong>Reviewer feedback</strong><br />{item.review_note}</p>}
            {item.clarification_response && <div className="sl-qualification-issues" data-tone="blue">
                <strong>Your response · {philippineDate(item.clarification_response.created_at, true)}</strong>
                <p className="whitespace-pre-wrap break-words">{item.clarification_response.explanation}</p>
                {item.replacement_id && <p>Replacement certificate submitted.</p>}
                {item.verification_status === 'follow_up' && !['withdrawn', 'deletion_requested'].includes(item.consent_state)
                    && <p>The administrator will review your response next.</p>}
            </div>}
            {item.can_respond && <ClarificationForm key={item.id} item={item} notice={privacyNotice} formBusy={formBusy}
                accountName={accountName} availableDrafts={availableDrafts} />}
            {item.verification_status === 'follow_up' && item.needs_updated_consent && <p className="text-sm">Record updated consent under this submission to respond.</p>}
            {item.verification_status !== 'pending' && <p className="text-sm text-[#50627a]">This outcome documents SkillLink’s registry review. Official certification is issued by TESDA.</p>}
            </>}
        </article>)}
    </section>;

    if (desktop) return <main className="sl-provider-content">
        <Head title="TESDA Qualifications" />
        <ProviderHeading title="TESDA Qualifications" description="Manage certificates and view the registry review for each qualification." />
        {finishSetup}
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(0,7fr)]">
            <div>
                <section className="sl-surface-card mb-5 rounded-xl p-3" aria-label="Qualification list">
                    <h2 className="px-2 py-2 font-bold">Your qualifications</h2>
                    {!qualifications.length && <p className="px-2 py-3 text-sm text-[var(--sl-text-muted)]">No certificates submitted.</p>}
                    {qualifications.map(item => <button key={item.id} type="button" onClick={() => setQualificationId(item.id)}
                        aria-pressed={item.id === selected?.id}
                        className="mb-1 grid w-full gap-1 rounded-lg border border-transparent px-3 py-2.5 text-left hover:bg-[var(--sl-page)] aria-pressed:border-[#85c0b9] aria-pressed:bg-[var(--sl-scanner)]">
                        <strong className="break-words text-sm">{item.provider_confirmed_details?.qualification_title || item.extracted_details?.qualification_title || 'Certificate #' + item.id}</strong>
                        <span className="text-xs text-[var(--sl-text-muted)]">#{item.id} · {item.awaiting_provider_confirmation ? 'Draft' : transcriptionLabel(item)}</span>
                        {item.needs_updated_consent && <span className="text-xs font-semibold text-amber-800">Updated consent needed</span>}
                    </button>)}
                </section>
                {submission}
            </div>
            <div className="min-w-0" aria-label="Selected qualification">
                {newDetails}
                {selected && <h2 className="mb-4 text-lg font-bold">Qualification #{selected.id}</h2>}
                {data.certificate
                    ? (selected && !selected.awaiting_provider_confirmation ? review : null)
                    : selected?.awaiting_provider_confirmation ? <>{review}{screening}</> : <>{screening}{review}</>}
            </div>
        </div>
    </main>;

    return <main className="skilllink-screen sl-auth-surface sl-qualifications min-h-screen px-4 py-4 sm:px-8 sm:py-10">
        <Head title="TESDA Qualifications" />
        <div className="mx-auto max-w-[1380px]">
            <div className="mb-4 sm:hidden"><MobilePageHeader title="TESDA Qualifications" href="/app?tab=settings" /></div>
            <Link href="/app" className="hidden text-sm font-semibold text-[#0965e8] sm:inline">Back to dashboard</Link>
            <h1 className="hidden text-3xl font-semibold sm:my-4 sm:block">TESDA Qualifications</h1>
            {finishSetup}
            {submission}{newDetails}{review}{screening}
        </div>
    </main>;
}

function useCertificatePreview(file) {
    const [preview, setPreview] = useState(null);
    useEffect(() => {
        const url = file ? URL.createObjectURL(file) : null;
        setPreview(url);
        return () => { if (url) URL.revokeObjectURL(url); };
    }, [file]);
    return preview;
}

const validCertificate = file => ['image/jpeg', 'image/png'].includes(file.type) && file.size > 0 && file.size <= 5 * 1024 * 1024;

const certificateScanErrors = {
    initialization: 'The local OCR engine could not start in this browser.',
    assets: 'The local OCR files could not load. Reload the page and try again.',
    image: 'The scanner could not read this image. Try another JPEG or PNG.',
    timeout: 'The local scan took too long. Try a clearer or smaller image.',
    recognition: 'The scanner could not process the text in this image. Try a clearer image.',
};

function useLocalCertificate(form) {
    const file = form.data.certificate;
    const preview = useCertificatePreview(file);
    const scan = useCertificateScan(file);
    const [localError, setLocalError] = useState('');
    const previousSuggestions = useRef(prefillCertificate(null));

    function choose(event) {
        const selected = event.target.files?.[0] ?? null;
        const invalid = selected && !validCertificate(selected);
        if (invalid) event.target.value = '';
        setLocalError(invalid ? 'Choose a JPEG or PNG image up to 5 MB.' : '');
        previousSuggestions.current = prefillCertificate(null);
        form.clearErrors();
        form.setData(previous => ({
            ...previous, certificate: invalid ? null : selected, details: previousSuggestions.current,
            review_consent: false, details_confirmed: false,
        }));
    }

    useEffect(() => {
        if (!file || scan.busy) return;
        const previous = previousSuggestions.current;
        const next = prefillCertificate(scan.details);
        previousSuggestions.current = next;
        form.setData(current => ({
            ...current, details_confirmed: false, review_consent: false,
            details: Object.fromEntries(Object.entries(next).map(([key, value]) =>
                [key, current.details[key] === previous[key] ? value : current.details[key]])),
        }));
    }, [file, scan.busy, scan.details]);

    return { preview, scan, choose, localError };
}

function useCertificateScan(file) {
    const [scan, setScan] = useState(null);
    const active = useRef(null);
    const start = () => {
        active.current?.abort();
        if (!file) return;
        const controller = new AbortController();
        active.current = controller;
        setScan({ file, busy: true, progress: 0 });
        import('../tesdaOcr').catch(cause => {
            throw Object.assign(new Error('OCR module failed to load', { cause }), { code: 'assets' });
        }).then(({ scanCertificate }) => scanCertificate(file, progress => {
            if (!controller.signal.aborted) {
                setScan(previous => ({ ...previous, progress: Math.max(previous.progress, progress) }));
            }
        }, controller.signal)).then(details => {
            if (!controller.signal.aborted) setScan({ file, details: Object.keys(details).length ? details : null });
        }).catch(error => {
            if (!controller.signal.aborted) setScan({ file, error: certificateScanErrors[error?.code] ?? certificateScanErrors.initialization });
        });
    };
    useEffect(() => {
        start();
        return () => active.current?.abort();
    }, [file]);
    return {
        ...(scan?.file === file ? scan : { busy: Boolean(file), progress: 0 }),
        retry: start,
        skip: () => {
            active.current?.abort();
            setScan({ file, skipped: true });
        },
    };
}

function CertificateScanStatus({ scan, disabled }) {
    return <div className="sl-qualification-issues" data-tone="blue">
        <p role="status" className="text-sm">{scan.busy ? 'Scanning on this device…'
            : scan.error ? scan.error + ' You can also enter the details manually.'
                : scan.skipped ? 'Continue to enter the certificate details manually.'
                    : scan.details ? 'Local scan complete. Check the suggested details before submitting.'
                        : 'No details could be read. You can retry or enter them manually.'}</p>
        {scan.busy && <progress max="100" value={scan.progress} aria-label="Certificate scan progress" className="my-2 w-full" />}
        <button type="button" disabled={disabled} className="sl-qualification-remove" onClick={scan.busy ? scan.skip : scan.retry}>
            {scan.busy ? 'Skip scan and enter manually' : 'Retry local scan'}
        </button>
    </div>;
}

function PrivacyNotice({ notice }) {
    return <details className="sl-qualification-issues" data-tone="blue">
        <summary className="cursor-pointer font-semibold">TESDA Certificate Privacy Notice</summary>
        <div className="mt-3 grid gap-3 text-sm leading-relaxed">
            {Object.entries(notice.sections).map(([title, copy]) => <div key={title}><strong>{title}</strong><p>{copy}</p></div>)}
            <p>{notice.basis}</p>
        </div>
    </details>;
}

function ConsentChoices({ form }) {
    return <>
        <label className="flex items-start gap-3 rounded-xl bg-[var(--sl-page)] p-3 text-sm leading-relaxed">
            <input type="checkbox" checked={form.data.review_consent} onChange={event => form.setData('review_consent', event.target.checked)}
                required className="mt-1 size-4 shrink-0" />
            <span>I consent to private storage and qualification review, including local certificate QR decoding and official TESDA lookup.</span>
        </label>
        {Object.entries(form.errors).filter(([key]) => key !== 'certificate').map(([key, error]) =>
            <p key={key} role="alert" className="text-sm text-red-700">{error}</p>)}
    </>;
}

function SubmissionPrivacy({ item, notice, formBusy }) {
    const form = useForm({ review_consent: false, notice_version: notice.version });
    const path = '/provider/tesda-qualifications/' + item.id;
    const deletionRequested = item.consent_state === 'deletion_requested';
    const active = !deletionRequested && item.consent_state !== 'withdrawn';
    function request(action, message) {
        if (window.confirm(message)) router.post(path + '/privacy', { action }, { preserveScroll: true });
    }
    return <div className="grid gap-2">
        {item.needs_updated_consent && <p className="text-sm text-[#50627a]">Read the current notice and record consent to enable QR review.</p>}
        {item.can_update_consent && <details>
            <summary className="cursor-pointer text-sm font-semibold text-[#1553ab] underline">Record updated consent</summary>
            <form className="mt-2 grid gap-2" onSubmit={event => {
                event.preventDefault();
                form.post(path + '/consent?focus_submission=1', {
                    preserveScroll: true, onSuccess: () => form.reset(),
                    onStart: () => { formBusy.current = true; }, onFinish: () => { formBusy.current = false; },
                });
            }}>
                <PrivacyNotice notice={notice} />
                <ConsentChoices form={form} />
                <button className="sl-qualification-primary" disabled={form.processing || !form.data.review_consent}>Save consent</button>
            </form>
        </details>}
        {deletionRequested && <p className="text-sm text-[#50627a]">Deletion requested. Processing stopped while the research team reviews the request.</p>}
        {item.consent_state === 'withdrawn' && <p className="text-sm text-[#50627a]">Consent withdrawn. New processing stopped.</p>}
        <div className="flex flex-wrap gap-2">
            {active && <button type="button" className="sl-qualification-remove" onClick={() => request('withdrawn', 'Withdraw consent and stop new processing for this certificate?')}>Withdraw consent</button>}
            {!deletionRequested && <button type="button" className="sl-qualification-remove" onClick={() => request('deletion_requested', 'Request deletion and stop new processing for this certificate?')}>Request deletion</button>}
        </div>
    </div>;
}

function CertificateReviewFields({ form, notice, accountName, source }) {
    const fieldPrefix = useId();
    const values = form.data.details;
    const inputClass = 'min-w-0 w-full rounded-lg border border-[#d0d9e5] bg-white px-3 py-2 font-normal';
    return <>
        <p className="text-sm"><strong>Registered account name</strong> {accountName}</p>
        <p className="text-sm text-[#50627a]">{source
            ? `${source === 'local_ocr' ? 'Local OCR' : 'Historical Gemini transcription'} suggested these fields. Compare them with the image and correct any errors.`
            : 'Enter the certificate information as printed on the document.'}</p>
        <div className="grid gap-3 sm:grid-cols-2">
            {Object.entries(certificateFields).filter(([key]) => applicableCertificateField(key, values.document_type)).map(([key, label]) => {
                    const selected = key === 'document_type' || key === 'nc_level';
                    const options = key === 'document_type'
                        ? [['NC', 'National Certificate'], ['COC', 'Certificate of Competency'], ['other', 'Other'], ['uncertain', 'Unsure']]
                        : ['I', 'II', 'III', 'IV', 'V'].map(level => [level, level]);
                    const onChange = event => form.setData({ ...form.data, details: { ...values, [key]: event.target.value }, details_confirmed: false });
                    const error = form.errors['details.' + key];
                    const labelId = fieldPrefix + key;
                    const accessibility = {
                        'aria-labelledby': labelId, 'aria-invalid': Boolean(error),
                        'aria-describedby': error ? labelId + '-error' : undefined,
                    };
                    return <label key={key} className="grid min-w-0 gap-1 text-sm font-semibold">
                        <span id={labelId}>{label}</span>
                        {selected ? <select value={values[key]} onChange={onChange} className={inputClass} required {...accessibility}>
                            <option value="">Select</option>
                            {options.map(([value, name]) => <option key={value} value={value}>{name}</option>)}
                        </select> : <input type={key.endsWith('_date') ? 'date' : 'text'} value={values[key]} onChange={onChange}
                            className={inputClass} maxLength={255} required={['holder_name', 'qualification_title', 'coc_competency'].includes(key)}
                            {...accessibility} />}
                        {error && <span id={labelId + '-error'} role="alert" className="font-normal text-red-700">{error}</span>}
                    </label>;
                })}
        </div>
        <PrivacyNotice notice={notice} />
        <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={form.data.details_confirmed} onChange={event => form.setData('details_confirmed', event.target.checked)} />
            <span>I reviewed these details against the certificate.</span>
        </label>
        <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" required checked={form.data.review_consent} onChange={event => form.setData('review_consent', event.target.checked)} />
            <span>I accept the privacy notice and consent to private storage and qualification review.</span>
        </label>
        {Object.entries(form.errors).filter(([key]) => ['review_consent', 'details_confirmed', 'notice_version', 'details', 'draft_id'].includes(key)
            || key.startsWith('ocr_details')).map(([key, message]) =>
            <p key={key} role="alert" className="text-sm text-red-700">{message}</p>)}
    </>;
}

function DraftReviewForm({ item, notice, accountName, formBusy }) {
    const form = useForm({
        details: prefillCertificate(item.extracted_details), details_confirmed: false, review_consent: false, notice_version: notice.version,
    });
    return <form className="grid gap-3" onSubmit={event => {
        event.preventDefault();
        form.post('/provider/tesda-qualifications/' + item.id + '/submit', {
            preserveScroll: true, onStart: () => { formBusy.current = true; }, onFinish: () => { formBusy.current = false; },
        });
    }}>
        <h3 className="font-semibold">Review certificate details</h3>
        <img src={'/provider/tesda-qualifications/' + item.id + '/image'} alt="Private certificate preview" className="max-h-52 max-w-full rounded-lg object-contain" />
        <CertificateReviewFields form={form} notice={notice} accountName={accountName} source={item.transcription_source} />
        <button className="sl-qualification-primary" disabled={form.processing || !form.data.review_consent || !form.data.details_confirmed}>
            {form.processing ? 'Submitting…' : 'Submit for administrator review'}
        </button>
    </form>;
}

function ClarificationForm({ item, notice, formBusy, accountName, availableDrafts }) {
    const form = useForm({
        explanation: '', draft_id: null, certificate: null, details: prefillCertificate(null), review_consent: false,
        details_confirmed: false, notice_version: notice.version,
    });
    const { preview, scan, choose, localError } = useLocalCertificate(form);
    const draft = availableDrafts.find(candidate => candidate.id === form.data.draft_id);
    const hasReplacement = Boolean(form.data.draft_id || form.data.certificate);

    function attachDraft(candidate) {
        form.clearErrors();
        form.setData(previous => ({
            ...previous, draft_id: candidate?.id ?? null, certificate: null,
            details: prefillCertificate(candidate?.extracted_details), review_consent: false, details_confirmed: false,
        }));
    }

    return <form className="grid gap-3" onSubmit={event => {
        event.preventDefault();
        if (scan.busy || (hasReplacement && (!form.data.review_consent || !form.data.details_confirmed))) return;
        form.transform(values => ({ ...values, ...(values.certificate && scan.details && { ocr_details: scan.details }) }));
        form.post('/provider/tesda-qualifications/' + item.id + '/clarification', {
            preserveScroll: true, forceFormData: Boolean(form.data.certificate),
            onStart: () => { formBusy.current = true; }, onFinish: () => { formBusy.current = false; },
        });
    }}>
        <label className="grid gap-1 text-sm font-semibold">Your clarification
            <textarea required minLength={5} maxLength={2000} rows={4} value={form.data.explanation}
                onChange={event => form.setData('explanation', event.target.value)}
                placeholder="Answer the reviewer’s question. Leave out certificate numbers and learner links."
                className="rounded-xl border border-[#d0d9e5] p-3 font-normal" />
        </label>
        <details>
            <summary className="cursor-pointer text-sm font-semibold">Add a replacement certificate (optional)</summary>
            {draft ? <div className="mt-2 grid gap-3">
                <img src={'/provider/tesda-qualifications/' + draft.id + '/image'} alt="Private replacement certificate preview" className="max-h-52 max-w-full rounded-lg object-contain" />
                <CertificateReviewFields form={form} notice={notice} accountName={accountName} source={draft.transcription_source} />
                <button type="button" disabled={form.processing} className="sl-qualification-remove" onClick={() => attachDraft(null)}>Detach replacement draft</button>
            </div> : <div className="mt-2 grid gap-2">
                {availableDrafts.length > 0 && <label className="grid gap-1 text-sm font-semibold">Reuse a private draft
                    <select value="" className="min-w-0 rounded-lg border border-[#d0d9e5] bg-white p-2" disabled={form.processing} onChange={event => {
                        const candidate = availableDrafts.find(value => String(value.id) === event.target.value);
                        if (candidate) attachDraft(candidate);
                    }}>
                        <option value="">Choose a draft</option>
                        {availableDrafts.map(candidate => <option key={candidate.id} value={candidate.id}>Certificate #{candidate.id}</option>)}
                    </select>
                </label>}
                <label className="text-sm font-semibold">Replacement certificate image
                    <input type="file" accept="image/jpeg,image/png" disabled={form.processing} className="sl-qualification-upload" onChange={choose} />
                </label>
                {preview && <img src={preview} alt="Replacement certificate preview" className="max-h-52 max-w-full rounded-lg object-contain" />}
                {localError && <p role="alert" className="text-sm text-red-700">{localError}</p>}
                {form.data.certificate && <>
                    <CertificateScanStatus scan={scan} disabled={form.processing} />
                    {!scan.busy && <CertificateReviewFields form={form} notice={notice} accountName={accountName} source={scan.details ? 'local_ocr' : null} />}
                </>}
            </div>}
        </details>
        {['explanation', 'certificate'].map(key => form.errors[key] && <p key={key} role="alert" className="text-sm text-red-700">{form.errors[key]}</p>)}
        <button className="sl-qualification-primary" disabled={form.processing || scan.busy
            || (hasReplacement && (!form.data.review_consent || !form.data.details_confirmed))}>
            {form.processing ? 'Sending…' : 'Send clarification'}
        </button>
    </form>;
}

function SubmissionHeading({ item }) {
    return <div><h3 className="font-semibold">Qualification #{item.id}</h3>
        <p className="text-sm text-[#50627a]">{item.awaiting_provider_confirmation ? 'Draft created' : 'Submitted'} {philippineDate(item.awaiting_provider_confirmation ? item.created_at : (item.provider_confirmed_at || item.created_at))}</p>
    </div>;
}

function Status({ tone, children }) {
    return <p className="sl-qualification-status" data-tone={tone}>{children}</p>;
}

const screeningTone = status => ({
    screening_complete: 'green', needs_clarification: 'amber', processing_failed: 'red',
}[status] || 'blue');

const transcriptionLabel = item => item.transcription_source === 'local_ocr' ? 'Local OCR results'
    : item.transcription_source === 'gemini' ? 'Historical Gemini transcription'
        : labels[item.processing_status] || 'Status unavailable';

const reviewTone = status => ({
    registry_match: 'green', unconfirmed: 'red', follow_up: 'amber',
}[status] || 'blue');
