import assert from 'node:assert/strict';
import { monthRanges, overviewRate } from '../js/super-admin/analytics-overview.js';
assert.deepEqual(monthRanges('2024-01-30', '2024-03-02'), [
  { start: '2024-01-30', end: '2024-01-31', label: '2024-01' },
  { start: '2024-02-01', end: '2024-02-29', label: '2024-02' },
  { start: '2024-03-01', end: '2024-03-02', label: '2024-03' }
]);
assert.deepEqual(monthRanges('2026-01-10', '2026-01-10'), [{ start: '2026-01-10', end: '2026-01-10', label: '2026-01' }]);
assert.equal(overviewRate(1, 3), 33.3);
assert.equal(overviewRate(0, 0), null);
console.log('Analytics overview checks passed.');
