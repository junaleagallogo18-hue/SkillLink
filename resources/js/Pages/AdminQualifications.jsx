import React, { useId } from 'react';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { FiArrowLeft, FiClipboard, FiClock, FiGrid, FiLogOut, FiSearch, FiUser } from 'react-icons/fi';
import SkillLinkLogo from '../Components/SkillLinkLogo';
import UserAvatar from '../Components/UserAvatar';
import TesdaQrReview from '../Components/TesdaQrReview';
import { philippineDate as date } from '../tesdaDates';
import { certificateFields, normalizeHolderName, prefillCertificate, applicableCertificateField } from '../tesdaCertificateFields';
import './AdminQualifications.css';

const queue = '/admin/qualifications';
const navigation = [
    ['overview', 'Overview', '/admin', FiGrid],
    ['review', 'Qualification Review', queue, FiClipboard],
    ['history', 'Review History', '/admin/reviews', FiClock],
    ['account', 'Account', '/admin/account', FiUser],
];
const screening = {
    uploaded: ['Uploaded', 'blue'], processing: ['Processing', 'blue'],
    screening_complete: ['Text extracted', 'green'],
    needs_clarification: ['Needs clarification', 'amber'], processing_failed: ['Screening failed', 'red'],
    not_requested: ['Manual entry', 'blue'], unavailable: ['Historical Gemini unavailable', 'amber'],
    withdrawn: ['Consent withdrawn', 'amber'],
};
const outcomes = {
    pending: ['Awaiting review', 'blue'], follow_up: ['Clarification requested', 'amber'],
    registry_match: ['Qualification match recorded', 'green'], unconfirmed: ['Unable to confirm', 'red'],
};
const sources = { '2017_onward': '2017 onward', '2016_earlier': '2016 and earlier' };
const results = {
    match_found: 'Matching registry entry observed', no_match: 'No matching entry found',
    unavailable: 'Registry unavailable', expired: 'Entry indicates expiry', needs_follow_up: 'Lookup needs follow-up',
};
const compatible = {
    registry_match: ['match_found'], unconfirmed: ['no_match', 'unavailable'], follow_up: ['needs_follow_up', 'expired', 'unavailable'],
};
const decisions = { registry_match: 'Confirm qualification match', follow_up: 'Request clarification', unconfirmed: 'Unable to confirm' };

function route(path, values = {}) {
    const search = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => { if (value !== '' && value != null) search.set(key, value); });
    return search.size ? path + '?' + search : path;
}

function Badge({ definition }) {
    const [label, tone] = definition || ['Status unavailable', 'blue'];
    return <span className="sl-admin-badge" data-tone={tone}>{label}</span>;
}

function Workspace({ view, children }) {
    const { auth: { user } } = usePage().props;
    return <div className="sl-auth-surface sl-provider-workspace sl-admin-workspace">
        <aside className="sl-provider-sidebar sl-admin-sidebar">
            <div>
                <Link href="/admin" className="sl-admin-brand"><SkillLinkLogo variant="light" className="w-36" />
                    <span>Administrator Workspace</span>
                </Link>
                <nav aria-label="Administrator workspace">
                    {navigation.map(([id, label, href, Icon]) => <Link key={id} href={href}
                        className="sl-provider-nav-item" aria-current={view === id ? 'page' : undefined}>
                        <Icon aria-hidden="true" />{label}
                    </Link>)}
                </nav>
            </div>
            <div className="sl-admin-session">
                <div><span className="size-9"><UserAvatar name={user.name} /></span><strong>{user.name}</strong></div>
                <Link href="/app" className="sl-admin-button"><FiArrowLeft aria-hidden="true" />Back to SkillLink</Link>
                <Link href="/admin/logout" method="post" as="button" className="sl-admin-button"><FiLogOut aria-hidden="true" />Sign out</Link>
            </div>
        </aside>
        <main className="sl-workspace-body sl-provider-content sl-admin-content">{children}</main>
    </div>;
}

function PageHeading({ title, children }) {
    return <header className="sl-admin-heading"><h1>{title}</h1><p>{children}</p></header>;
}

function QualificationRows({ items, href, selectedId }) {
    return items.length ? <ul className="sl-admin-rows">
        {items.map(item => <li key={item.id}><Link href={href(item.id)}
            aria-current={selectedId === item.id ? 'true' : undefined}>
            <span className="sl-admin-row-ref">#{item.id} <time dateTime={item.created_at}>{date(item.created_at)}</time></span>
            <strong>{item.qualification_title || 'Qualification submission'}</strong>
            <span className="sl-admin-muted">{item.provider_name || 'Provider unavailable'}</span>
            <span className="sl-admin-badges"><Badge definition={screening[item.processing_status]} /><Badge definition={outcomes[item.verification_status]} /></span>
            {item.consent_state === 'deletion_requested' && <Badge definition={['Deletion requested', 'amber']} />}
            {item.needs_updated_consent && <Badge definition={['Updated consent needed', 'amber']} />}
            {item.verification_status === 'follow_up' && item.consent_state !== 'withdrawn' && item.consent_state !== 'deletion_requested' &&
                <Badge definition={item.provider_responded ? ['Administrator action needed', 'blue'] : ['Waiting for provider response', 'amber']} />}
        </Link></li>)}
    </ul> : <p className="sl-admin-empty">No matching submissions.</p>;
}

function Overview({ counts, recent }) {
    const metrics = [
        ['total', 'Total submissions', 'All saved qualification submissions', 'blue'],
        ['pending', 'Awaiting administrator review', 'All pending manual decisions', 'amber'],
        ['clarification', 'Needs clarification', 'AI flagged issues or an uncertain document', 'amber'],
        ['matched', 'Registry matches', 'Current manual outcome is a match', 'green'],
        ['unconfirmed', 'Unconfirmed qualifications', 'Current manual outcome is unconfirmed', 'red'],
    ];
    return <>
        <PageHeading title="Overview">Monitor TESDA qualification submissions and manual registry decisions.</PageHeading>
        <dl className="sl-admin-metrics">
            {metrics.map(([key, label, description, tone]) => <div className="sl-admin-card" key={key} data-tone={tone}>
                <dt>{label}</dt><dd className="sl-admin-count">{counts[key]}</dd><dd className="sl-admin-muted">{description}</dd>
            </div>)}
        </dl>
        <section className="sl-admin-card"><div className="sl-admin-section-header"><h2>Recent submissions requiring review</h2><Link href={queue}>Open review queue</Link></div>
            <p className="sl-admin-muted">Pending and follow-up submissions available to this reviewer, newest first.</p>
            <QualificationRows items={recent} href={id => route(queue, { qualification: id })} />
        </section>
    </>;
}

function FilterBar({ path, filters, history = false }) {
    const form = useForm({ q: filters.q || '', ...(history
        ? { outcome: filters.outcome || '', from: filters.from || '', to: filters.to || '' }
        : { screening: filters.screening || '', review: filters.review || '', privacy: filters.privacy || '' }) });
    return <form className="sl-admin-filters" onSubmit={event => {
        event.preventDefault();
        form.get(path, { preserveState: false });
    }}>
        <label><span>{history ? 'Search history' : 'Search submissions'}</span><input type="search" value={form.data.q} maxLength={100}
            placeholder={history ? 'Reference, provider, reviewer or trade' : 'Reference, provider or trade'} onChange={event => form.setData('q', event.target.value)} /></label>
        {history ? <>
            <Select label="Outcome" value={form.data.outcome} options={Object.entries(outcomes).filter(([id]) => id !== 'pending').map(([id, [label]]) => [id, label])}
                onChange={value => form.setData('outcome', value)} placeholder="All outcomes" />
            {['from', 'to'].map(key => <label key={key}><span>{key === 'from' ? 'Reviewed from' : 'Reviewed to'}</span>
                <input type="date" value={form.data[key]} onChange={event => form.setData(key, event.target.value)} /></label>)}
        </> : <>
            <Select label="Screening" value={form.data.screening} options={Object.entries(screening).map(([id, [label]]) => [id, label])}
                onChange={value => form.setData('screening', value)} placeholder="All screening statuses" />
            <Select label="Manual review" value={form.data.review} options={Object.entries(outcomes).map(([id, [label]]) => [id, label])}
                onChange={value => form.setData('review', value)} placeholder="All review statuses" />
            <Select label="Privacy requests" value={form.data.privacy} options={ [['deletion_requested', 'Deletion requested']] }
                onChange={value => form.setData('privacy', value)} placeholder="All submissions" />
        </>}
        <div className="sl-admin-actions"><button className="sl-admin-primary" disabled={form.processing}><FiSearch aria-hidden="true" />{form.processing ? 'Searching…' : 'Apply filters'}</button>
            <Link href={path} className="sl-admin-button">Clear</Link></div>
    </form>;
}

function Select({ label, value, options, onChange, placeholder, error, required }) {
    const id = useId();
    return <label><span id={id}>{label}</span><select value={value} required={required} aria-labelledby={id}
        aria-invalid={error ? 'true' : undefined} aria-describedby={error ? id + '-error' : undefined}
        onChange={event => onChange(event.target.value)}>
        {placeholder && <option value="">{placeholder}</option>}
        {options.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
    </select>{error && <small className="sl-admin-error" id={id + '-error'}>{error}</small>}</label>;
}

function Pagination({ data }) {
    if (!data.prev_page_url && !data.next_page_url) return null;
    return <nav className="sl-admin-pagination" aria-label="Pagination">
        {data.prev_page_url ? <Link href={data.prev_page_url}>Previous</Link> : <span />}
        <span>Page {data.current_page} of {data.last_page}</span>
        {data.next_page_url ? <Link href={data.next_page_url}>Next</Link> : <span />}
    </nav>;
}

function ReviewQueue({ qualifications, selected, filters }) {
    const { qualification, ...search } = filters;
    const listRoute = route(queue, { ...search, page: qualifications.current_page > 1 ? qualifications.current_page : null });
    return <>
        <PageHeading title="Qualification Review">Compare the submitted image with the TESDA registry and record a manual outcome.</PageHeading>
        <div className="sl-admin-review-grid" data-detail={Boolean(qualification)}>
            <section className="sl-admin-card sl-admin-queue" aria-label="Qualification queue">
                <h2>Submissions</h2>
                <FilterBar key={JSON.stringify(search)} path={queue} filters={search} />
                <p className="sl-admin-muted" aria-live="polite">{qualifications.total ? `Showing ${qualifications.from}–${qualifications.to} of ${qualifications.total}` : '0 submissions'}</p>
                <QualificationRows items={qualifications.data} selectedId={selected?.id}
                    href={id => route(queue, { ...search, qualification: id, page: qualifications.current_page > 1 ? qualifications.current_page : null })} />
                <Pagination data={qualifications} />
            </section>
            <section className="sl-admin-detail" aria-label="Selected qualification">
                {selected ? <><Link href={listRoute} className="sl-admin-mobile-back sl-admin-button"><FiArrowLeft aria-hidden="true" />Back to submissions</Link>
                    <QualificationDetail key={selected.id + ':' + selected.document_id} item={selected} /></> : <p className="sl-admin-card sl-admin-empty">Select a submission to review.</p>}
            </section>
        </div>
    </>;
}

function QualificationDetail({ item }) {
    const { flash } = usePage().props;
    const preview = queue + '/' + item.id + '/image';
    const [previewFailed, setPreviewFailed] = React.useState(false);
    const [qr, setQr] = React.useState(null);
    return <>
        <section className="sl-admin-card">
            <div className="sl-admin-section-header"><div><p className="sl-admin-muted">Submission #{item.id} · {date(item.created_at)}</p>
                <h2>{item.qualification_title || 'Qualification submission'}</h2>
                <p><strong>Registered provider name</strong> {item.provider_name}</p></div>
                <div className="sl-admin-badges"><Badge definition={screening[item.processing_status]} /><Badge definition={outcomes[item.verification_status]} /></div>
            </div>
            <div className="sl-admin-inspection">
                <div><h3>{item.document_id === item.id ? 'Private certificate' : 'Replacement certificate'}</h3>
                    {item.image_available && !previewFailed ? <>
                        <img className="sl-admin-certificate" src={preview} alt={'Private certificate for submission #' + item.id} onError={() => setPreviewFailed(true)} />
                        <a href={preview} target="_blank" rel="noreferrer">Open full-size image ↗</a>
                    </> : <p className="sl-admin-empty">{item.image_removed_at ? 'Image removed. Review history remains available.' : 'The private image is currently unavailable.'}</p>}
                    {item.original_image_available && <p><a href={preview + '?original=1'} target="_blank" rel="noreferrer">Open original certificate ↗</a></p>}
                </div>
                <div>
                    {item.image_available && !item.own_submission && (item.qr_allowed
                        ? <TesdaQrReview image={preview} endpoint={queue + '/' + item.id + '/qr'} documentId={item.document_id} onSelect={setQr} />
                        : <div className="sl-admin-notice" data-tone="amber"><strong>Updated consent needed</strong>
                            <p>Ask the provider to record updated consent before using the certificate QR or validating a learner record link.</p></div>)}
                </div>
            </div>
            {!item.consent_withdrawn && <CertificateComparison item={item} />}
            {item.issues?.length > 0 && <div className="sl-admin-notice" data-tone="amber"><h3>Identified inconsistencies and gaps</h3>
                <ul>{item.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
            {item.failure_reason && <p className="sl-admin-notice" data-tone="red">{item.failure_reason}</p>}
        </section>
        <section className="sl-admin-card">
            <div className="sl-admin-section-header"><h2>Administrator decision</h2></div>
            <p className="sl-admin-muted">Check the official registry yourself. This records the SkillLink lookup outcome.</p>
            {item.verification_status === 'follow_up' && !item.consent_withdrawn && <p className="sl-admin-notice" data-tone={item.provider_responded ? 'blue' : 'amber'}>
                {item.provider_responded ? 'Administrator action needed · Review the provider’s response.' : 'Waiting for provider response.'}</p>}
            {item.clarification_response && <div className="sl-admin-notice"><h3>Provider response · {date(item.clarification_response.created_at, true)}</h3>
                <p className="sl-admin-note">{item.clarification_response.explanation}</p></div>}
            {flash?.message && <p role="status" className="sl-admin-notice" data-tone="green">{flash.message}</p>}
            {item.reviewed_at && <div className="sl-admin-notice" data-tone={outcomes[item.verification_status]?.[1]}>
                <h3>Latest decision · {date(item.reviewed_at, true)}</h3><Evidence item={item.review_history[0] || item} />
            </div>}
            <DecisionForm key={item.verification_status} item={item} qr={qr} />
        </section>
        <section className="sl-admin-card"><h2>Review history</h2>
            {item.review_history.length ? <ol className="sl-admin-history">{item.review_history.map(entry => <li key={entry.id}><HistoryEntry entry={entry} /></li>)}</ol>
                : <p className="sl-admin-empty">No decisions have been recorded for this submission.</p>}
        </section>
    </>;
}

function CertificateComparison({ item }) {
    const extracted = item.extracted_details;
    const sourceLabel = item.transcription_source === 'local_ocr' ? 'Local OCR results'
        : item.transcription_source === 'gemini' ? 'Historical Gemini transcription' : 'Extracted information';
    const provider = item.provider_confirmed_details;
    const account = normalizeHolderName(item.provider_name);
    const differsFromAccount = name => Boolean(name) && normalizeHolderName(name) !== account;
    return <div className="mt-4">
        <h3>Certificate information comparison</h3>
        <p className="sl-admin-muted">Compare both sources with the certificate and TESDA record.</p>
        {provider && !extracted && <p className="sl-admin-notice" data-tone="blue">The provider entered the certificate details manually.</p>}
        {!provider && <p className="sl-admin-muted">Provider-confirmed information is unavailable for this submission.</p>}
        <table className="sl-admin-comparison">
            <thead><tr><th scope="col">Field</th><th scope="col">{sourceLabel}</th><th scope="col">Provider-confirmed information</th></tr></thead>
            <tbody>{Object.entries(certificateFields).filter(([key]) =>
                applicableCertificateField(key, extracted?.document_type) || applicableCertificateField(key, provider?.document_type)
            ).map(([key, label]) => {
                const leftApplies = applicableCertificateField(key, extracted?.document_type);
                const rightApplies = applicableCertificateField(key, provider?.document_type);
                const left = leftApplies ? String(extracted?.[key] ?? '').trim() : '';
                const right = rightApplies ? String(provider?.[key] ?? '').trim() : '';
                const changed = Boolean(left && provider && (!rightApplies || normalizeHolderName(left) !== normalizeHolderName(right)));
                return <tr key={key} data-difference={changed}>
                    <th scope="row">{label}{changed && <small>Corrected by provider</small>}</th>
                    <td>{left || (leftApplies ? 'Unreadable or uncertain' : 'Not applicable')}
                        {left && <small>Extracted</small>}
                        {key === 'holder_name' && differsFromAccount(left) && <small>Differs from account name</small>}</td>
                    <td>{right || (rightApplies ? 'Not entered' : 'Not applicable')}
                        {right && !left && <small>Entered by provider</small>}
                        {key === 'holder_name' && differsFromAccount(right) && <small>Differs from account name</small>}</td>
                </tr>;
            })}</tbody>
        </table>
    </div>;
}

function DecisionForm({ item, qr }) {
    const transcription = prefillCertificate(item.provider_confirmed_details ?? item.extracted_details);
    const credentialType = ['NC', 'COC'].includes(transcription.document_type) ? transcription.document_type : '';
    const form = useForm({
        status: '', registry_result: '', note: '',
        credential_title: transcription.qualification_title ?? '', credential_type: credentialType,
        credential_scope: credentialType === 'NC' ? transcription.nc_level : (credentialType === 'COC' ? transcription.coc_competency : ''),
        assessment: '', validity: '', valid_until: '', holder_and_issuance_confirmed: false,
    });
    React.useEffect(() => {
        form.setData(current => ({ ...current, holder_and_issuance_confirmed: false }));
    }, [qr?.proof]);
    const allowed = ['pending', 'follow_up'].includes(item.verification_status);
    if (item.own_submission) return <p className="sl-admin-notice" data-tone="amber">Another designated administrator must review your own submission.</p>;
    if (item.consent_withdrawn) return <p className="sl-admin-notice" data-tone="amber">Processing stopped at the provider’s request. Previous decisions are available in history.</p>;
    if (!allowed) return <p className="sl-admin-muted">This submission has a final decision.</p>;
    if (item.screening_active) return <p className="sl-admin-notice" data-tone="blue">Wait for screening to finish before recording a decision.</p>;

    const values = form.data;
    const method = qr?.source ?? 'unavailable';
    const isMatch = values.status === 'registry_match';
    const change = name => value => form.setData(name, value);
    return <form className="sl-admin-decision" onSubmit={event => {
        event.preventDefault();
        form.transform(current => ({
            ...current, document_id: item.document_id, evidence_method: method, qr_proof: qr?.proof ?? null,
            registry_result: isMatch ? 'match_found' : qr ? current.registry_result : 'unavailable',
        }));
        form.post(queue + '/' + item.id + '/review', { preserveScroll: true, onSuccess: () => form.reset() });
    }}>
        <div className="sl-admin-actions sl-admin-wide" role="group" aria-label="Review decision">
            {Object.entries(decisions).filter(([id]) => id !== 'follow_up' || item.verification_status === 'pending').map(([id, label]) => <button key={id} type="button" aria-pressed={values.status === id}
                className={values.status === id ? 'sl-admin-primary' : 'sl-admin-button'} disabled={form.processing}
                onClick={() => form.setData({ ...values, status: id, registry_result: id === 'registry_match' ? 'match_found' : '' })}>{label}</button>)}
        </div>
        {qr && <p className="sl-admin-muted sl-admin-wide">Evidence source · {method === 'record_link' ? 'Learner record link' : 'Certificate QR'} · {qr.host}</p>}
        {values.status && <>
            {!qr && <p className="sl-admin-muted sl-admin-wide">{isMatch ? 'Scan the certificate QR or validate the learner record link before recording a match.' : 'This decision will record that an official record was unavailable.'}</p>}
            {!isMatch && qr && <Select label="Observed registry result" value={values.registry_result} required placeholder="Choose observed result"
                options={compatible[values.status].map(id => [id, results[id]])} onChange={change('registry_result')} />}
            {isMatch && <>
                <p className="sl-admin-muted sl-admin-wide">Compare the holder, issuance, and the exact qualification. If the holder and account names differ and the identity is unresolved, request clarification.</p>
                <label><span>Matched qualification title</span><input value={values.credential_title} required maxLength={160} onChange={event => change('credential_title')(event.target.value)} /></label>
                <Select label="Credential type" value={values.credential_type} required placeholder="Choose type"
                    options={ [['NC', 'National Certificate (NC)'], ['COC', 'Certificate of Competency (COC)']] } onChange={change('credential_type')} />
                <label><span>{values.credential_type === 'COC' ? 'Matched competency or unit' : 'Matched NC level (for example, II)'}</span>
                    <input value={values.credential_scope} required maxLength={160} onChange={event => change('credential_scope')(event.target.value)} /></label>
                <Select label="Assessment result" value={values.assessment} required placeholder="Choose observed result"
                    options={ [['competent', 'Competent'], ['not_shown', 'Assessment result unavailable on this record']] } onChange={change('assessment')} />
                <Select label="Validity and renewal" value={values.validity} required placeholder="Choose observed validity"
                    options={ [['current', 'Current issuance'], ['renewal_confirmed', 'Current renewal confirmed']] } onChange={change('validity')} />
                <label><span>Verified valid through (if shown)</span><input type="date" value={values.valid_until}
                    onChange={event => change('valid_until')(event.target.value)} /></label>
                <p className="sl-admin-muted sl-admin-wide">A service badge requires a known expiry date. For a renewal, enter the expiry from the official record.</p>
                <p className="sl-admin-muted sl-admin-wide">The qualification title and NC level or competency may appear in discovery. Enter credential names only, without personal identifiers.</p>
            </>}
            {qr && <label className="sl-admin-wide"><span><input type="checkbox" required checked={values.holder_and_issuance_confirmed}
                onChange={event => change('holder_and_issuance_confirmed')(event.target.checked)} /> I compared the holder, specific credential, issuance and applicable validity against the official record.</span></label>}
            <label className="sl-admin-wide"><span>{isMatch ? 'Optional feedback visible to the provider' : 'Explanation visible to the provider'}</span>
                <textarea required={!isMatch} minLength={5} maxLength={1000} rows={3} value={values.note} onChange={event => change('note')(event.target.value)}
                    placeholder="Explain the outcome and next step. Leave out certificate numbers, learner links, and personal identifiers." /></label>
            <div className="sl-admin-wide"><button className="sl-admin-primary" disabled={form.processing || (isMatch && !qr) || (qr && !values.holder_and_issuance_confirmed)}>
                {form.processing ? 'Saving…' : 'Record SkillLink review'}
            </button></div>
        </>}
        {Object.keys(form.errors).length > 0 && <ul role="alert" className="sl-admin-error sl-admin-wide">
            {Object.entries(form.errors).map(([key, error]) => <li key={key}>{error}</li>)}
        </ul>}
    </form>;
}

function Evidence({ item }) {
    const evidence = item.qualification_evidence;
    const evidenceLabel = {
        certificate_qr: 'Certificate QR', record_link: 'Learner record link', unavailable: 'Official record unavailable',
    }[item.evidence_method];
    return <div className="sl-admin-evidence">
        <p>{[item.evidence_method === 'certificate_qr' ? 'Certificate QR · ' + evidence?.source_host : sources[item.registry_source],
            item.registry_checked_on && date(item.registry_checked_on), results[item.registry_result]].filter(Boolean).join(' · ')}</p>
        {evidence?.document_id && <p>Certificate evidence #{evidence.document_id}</p>}
        {evidence?.credential_type && <p>{evidence.credential_type} · {evidence.credential_title} · {evidence.credential_scope}
            {' · '}{evidence.assessment === 'competent' ? 'Competent' : 'Assessment result unavailable'}
            {' · '}{evidence.validity === 'renewal_confirmed' ? 'Renewal confirmed' : 'Current issuance'}
            {evidence.valid_until && ' · Valid through ' + date(evidence.valid_until)}</p>}
        {item.registry_reference && <a href={item.registry_reference} target="_blank" rel="noreferrer">Recorded registry page ↗</a>}
        <p className="sl-admin-note">{item.review_note}</p>
    </div>;
}

function HistoryEntry({ entry }) {
    return <article><div className="sl-admin-section-header">
        <div>{entry.qualification && <Link href={route(queue, { qualification: entry.qualification.id })}>
            #{entry.qualification.id} · {entry.qualification.qualification_title || 'Qualification submission'}</Link>}
            {entry.qualification && <p>{entry.qualification.provider_name}</p>}
            <p className="sl-admin-muted">{entry.reviewer_name || 'Reviewer #' + entry.reviewer_id} · <time dateTime={entry.reviewed_at}>{date(entry.reviewed_at, true)}</time></p>
        </div><Badge definition={outcomes[entry.outcome]} />
    </div><Evidence item={entry} /></article>;
}

function ReviewHistory({ reviews, filters }) {
    return <>
        <PageHeading title="Review History">Browse recorded TESDA registry decisions and reviewer feedback.</PageHeading>
        <section className="sl-admin-card">
            <FilterBar key={JSON.stringify(filters)} path="/admin/reviews" filters={filters} history />
            <p className="sl-admin-muted">{reviews.total} {reviews.total === 1 ? 'decision' : 'decisions'}</p>
            {reviews.data.length ? <ol className="sl-admin-history">{reviews.data.map(entry => <li key={entry.id}><HistoryEntry entry={entry} /></li>)}</ol>
                : <p className="sl-admin-empty">No matching decisions.</p>}
            <Pagination data={reviews} />
        </section>
    </>;
}

function Account({ googleLinked }) {
    const { auth: { user }, errors, flash } = usePage().props;
    return <>
        <PageHeading title="Account">Manage the account used for qualification review.</PageHeading>
        <div className="sl-admin-account">
            <section className="sl-admin-card"><h2>Reviewer profile</h2><dl className="sl-admin-field-list">
                <div><dt>Name</dt><dd>{user.name}</dd></div><div><dt>Email</dt><dd>{user.email}</dd></div>
            </dl><Badge definition={['Designated administrator', 'blue']} />
            </section>
            <section className="sl-admin-card"><h2>Google sign-in</h2><p>{googleLinked ? 'Google sign-in is linked.' : 'Link a verified Google account with the same email.'}</p>
                {errors?.email && <p role="alert" className="sl-admin-notice" data-tone="red">{errors.email}</p>}
                {flash?.message && <p role="status" className="sl-admin-notice" data-tone="green">{flash.message}</p>}
                {!googleLinked && <Link href="/admin/account/google" method="post" as="button" className="sl-admin-button">Link Google sign-in</Link>}
            </section>
        </div>
        <div className="sl-admin-mobile-session sl-admin-actions">
            <Link href="/app" className="sl-admin-button"><FiArrowLeft aria-hidden="true" />Back to SkillLink</Link>
            <Link href="/admin/logout" method="post" as="button" className="sl-admin-button"><FiLogOut aria-hidden="true" />Sign out</Link>
        </div>
    </>;
}

export default function AdminQualifications({ view, ...props }) {
    return <Workspace view={view}>
        <Head title={navigation.find(([id]) => id === view)?.[1] || 'Administrator Workspace'} />
        {view === 'overview' && <Overview {...props} />}
        {view === 'review' && <ReviewQueue {...props} />}
        {view === 'history' && <ReviewHistory {...props} />}
        {view === 'account' && <Account {...props} />}
    </Workspace>;
}
