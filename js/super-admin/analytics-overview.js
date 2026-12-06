// Inclusive month segments, including partial first and last months.
export function monthRanges(start, end) {
  const ranges = [];
  let cursor = start;
  while (cursor <= end) {
    const [year, month] = cursor.split('-').map(Number);
    const last = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    const to = last < end ? last : end;
    ranges.push({ start: cursor, end: to, label: cursor.slice(0, 7) });
    cursor = new Date(Date.parse(`${to}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  }
  return ranges;
}

export function overviewRate(numerator, denominator) {
  return denominator > 0 ? Math.round(numerator / denominator * 1000) / 10 : null;
}

// Summarize only values the analytics service actually supplied.
export function recommendationContext(data = {}) {
  const sources = [
    ['attendance', 'Attendance'], ['machines', 'Machine capacity'],
    ['demand', 'Demand'], ['trends', 'Appointment trends']
  ];
  const missing = sources.filter(([key]) => !data[key]).map(([, label]) => label);
  const counts = data.attendance?.counts;
  const validCounts = counts && ['attended', 'missed', 'cancelled'].every((key) =>
    counts[key] !== null && counts[key] !== undefined && Number.isFinite(Number(counts[key])) && Number(counts[key]) >= 0);
  let attendance = null;
  if (validCounts) {
    const attended = Number(counts.attended), missed = Number(counts.missed), cancelled = Number(counts.cancelled);
    attendance = { recorded: attended + missed + cancelled, missedRate: overviewRate(missed, attended + missed),
      cancellationRate: overviewRate(cancelled, attended + missed + cancelled),
      unrecorded: Number(counts.scheduled_not_recorded || 0) + Number(counts.attended_without_session || 0) };
  }
  const t = data.attendance?.thresholds;
  const thresholds = t && [t.min_recorded_outcomes, t.missed_rate_pct, t.cancel_rate_pct].every((v) => v !== null && v !== undefined && Number.isFinite(Number(v)))
    ? { minimum: Number(t.min_recorded_outcomes), missed: Number(t.missed_rate_pct), cancellation: Number(t.cancel_rate_pct) } : null;
  return { missing, attendance, thresholds };
}

// Missing values remain in the source data but are not plotted as categories.
export function knownAnalyticsValues(rows, field) {
  return (rows || []).filter((row) => {
    const value = row?.[field];
    return value != null && String(value).trim() !== '' && String(value).trim().toLowerCase() !== 'not recorded';
  });
}

export function sampleDataNotice(isDemo) {
  return isDemo
    ? 'Preview data includes fictional sample records and may include other demo records. It does not represent actual clinic activity.'
    : 'Results may include fictional sample patients, appointments and sessions alongside real records. Do not treat these figures or recommendations as a measure of actual clinic activity.';
}

// Months include zero-volume periods; never rank partial or unavailable data as a full month.
export function demandExtremes(rows = []) {
  if (!rows.length || rows.some((row) => row.total == null || !Number.isFinite(Number(row.total)) || Number(row.total) < 0)) return null;
  const full = rows.filter((row) => {
    if (!row.start || !row.end) return false;
    const [year, month] = row.start.split('-').map(Number);
    const lastDay = new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
    return row.start.endsWith('-01') && row.end === lastDay;
  });
  if (!full.length) return null;
  const max = Math.max(...full.map((r) => Number(r.total)));
  const min = Math.min(...full.map((r) => Number(r.total)));
  if (max === 0) return null;
  return { high: full.filter((r) => Number(r.total) === max).map((r) => r.label), highCount: max,
    low: full.filter((r) => Number(r.total) === min).map((r) => r.label), lowCount: min,
    fullMonths: full.length, excludedPartial: rows.length - full.length };
}

// Apply the same attendance thresholds used by the analytics service to each month.
export function monthlyOutcomeRecommendations(rows = [], thresholds) {
  if (!thresholds || !['minimum', 'missed', 'cancellation'].every((key) => Number.isFinite(thresholds[key]))) return [];
  const recommendations = [];
  for (const row of rows) {
    const c = row.counts;
    if (!c || !['attended', 'missed', 'cancelled'].every((key) => c[key] != null && Number.isFinite(Number(c[key])) && Number(c[key]) >= 0)) continue;
    const attended = Number(c.attended), missed = Number(c.missed), cancelled = Number(c.cancelled);
    const recorded = attended + missed + cancelled;
    if (recorded < thresholds.minimum) continue;
    const missedRate = attended + missed > 0 ? Number((missed / (attended + missed) * 100).toFixed(2)) : null;
    const cancellationRate = recorded > 0 ? Number((cancelled / recorded * 100).toFixed(2)) : null;
    const period = `${row.start} to ${row.end}`;
    if (missedRate != null && missedRate >= thresholds.missed) recommendations.push({ severity: 'warning', area: 'Missed appointments', message: `${period}: ${missed} missed out of ${attended + missed} attended or missed appointments (${missedRate}%). Review the affected scheduling period and follow-up procedures.` });
    if (cancellationRate != null && cancellationRate >= thresholds.cancellation) recommendations.push({ severity: 'warning', area: 'Cancellations', message: `${period}: ${cancelled} cancelled out of ${recorded} recorded outcomes (${cancellationRate}%). Review the affected scheduling period and cancellation reasons.` });
  }
  return recommendations;
}
