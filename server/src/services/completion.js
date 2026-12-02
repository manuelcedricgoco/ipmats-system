/**
 * WEEK 2 — Overall project completion (Julina Mae Escabosa, Back-end)
 *
 * 035: a phase's weight is its share of the project in points (whole numbers, the weights total
 * 100) and its progress is the points done ("8 / 15"). Overall completion = Σ points, a whole
 * number: e.g. phases 10/10, 20/20, 10/20, 0/35, 0/15 → 40%.
 *
 * Pure functions (no database calls) so they are easy to unit test.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000; // Asia/Manila is UTC+8 all year (no daylight saving)

/**
 * The calendar day of a value, as a Date at UTC midnight (or null). A 'YYYY-MM-DD' date is that day; a moment in
 * time (a Date, or an ISO timestamp such as captured_at) is its day in the Philippines (Asia/Manila), so "today"
 * before 08:00 Manila time is not yesterday (2026-12-02 review).
 */
export function toDate(value) {
  if (!value) return null;
  if (typeof value === 'string' && value.length === 10) {
    const d = new Date(`${value}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return null;
  const m = new Date(d.getTime() + MANILA_OFFSET_MS);
  return new Date(Date.UTC(m.getUTCFullYear(), m.getUTCMonth(), m.getUTCDate()));
}

export const isoDate = (d) => toDate(d).toISOString().slice(0, 10);

export function addDays(value, days) {
  const d = toDate(value);
  d.setUTCDate(d.getUTCDate() + Number(days || 0));
  return isoDate(d);
}

export const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;
const clamp = (n, min = 0, max = 100) => Math.min(max, Math.max(min, n));

/**
 * Points from a % (how phases were reported before 035; the database does the same,
 * private.points_from_percent): rounded, but a phase below 100% stays below its weight.
 */
export function pointsFromPercent(weight, percent) {
  const w = Number(weight) || 0;
  const pc = Number(percent) || 0;
  if (pc >= 100) return w;
  return Math.max(0, Math.min(Math.round((w * pc) / 100), w - 1));
}

/** A phase's points done: `points`, or (a row without points) from its %. */
export const phasePoints = (phase) => (phase?.points != null ? Number(phase.points) : pointsFromPercent(phase?.weight, phase?.accomplishment));

/** A phase's % from its points (2 decimals, as the database keeps project_phases.accomplishment). */
export const percentFromPoints = (points, weight) => (Number(weight) > 0 ? round2((Number(points) * 100) / Number(weight)) : 0);

/** A phase whose points are all done. */
export const phaseDone = (phase) => Number(phase?.weight) > 0 && phasePoints(phase) >= Number(phase.weight);

/** Overall completion (0–100, whole number): the points done out of the total weight. */
export function computeOverallProgress(phases = []) {
  const totalWeight = phases.reduce((s, p) => s + Number(p.weight || 0), 0);
  if (totalWeight <= 0) return 0;
  const done = phases.reduce((s, p) => s + phasePoints(p), 0);
  return Math.round(clamp((done * 100) / totalWeight));
}

/** Highest overall progress a project shows until the Auditor and PACC have both verified its completion. */
export const UNVERIFIED_PROGRESS_CAP = 99;
export const COMPLETED_AWAITING_LABEL = 'Completed – awaiting verification';
export const COMPLETED_VERIFIED_LABEL = 'Completed – verified';

/**
 * The overall progress that is stored and shown: min(computed, 99) until the completion is
 * verified (projects.completion_verified_at), then the computed value (100); whole numbers. Used wherever
 * projects.overall_progress or progress_updates.overall_progress is written.
 */
export function officialProgress(computed, verifiedAt) {
  const value = Math.round(clamp(Number(computed) || 0));
  return verifiedAt ? value : Math.min(value, UNVERIFIED_PROGRESS_CAP);
}

/** "Completed – verified" / "Completed – awaiting verification" for a Completed project; otherwise null. */
export function completionLabel(project) {
  if (project?.status !== 'completed') return null;
  return project.completion_verified_at ? COMPLETED_VERIFIED_LABEL : COMPLETED_AWAITING_LABEL;
}

/** Planned % for one window [start, end] on `today` (straight line). */
function linearPlanned(start, end, today) {
  const s = toDate(start);
  const e = toDate(end);
  if (!s || !e) return null;
  if (today < s) return 0;
  if (today >= e) return 100;
  return e - s <= 0 ? 100 : ((today - s) / (e - s)) * 100;
}

/** Planned % of one phase on `today` (straight line over its planned window, whole number); null without planned dates. */
export function plannedPhaseProgress(phase, todayInput = new Date()) {
  const v = linearPlanned(phase?.planned_start, phase?.planned_end, toDate(todayInput));
  return v == null ? null : Math.round(clamp(v));
}

/**
 * Where the project should be today according to the plan: each phase's planned
 * window (weighted); without phase dates, a straight line from the Notice to
 * Proceed to the target completion date. A whole number.
 */
export function computePlannedProgress(project, phases = [], todayInput = new Date()) {
  const today = toDate(todayInput);
  const projectLine = linearPlanned(project.notice_to_proceed, project.target_completion_date, today) ?? 0;
  const dated = phases.filter((p) => p.planned_start && p.planned_end);
  const totalWeight = phases.reduce((s, p) => s + Number(p.weight || 0), 0);
  if (dated.length && totalWeight > 0) {
    // every phase counts with its own weight: a phase without planned dates follows the NTP → target line
    // (dividing by the dated phases' weight alone made one finished dated phase look like 100% planned)
    const weighted = phases.reduce((s, p) => {
      const own = p.planned_start && p.planned_end ? linearPlanned(p.planned_start, p.planned_end, today) : projectLine;
      return s + Number(p.weight || 0) * own;
    }, 0);
    return Math.round(clamp(weighted / totalWeight));
  }
  return Math.round(clamp(projectLine));
}

/**
 * Slippage = actual − planned (negative = behind schedule). A Completed project has no slippage
 * (030: awaiting verification it stores 99% against a plan of 100%, which is not "behind").
 */
export const computeSlippage = (actual, planned, status = null) => (status === 'completed' ? 0 : Math.round(Number(actual) - Number(planned)));

/**
 * Points behind schedule from a stored project row: planned_progress − overall_progress
 * (positive = behind), 0 for a Completed project (030). Used wherever slippage is derived from
 * the stored values (dashboard, audit PDF).
 */
export function behindSchedule(row) {
  if (row?.status === 'completed') return 0;
  return Math.round(Number(row?.planned_progress || 0) - Number(row?.overall_progress || 0));
}

/** Default phases per project type, used when setting up a plan. Weights total 100. */
const PHASE_TEMPLATES = {
  road: [['Site Preparation', 10], ['Earthworks', 20], ['Drainage Construction', 20], ['Road Concreting', 35], ['Finishing and Inspection', 15]],
  bridge: [['Mobilization and Site Preparation', 10], ['Substructure (Foundation and Piers)', 30], ['Superstructure (Girders and Deck)', 35], ['Approaches and Slope Protection', 15], ['Finishing and Inspection', 10]],
  flood_control: [['Site Preparation', 10], ['Excavation and Dewatering', 20], ['Revetment / Dike Construction', 45], ['Drainage Outlets', 15], ['Finishing and Inspection', 10]],
  building: [['Site Preparation', 10], ['Foundation', 20], ['Structural Frame', 30], ['Roofing and Masonry', 25], ['Finishing and Inspection', 15]],
  water_supply: [['Site Preparation', 10], ['Source Development', 25], ['Transmission and Distribution Lines', 35], ['Reservoir and Structures', 20], ['Testing and Commissioning', 10]],
  other: [['Site Preparation', 10], ['Main Works', 70], ['Finishing and Inspection', 20]],
};

/** Template phases with planned dates spread over the contract duration by weight. */
export function planFromTemplate(type, ntp, days) {
  const t = PHASE_TEMPLATES[type] || PHASE_TEMPLATES.other;
  let cursor = 0;
  return t.map(([name, weight], i) => {
    const len = Math.max(1, Math.round(((Number(days) || 0) * weight) / 100));
    const start = ntp ? addDays(ntp, cursor) : null;
    cursor += len;
    const end = ntp ? addDays(ntp, i === t.length - 1 ? Number(days) || cursor : cursor) : null;
    return { sequence_no: i + 1, name, weight, planned_start: start, planned_end: end };
  });
}

/** Financial summary of one project from its records (contract + variation orders etc.). */
export function summarizeFinance(project, records = []) {
  const sum = (type) => round2(records.filter((r) => r.record_type === type).reduce((s, r) => s + Number(r.amount), 0));
  const contract = Number(project.contract_amount || 0);
  const variationOrders = sum('variation_order');
  const revised = round2(contract + variationOrders);
  const disbursed = sum('disbursement');
  return {
    approved_budget: Number(project.approved_budget || 0),
    contract_amount: contract,
    variation_orders: variationOrders,
    revised_contract_amount: revised,
    total_obligated: sum('obligation'),
    total_disbursed: disbursed,
    total_expenses: sum('expense'),
    remaining_balance: round2(revised - disbursed),
    // Fund utilization = disbursed ÷ revised contract amount
    utilization_pct: revised > 0 ? round2((disbursed / revised) * 100) : 0,
  };
}

// ---------------------------------------------------------------------------
// WEEK 3 — used by the automatic flag detection (services/flagDetection.js)
// ---------------------------------------------------------------------------
export function daysBetween(from, to) {
  return Math.round((toDate(to) - toDate(from)) / DAY_MS);
}

/**
 * A project counts as Completed only when
 *   1. every construction phase has all its points done (100%),
 *   2. an actual completion date is recorded, and
 *   3. a final (as-built) 360° image is on file.
 */
export function detectCompletion({ project, phases = [], images = [] }) {
  const overallProgress = computeOverallProgress(phases);
  const allPhasesComplete = phases.length > 0 && phases.every(phaseDone);
  const hasCompletionDate = Boolean(project.actual_completion_date);
  const hasFinalImage = images.some((img) => img.is_final);
  const missing = [];
  if (!allPhasesComplete) missing.push('every phase 100% done');
  if (!hasCompletionDate) missing.push('the date the work was actually finished');
  if (!hasFinalImage) missing.push('the final 360° photo');
  return { isCompleted: missing.length === 0, overallProgress, allPhasesComplete, hasCompletionDate, hasFinalImage, missing };
}
