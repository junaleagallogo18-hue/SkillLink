import test from 'node:test';
import assert from 'node:assert/strict';
import { formatManilaSchedule, manilaDateInput } from '../../resources/js/manilaTime.js';

test('booking inputs and displays roll over at Manila midnight', () => {
    assert.equal(manilaDateInput(new Date('2026-12-08T15:59:00Z')), '2026-12-08');
    assert.equal(manilaDateInput(new Date('2026-12-08T16:00:00Z')), '2026-12-09');
    assert.equal(formatManilaSchedule('2026-12-08T16:05:00Z', { month: 'short', day: 'numeric' }), 'Dec 9');
    assert.match(formatManilaSchedule('2026-12-08T16:05:00Z', { hour: 'numeric', minute: '2-digit' }), /12:05.*AM/);
});
