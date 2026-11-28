/**
 * Geometry of the PDF charts (pure functions, no pdfkit): donut segments and arc paths, bar
 * lengths, stacked-bar widths, axis scales, short peso labels and label truncation.
 * Every function returns finite numbers for zero totals, missing values and text, so a report with
 * no data never draws NaN. The drawing itself is in pdfLayout.js.
 */

export const TAU = Math.PI * 2;
const EPS = 1e-9;

/** A finite number, else 0. */
export const num = (v) => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};

/** part / whole × 100, 0 when the whole is 0 or missing. */
export const percentOf = (part, whole) => (num(whole) > 0 ? (num(part) / num(whole)) * 100 : 0);

/**
 * Donut segments: items [{ key, value, ... }] → { total, segments: [{ ...item, value, fraction, start, end }] }.
 * Angles in radians, clockwise from `start` (the top by default). Values that are 0, negative or
 * not numbers get no segment; with a total of 0 there are no segments.
 */
export function donutSegments(items = [], { start = -Math.PI / 2 } = {}) {
  const kept = items.map((it) => ({ ...it, value: Math.max(0, num(it.value)) })).filter((it) => it.value > 0);
  const total = kept.reduce((s, it) => s + it.value, 0);
  if (total <= 0) return { total: 0, segments: [] };
  let a = start;
  const segments = kept.map((it) => {
    const fraction = it.value / total;
    const seg = { ...it, fraction, start: a, end: a + fraction * TAU };
    a = seg.end;
    return seg;
  });
  return { total, segments };
}

const pt = (cx, cy, r, a) => `${(cx + r * Math.cos(a)).toFixed(3)} ${(cy + r * Math.sin(a)).toFixed(3)}`;

/**
 * SVG path of a ring segment (outer radius r, inner radius r0) from angle a0 to a1, for doc.path().
 * A full ring is drawn as two halves (an SVG arc cannot start and end at the same point).
 * An empty or invalid arc gives ''.
 */
export function arcPath(cx, cy, r, r0, a0, a1) {
  const vals = [cx, cy, r, r0, a0, a1];
  if (!vals.every(Number.isFinite) || r <= 0 || a1 - a0 <= EPS) return '';
  const sweep = Math.min(a1 - a0, TAU);
  if (sweep >= TAU - 1e-6) {
    const mid = a0 + Math.PI;
    return [
      `M ${pt(cx, cy, r, a0)}`,
      `A ${r} ${r} 0 0 1 ${pt(cx, cy, r, mid)}`,
      `A ${r} ${r} 0 0 1 ${pt(cx, cy, r, a0)}`,
      `M ${pt(cx, cy, r0, a0)}`,
      `A ${r0} ${r0} 0 0 0 ${pt(cx, cy, r0, mid)}`,
      `A ${r0} ${r0} 0 0 0 ${pt(cx, cy, r0, a0)}`,
      'Z',
    ].join(' ');
  }
  const end = a0 + sweep;
  const large = sweep > Math.PI ? 1 : 0;
  return [
    `M ${pt(cx, cy, r, a0)}`,
    `A ${r} ${r} 0 ${large} 1 ${pt(cx, cy, r, end)}`,
    `L ${pt(cx, cy, r0, end)}`,
    `A ${r0} ${r0} 0 ${large} 0 ${pt(cx, cy, r0, a0)}`,
    'Z',
  ].join(' ');
}

/** Length of a bar for `value` on a track of `width` that ends at `max`: 0 for bad input, never past the track. */
export function barLength(value, max, width) {
  const v = Number(value);
  const m = Number(max);
  const w = Number(width);
  if (![v, m, w].every(Number.isFinite) || m <= 0 || w <= 0 || v <= 0) return 0;
  return Math.min(w, (v / m) * w);
}

/**
 * Widths of the segments of a stacked bar: the bar is (Σ values ÷ total) of `length`, with a gap
 * between drawn segments. Zero values get width 0 and no gap.
 */
export function stackWidths(values, total, length, gap = 2) {
  const vs = values.map((v) => Math.max(0, num(v)));
  const sum = vs.reduce((s, v) => s + v, 0);
  const t = num(total);
  if (sum <= 0 || t <= 0 || num(length) <= 0) return vs.map(() => 0);
  const drawn = vs.filter((v) => v > 0).length;
  const bar = Math.min(1, sum / t) * length;
  const room = Math.max(0, bar - gap * (drawn - 1));
  return vs.map((v) => (v > 0 ? (v / sum) * room : 0));
}

/** Axis scale from 0: a "nice" maximum (1, 2, 2.5, 5 or 10 × 10ⁿ) at or above `maxValue`, and `count` equal steps. */
export function niceScale(maxValue, count = 4) {
  const m = num(maxValue);
  if (m <= 0) return { max: 1, step: 1 / count, ticks: Array.from({ length: count + 1 }, (_, i) => i / count) };
  const raw = m / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((f) => f * mag).find((s) => s * count >= m - EPS) ?? 10 * mag;
  return { max: step * count, step, ticks: Array.from({ length: count + 1 }, (_, i) => step * i) };
}

/** "PHP 1.25M" for chart labels (tables keep the full amount). */
export function shortPeso(n) {
  const v = num(n);
  const a = Math.abs(v);
  const trim = (x) => String(Number(x.toFixed(2)));
  if (a >= 1e9) return `PHP ${trim(v / 1e9)}B`;
  if (a >= 1e6) return `PHP ${trim(v / 1e6)}M`;
  if (a >= 1e4) return `PHP ${trim(v / 1e3)}K`;
  return `PHP ${trim(v)}`;
}

/** `text` cut to fit `maxWidth` (measured with `measure(text)`), ending in "…"; '' when not even "…" fits. */
export function truncateText(text, maxWidth, measure) {
  const s = String(text ?? '');
  if (!s || measure(s) <= maxWidth) return s;
  if (measure('…') > maxWidth) return '';
  let lo = 0;
  let hi = s.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(`${s.slice(0, mid).trimEnd()}…`) <= maxWidth) lo = mid;
    else hi = mid - 1;
  }
  return `${s.slice(0, lo).trimEnd()}…`;
}

/** The `n` rows with the largest key (missing keys count as 0). */
export const topBy = (rows, key, n) => [...rows].sort((a, b) => num(key(b)) - num(key(a))).slice(0, n);

/** Projects per municipality and flag: [{ label, green, yellow, red, none, total }], most projects first. */
export function flagsByMunicipality(projects = []) {
  const m = new Map();
  for (const p of projects) {
    const label = p.municipality_name || 'Not set';
    const row = m.get(label) ?? { label, green: 0, yellow: 0, red: 0, none: 0, total: 0 };
    const f = ['green', 'yellow', 'red'].includes(p.current_flag) ? p.current_flag : 'none';
    row[f] += 1;
    row.total += 1;
    m.set(label, row);
  }
  return [...m.values()].sort((a, b) => b.total - a.total || b.red - a.red || a.label.localeCompare(b.label));
}
