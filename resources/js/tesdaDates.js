const timeZone = 'Asia/Manila';
const dateOptions = { timeZone, year: 'numeric', month: 'short', day: 'numeric' };
const dateFormatter = new Intl.DateTimeFormat('en-PH', dateOptions);
const timeFormatter = new Intl.DateTimeFormat('en-PH', { ...dateOptions, hour: 'numeric', minute: '2-digit' });

export function philippineDate(value, showTime = false) {
    if (!value) return '—';
    const timestamp = /^\d{4}-\d{2}-\d{2}$/.test(value) ? value + 'T00:00:00+08:00' : value;
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return '—';
    return showTime ? timeFormatter.format(date) + ' PHT' : dateFormatter.format(date);
}
