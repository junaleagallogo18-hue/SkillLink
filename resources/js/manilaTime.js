export const manilaTimeZone = 'Asia/Manila';

const manilaDateKey = new Intl.DateTimeFormat('en-US', {
    timeZone: manilaTimeZone, year: 'numeric', month: '2-digit', day: '2-digit',
});

export function manilaDateInput(date = new Date()) {
    const parts = Object.fromEntries(manilaDateKey.formatToParts(date).map(part => [part.type, part.value]));
    return `${parts.year}-${parts.month}-${parts.day}`;
}

export function formatManilaSchedule(timestamp, options = {
    month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit',
}) {
    if (!timestamp) return 'Schedule unavailable';
    const date = new Date(timestamp);
    if (!Number.isFinite(date.getTime())) return 'Schedule unavailable';
    return new Intl.DateTimeFormat('en-US', { ...options, timeZone: manilaTimeZone }).format(date);
}
