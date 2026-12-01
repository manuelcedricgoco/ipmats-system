/**
 * Worked example for the "How is this computed?" panel of the phase plan: the same numbers the Phases & progress
 * table and the server use (planned points = weight × elapsed share of the planned window, rounded).
 */

const DAY = 86400000;
const toDay = (iso) => new Date(`${iso}T00:00:00Z`).getTime();

/** Share of a planned window passed on `today` (0 before the start, 1 from the end; a 0-day window is 1 once started). */
function windowShare(start, end, today) {
  const s = toDay(start);
  const e = toDay(end);
  const t = toDay(today);
  if (t < s) return 0;
  if (t >= e) return 1;
  return (t - s) / (e - s);
}

/**
 * @param {{ name: string, weight: number|string, points?: number, planned_start?: string, planned_end?: string }[]} rows
 * @param {{ contractAmount?: number|null, today: string, ntp?: string|null, target?: string|null }} opts  dates as YYYY-MM-DD
 * @returns {{ example: null | { name, weight, start, end, elapsedDays, totalDays, plannedPoints, pesoShare }, totals: { weight, points, planned, behind } }}
 */
export function planFormulaExample(rows = [], { contractAmount = null, today, ntp = null, target = null }) {
  const dated = rows.filter((r) => r.planned_start && r.planned_end);
  const weight = rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);
  const points = rows.reduce((s, r) => s + (Number(r.points) || 0), 0);
  // a phase without planned dates follows the NTP → target line (as the server's computePlannedProgress)
  const projectShare = ntp && target ? windowShare(ntp, target, today) : 0;
  const planned = Math.round(
    rows.reduce((s, r) => s + (Number(r.weight) || 0) * (r.planned_start && r.planned_end ? windowShare(r.planned_start, r.planned_end, today) : projectShare), 0),
  );
  const totals = { weight, points, planned, behind: planned - points };

  const t = toDay(today);
  const pick =
    dated.find((r) => toDay(r.planned_start) <= t && t < toDay(r.planned_end)) ||
    dated.find((r) => toDay(r.planned_start) > t) ||
    dated[dated.length - 1];
  if (!pick) return { example: null, totals };

  const w = Number(pick.weight) || 0;
  const totalDays = Math.max(0, Math.round((toDay(pick.planned_end) - toDay(pick.planned_start)) / DAY));
  const elapsedDays = Math.min(totalDays, Math.max(0, Math.round((t - toDay(pick.planned_start)) / DAY)));
  const amount = Number(contractAmount);
  return {
    example: {
      name: pick.name,
      weight: w,
      start: pick.planned_start,
      end: pick.planned_end,
      elapsedDays,
      totalDays,
      plannedPoints: Math.round(w * windowShare(pick.planned_start, pick.planned_end, today)),
      pesoShare: contractAmount != null && Number.isFinite(amount) && amount > 0 ? Math.round((amount * w) / 100 * 100) / 100 : null,
    },
    totals,
  };
}
