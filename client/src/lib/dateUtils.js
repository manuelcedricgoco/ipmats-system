/** 'YYYY-MM-DD' → local Date (no timezone shift), or null. */
export function parseIsoDate(value) {
  if (!value || !/^\d{4}-\d{2}-\d{2}/.test(value)) return null;
  const [y, m, d] = value.slice(0, 10).split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Local Date → 'YYYY-MM-DD'. */
export function toIsoDate(date) {
  if (!date) return '';
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatDisplayDate(date) {
  return date ? date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
}

/** Months since year 0 — compares two dates by month, ignoring the day. */
export function monthIndex(date) {
  return date.getFullYear() * 12 + date.getMonth();
}

/** Is `month` (0–11) of `year` inside the [start, end] month range? */
export function monthInRange(year, month, start, end) {
  const i = year * 12 + month;
  return i >= monthIndex(start) && i <= monthIndex(end);
}

/** First day of `date`'s month, moved inside [start, end] if it falls outside. */
export function clampMonth(date, start, end) {
  const i = Math.min(Math.max(monthIndex(date), monthIndex(start)), monthIndex(end));
  return new Date(Math.floor(i / 12), i % 12, 1);
}

/** Every year from `start`'s to `end`'s, ascending. */
export function yearsBetween(start, end) {
  const from = start.getFullYear();
  return Array.from({ length: Math.max(0, end.getFullYear() - from + 1) }, (_, i) => from + i);
}
