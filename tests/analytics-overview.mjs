import assert from 'node:assert/strict';
import { lineChart, groupedBarChart, pieChart, barChart } from '../js/core/charts.js';
import { monthRanges, overviewRate, recommendationContext, knownAnalyticsValues, sampleDataNotice, demandExtremes, monthlyOutcomeRecommendations, fillWeeklyTrend, recommendationAction } from '../js/super-admin/analytics-overview.js';
assert.deepEqual(monthRanges('2024-01-30', '2024-03-02'), [
  { start: '2024-01-30', end: '2024-01-31', label: '2024-01' },
  { start: '2024-02-01', end: '2024-02-29', label: '2024-02' },
  { start: '2024-03-01', end: '2024-03-02', label: '2024-03' }
]);
assert.deepEqual(monthRanges('2026-01-10', '2026-01-10'), [{ start: '2026-01-10', end: '2026-01-10', label: '2026-01' }]);
assert.deepEqual(fillWeeklyTrend('2026-11-04', '2026-11-18', [{ period: '2026-11-02', total: 2 }, { period: '2026-11-16', total: 3 }]), [{ period: '2026-11-02', total: 2 }, { period: '2026-11-09', total: 0 }, { period: '2026-11-16', total: 3 }]);
assert.match(recommendationAction('Machine capacity', ['Window is 91.79% used']), /staffing/);
assert.match(recommendationAction('Machine capacity', ['Window is 20% used']), /less-used/);
assert.match(recommendationAction('Missed appointments', []), /Contact patients/);
assert.equal(recommendationAction('Unknown', []), '');
assert.equal(overviewRate(1, 3), 33.3);
assert.equal(overviewRate(0, 0), null);
assert.match(barChart({ labels: ['Morning'], values: [91.79], showValues: true, valueSuffix: '%' }), /91\.79%/);
assert.match(pieChart({ items: [{ label: 'Completed', value: 2 }, { label: 'Missed', value: 1 }] }), /66\.7%/);
assert.equal(pieChart({ items: [{ label: 'Missed', value: 0 }] }), '');
assert.match(groupedBarChart({ labels: ['Monday'], series: [{ name: 'Occupied', values: [4], color: '#137c88' }, { name: 'Unoccupied', values: [2], color: '#a4cdd0' }] }), /Monday · Occupied: 4/);
assert.equal(groupedBarChart({ labels: [], series: [] }), '');
assert.match(lineChart({ labels: ['2026-11'], series: [{ name: 'Requests', values: [12] }] }), /<circle cx=/, 'Single-point charts remain visible');
const context = recommendationContext({ attendance: { counts: { attended: 6, missed: 2, cancelled: 2, scheduled_not_recorded: 3 } }, machines: {}, demand: {}, trends: {} });
assert.deepEqual(context.missing, []);
assert.deepEqual(context.attendance, { recorded: 10, missedRate: 25, cancellationRate: 20, unrecorded: 3 });
assert.equal(recommendationContext({ attendance: { counts: { attended: 0, missed: 0, cancelled: 0 } } }).attendance.missedRate, null);
assert.deepEqual(recommendationContext({ attendance: { thresholds: { min_recorded_outcomes: 10, missed_rate_pct: 15, cancel_rate_pct: 20 } } }).thresholds, { minimum: 10, missed: 15, cancellation: 20 });
assert.deepEqual(recommendationContext({}).missing, ['Attendance', 'Machine capacity', 'Demand', 'Appointment trends']);
assert.equal(recommendationContext({ attendance: { counts: { attended: 1 } } }).attendance, null);
assert.deepEqual(knownAnalyticsValues([{ age_group: '18-39', sex: 'Not recorded' }, { age_group: 'Not recorded', sex: 'Female' }], 'age_group'), [{ age_group: '18-39', sex: 'Not recorded' }]);
assert.deepEqual(knownAnalyticsValues([{ municipality: null }, { municipality: '' }, { municipality: 'Ibaan' }], 'municipality'), [{ municipality: 'Ibaan' }]);
assert.match(sampleDataNotice(false), /fictional sample/);
assert.match(sampleDataNotice(true), /does not represent actual clinic activity/);
const months = [
  { start: '2026-09-15', end: '2026-09-30', label: '2026-09', total: 99 },
  { start: '2026-10-01', end: '2026-10-31', label: '2026-10', total: 10 },
  { start: '2026-11-01', end: '2026-11-30', label: '2026-11', total: 3 },
  { start: '2026-12-01', end: '2026-12-31', label: '2026-12', total: 3 }
];
assert.deepEqual(demandExtremes(months), { high: ['2026-10'], highCount: 10, low: ['2026-11', '2026-12'], lowCount: 3, fullMonths: 3, excludedPartial: 1 });
assert.equal(demandExtremes([months[0]]), null);
assert.equal(demandExtremes([...months, { total: null }]), null);
assert.equal(demandExtremes([{ start: '2026-02-01', end: '2026-02-28', label: '2026-02', total: 0 }]), null);
assert.equal(demandExtremes([{ start: '2026-02-01', end: '2026-02-28', label: '2026-02', total: 0 }, { start: '2026-03-01', end: '2026-03-31', label: '2026-03', total: 3 }]).lowCount, 0);
const rules = { minimum: 10, missed: 15, cancellation: 20 };
const alerts = monthlyOutcomeRecommendations([{ start: '2026-10-01', end: '2026-10-31', counts: { attended: 6, missed: 2, cancelled: 2 } }], rules);
assert.equal(alerts.length, 2);
assert.match(alerts[0].message, /2 missed out of 8/);
assert.match(alerts[1].message, /2 cancelled out of 10/);
assert.deepEqual(monthlyOutcomeRecommendations([{ counts: { attended: 2, missed: 1, cancelled: 1 } }], rules), []);
assert.deepEqual(monthlyOutcomeRecommendations([{ counts: null }], rules), []);
assert.deepEqual(monthlyOutcomeRecommendations([{ counts: { attended: 6, missed: 2, cancelled: 2 } }], null), []);
console.log('Analytics overview checks passed.');
