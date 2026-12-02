import React, { useId } from 'react';
import { Head, Link, useForm, usePage } from '@inertiajs/react';
import { FiArrowLeft, FiClipboard, FiClock, FiGrid, FiLogOut, FiSearch, FiUser } from 'react-icons/fi';
import SkillLinkLogo from '../Components/SkillLinkLogo';
import UserAvatar from '../Components/UserAvatar';
import './AdminQualifications.css';

const queue = '/admin/qualifications';
const registry = 'https://www.tesda.gov.ph/About/TESDA/31';
const navigation = [
    ['overview', 'Overview', '/admin', FiGrid],
    ['review', 'Qualification Review', queue, FiClipboard],
    ['history', 'Review History', '/admin/reviews', FiClock],
    ['account', 'Account', '/admin/account', FiUser],
];
const screening = {
    uploaded: ['Uploaded', 'blue'], processing: ['Processing', 'blue'],
    screening_complete: ['Screening complete', 'green'],
    needs_clarification: ['Needs clarification', 'amber'], processing_failed: ['Screening failed', 'red'],
};
const outcomes = {
    pending: ['Awaiting review', 'blue'], follow_up: ['Follow-up needed', 'amber'],
    registry_match: ['Registry match', 'green'], unconfirmed: ['Unconfirmed', 'red'],
};
const sources = { '2017_onward': '2017 onward', '2016_earlier': '2016 and earlier' };
const results = {
    match_found: 'Matching registry entry observed', no_match: 'No matching entry found',
    unavailable: 'Registry unavailable', expired: 'Entry indicates expiry', needs_follow_up: 'Lookup needs follow-up',
};
const compatible = {
    registry_match: ['match_found'], unconfirmed: ['no_match', 'unavailable'], follow_up: ['expired', 'needs_follow_up'],
};
const fields = {
    document_type: 'Document type', holder_name: 'Holder name', certificate_number: 'Certificate number',
    qualification_title: 'Qualification', nc_level: 'NC level', issue_date: 'Issue date',
    expiry_date: 'Expiry date', issuing_office: 'Issuing office',
};

function route(path, values = {}) {
    const search = new URLSearchParams();
    Object.entries(values).forEach(([key, value]) => { if (value !== '' && value != null) search.set(key, value); });
    return search.size ? path + '?' + search : path;
}

function date(value) {
    return value ? new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : '—';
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
        : { screening: filters.screening || '', review: filters.review || '' }) });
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
        <option value="">{placeholder}</option>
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
                    <QualificationDetail key={selected.id} item={selected} /></> : <p className="sl-admin-card sl-admin-empty">Select a submission to review.</p>}
            </section>
        </div>
    </>;
}

function QualificationDetail({ item }) {
    const { flash } = usePage().props;
    const preview = queue + '/' + item.id + '/image';
    const [previewFailed, setPreviewFailed] = React.useState(false);
    return <>
        <section className="sl-admin-card">
            <div className="sl-admin-section-header"><div><p className="sl-admin-muted">Submission #{item.id} · {date(item.created_at)}</p>
                <h2>{item.qualification_title || 'Qualification submission'}</h2><p>{item.provider_name}</p></div>
                <div className="sl-admin-badges"><Badge definition={screening[item.processing_status]} /><Badge definition={outcomes[item.verification_status]} /></div>
            </div>
            <div className="sl-admin-inspection">
                <div><h3>Private certificate</h3>
                    {item.image_available && !previewFailed ? <>
                        <img className="sl-admin-certificate" src={preview} alt={'Private certificate for submission #' + item.id} onError={() => setPreviewFailed(true)} />
                        <a href={preview} target="_blank" rel="noreferrer">Open full-size image ↗</a>
                    </> : <p className="sl-admin-empty">{item.image_removed_at ? 'Image removed. Review history remains available.' : 'The private image is currently unavailable.'}</p>}
                </div>
                <div><h3>AI transcription</h3><p className="sl-admin-muted">Compare these fields with the original. AI screening makes no registry decision.</p>
                    <dl className="sl-admin-field-list">{Object.entries(fields).map(([key, label]) => <div key={key}><dt>{label}</dt>
                        <dd>{item.extracted_details?.[key] || 'Not extracted'}</dd></div>)}</dl>
                </div>
            </div>
            {item.issues?.length > 0 && <div className="sl-admin-notice" data-tone="amber"><h3>Identified inconsistencies and gaps</h3>
                <ul>{item.issues.map(issue => <li key={issue}>{issue}</li>)}</ul></div>}
            {item.failure_reason && <p className="sl-admin-notice" data-tone="red">{item.failure_reason}</p>}
        </section>
        <section className="sl-admin-card">
            <div className="sl-admin-section-header"><h2>Administrator decision</h2><a href={registry} target="_blank" rel="noreferrer">Open TESDA registry ↗</a></div>
            <p className="sl-admin-muted">Check the official registry yourself. This records the SkillLink lookup outcome.</p>
            {flash?.message && <p role="status" className="sl-admin-notice" data-tone="green">{flash.message}</p>}
            {item.reviewed_at && <div className="sl-admin-notice" data-tone={outcomes[item.verification_status]?.[1]}>
                <h3>Latest decision · {date(item.reviewed_at)}</h3><Evidence item={item} />
            </div>}
            <DecisionForm key={item.verification_status} item={item} />
        </section>
        <section className="sl-admin-card"><h2>Review history</h2>
            {item.review_history.length ? <ol className="sl-admin-history">{item.review_history.map(entry => <li key={entry.id}><HistoryEntry entry={entry} /></li>)}</ol>
                : <p className="sl-admin-empty">No decisions have been recorded for this submission.</p>}
        </section>
    </>;
}

function DecisionForm({ item }) {
    const form = useForm({ status: '', registry_source: '', registry_reference: '', registry_checked_on: '', registry_result: '', note: '' });
    const allowed = item.verification_status === 'pending'
        ? ['registry_match', 'unconfirmed', 'follow_up']
        : item.verification_status === 'follow_up' ? ['registry_match', 'unconfirmed'] : [];
    if (item.own_submission) return <p className="sl-admin-notice" data-tone="amber">Another designated administrator must review your own submission.</p>;
    if (!allowed.length) return <p className="sl-admin-muted">This submission has a final decision.</p>;
    if (item.processing_status === 'processing') return <p className="sl-admin-notice" data-tone="blue">Wait for screening to finish before recording a decision.</p>;

    const values = form.data;
    return <form className="sl-admin-decision" onSubmit={event => {
        event.preventDefault();
        form.post(queue + '/' + item.id + '/review', { preserveScroll: true, onSuccess: () => form.reset() });
    }}>
        <Select label="Manual registry outcome" value={values.status} required placeholder="Choose an outcome"
            options={allowed.map(id => [id, outcomes[id][0]])} error={form.errors.status}
            onChange={value => form.setData({ ...values, status: value, registry_result: '' })} />
        <Select label="TESDA registry section checked" value={values.registry_source} required placeholder="Choose registry section"
            options={Object.entries(sources)} error={form.errors.registry_source} onChange={value => form.setData('registry_source', value)} />
        <label><span>Official TESDA registry page URL</span><input type="url" required maxLength={500} value={values.registry_reference}
            placeholder="https://www.tesda.gov.ph/…" onChange={event => form.setData('registry_reference', event.target.value)} />
            {form.errors.registry_reference && <small className="sl-admin-error">{form.errors.registry_reference}</small>}</label>
        <label><span>Date checked</span><input type="date" required value={values.registry_checked_on}
            onChange={event => form.setData('registry_checked_on', event.target.value)} />
            {form.errors.registry_checked_on && <small className="sl-admin-error">{form.errors.registry_checked_on}</small>}</label>
        <Select label="Observed registry result" value={values.registry_result} required placeholder="Choose observed result"
            options={(compatible[values.status] || []).map(id => [id, results[id]])} error={form.errors.registry_result}
            onChange={value => form.setData('registry_result', value)} />
        <label className="sl-admin-wide"><span>Feedback visible to the provider</span>
            <textarea required minLength={5} maxLength={1000} rows={3} value={values.note} onChange={event => form.setData('note', event.target.value)}
                placeholder="Explain the outcome and any next step. Leave out certificate numbers and personal identifiers." />
            {form.errors.note && <small className="sl-admin-error">{form.errors.note}</small>}</label>
        <div className="sl-admin-wide"><button className="sl-admin-primary"
            disabled={form.processing || !Object.values(values).every(Boolean) || values.note.trim().length < 5}>
            {form.processing ? 'Saving…' : 'Record SkillLink review'}
        </button></div>
    </form>;
}

function Evidence({ item }) {
    return <div className="sl-admin-evidence">
        <p>{sources[item.registry_source]} · {item.registry_checked_on} · {results[item.registry_result]}</p>
        {item.registry_reference && <a href={item.registry_reference} target="_blank" rel="noreferrer">Recorded registry page ↗</a>}
        <p className="sl-admin-note">{item.review_note}</p>
    </div>;
}

function HistoryEntry({ entry }) {
    return <article><div className="sl-admin-section-header">
        <div>{entry.qualification && <Link href={route(queue, { qualification: entry.qualification.id })}>
            #{entry.qualification.id} · {entry.qualification.qualification_title || 'Qualification submission'}</Link>}
            {entry.qualification && <p>{entry.qualification.provider_name}</p>}
            <p className="sl-admin-muted">{entry.reviewer_name || 'Reviewer #' + entry.reviewer_id} · <time dateTime={entry.reviewed_at}>{date(entry.reviewed_at)}</time></p>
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
