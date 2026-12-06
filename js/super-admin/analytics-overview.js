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
