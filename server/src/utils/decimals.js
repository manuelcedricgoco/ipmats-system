/**
 * True when `value` has at most `places` decimal places. Compared after rounding: `32.3 * 1000` is
 * 32299.999999999996 in floating point, so `Number.isInteger(v * 1000)` wrongly refused ordinary values.
 */
export function atMostDecimals(value, places) {
  const scaled = Number(value) * 10 ** places;
  return Number.isFinite(scaled) && Math.abs(scaled - Math.round(scaled)) < 1e-6;
}
