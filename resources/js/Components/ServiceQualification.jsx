import React from 'react';

const badges = {
    reviewed: ['TESDA Qualification Reviewed', 'border-green-200 bg-green-50 text-green-900'],
    pending: ['TESDA Review Pending', 'border-amber-200 bg-amber-50 text-amber-950'],
    none: ['No Reviewed Qualification', 'border-slate-300 bg-slate-100 text-slate-700'],
};

export function ServiceQualificationBadge({ status, titles = [] }) {
    const [label, color] = badges[status] ?? badges.none;
    return <span className={'inline-grid max-w-full gap-0.5 break-words rounded-lg border px-2 py-1 text-xs ' + color}>
        <strong>{label}</strong>
        {status === 'reviewed' && titles.length > 0 && <span>{titles.join(' · ')}</span>}
    </span>;
}

export function ServiceQualificationFilter({ value, onChange }) {
    return <label className="grid min-w-0 gap-1 text-sm font-semibold">
        Qualification status
        <select value={value} onChange={event => onChange(event.target.value)}
            className="min-w-0 rounded-lg border border-[#D0D9E5] bg-white px-3 py-2.5 text-[#172335]">
            <option value="all">All providers</option>
            <option value="reviewed">Qualification Reviewed</option>
            <option value="pending">Review Pending</option>
            <option value="none">No Reviewed Qualification</option>
        </select>
    </label>;
}
