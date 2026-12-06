import { addDays, parseISODate } from '../core/dom.js';
import { WEEKDAY_NAMES } from '../core/forms.js';

// Date preview only: the server still checks conflicts and capacity.
export function recurringPreviewDates(start, end, days, today) {
  const valid = (value) => /^\d{4}-\d{2}-\d{2}$/.test(value || '') && !Number.isNaN(parseISODate(value).getTime()) && parseISODate(value).toISOString().slice(0, 10) === value;
  if (![start, end, today].every(valid) || start < today || end < start || end > addDays(today, 28)) return [];
  const selected = new Set(days || []);
  const dates = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const weekday = parseISODate(date).getUTCDay() || 7;
    if (selected.has(WEEKDAY_NAMES[weekday])) dates.push(date);
  }
  return dates;
}

