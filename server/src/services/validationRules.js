/**
 * WEEK 2 — Server-side checks for phase progress and financial records
 * (Manuel Cedric Goco, Leader / Back-end)
 *
 * The API runs these BEFORE anything is saved. Each function returns a list of
 * problems ({ field, message }); an empty list means the data may be saved.
 * They are pure functions (no database calls) so every rule is unit tested in
 * src/tests/validationRules.test.js.
 *
 * zod (routes/schemas.js) checks the SHAPE of a request (types, ranges).
 * These rules check it against the PROJECT'S CURRENT DATA (dates, totals, history).
 */
import { manilaDate } from './citizenReports.js';
import { badRequest } from '../utils/httpError.js';
import { isoDate, phaseDone, phasePoints } from './completion.js';

/** Today in the Philippines (Asia/Manila), not the UTC day: dates typed before 08:00 Manila time are not "the future". */
const today = (now) => manilaDate(now ? new Date(now) : new Date());
const peso = (n) => `₱${Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Maximum total of ADDITIVE variation orders: 10% of the original contract price (RA 9184 IRR, Annex E). */
const VARIATION_ORDER_LIMIT = 0.1;
const additiveVariationOrders = (records) =>
  records.filter((r) => r.record_type === 'variation_order' && Number(r.amount) > 0).reduce((s, r) => s + Number(r.amount), 0);

/** Throw a 400 listing every problem, or do nothing when the list is empty. */
export function assertValid(problems) {
  if (problems.length) throw badRequest(problems[0].message, problems);
}

// ---------------------------------------------------------------------------
// 1. Phase plan (PUT /projects/:id/phases)
// ---------------------------------------------------------------------------
export function checkPhasePlan({ project, phases, existing = [] }) {
  const problems = [];
  const add = (field, message) => problems.push({ field, message });

  // 035: weights are whole points and total 100.
  const totalWeight = phases.reduce((s, p) => s + Number(p.weight || 0), 0);
  if (totalWeight !== 100) add('phases', `Phase weights must total 100 points (currently ${totalWeight}).`);

  const seqs = phases.map((p) => Number(p.sequence_no));
  if (new Set(seqs).size !== seqs.length) add('phases', 'Each phase needs a different sequence number.');

  const names = phases.map((p) => p.name.trim().toLowerCase());
  if (new Set(names).size !== names.length) add('phases', 'Two phases have the same name.');

  const byId = new Map(existing.map((e) => [e.id, e]));
  phases.forEach((p, i) => {
    const f = `phases.${i}`;
    if (p.planned_start && p.planned_end && p.planned_end < p.planned_start) add(`${f}.planned_end`, `"${p.name}" ends before it starts.`);
    if (p.planned_start && project.notice_to_proceed && p.planned_start < project.notice_to_proceed) {
      add(`${f}.planned_start`, `"${p.name}" cannot start before the Notice to Proceed (${project.notice_to_proceed}).`);
    }
    if (p.planned_end && project.target_completion_date && p.planned_end > project.target_completion_date) {
      add(`${f}.planned_end`, `"${p.name}" cannot end after the target completion date (${project.target_completion_date}).`);
    }
    // Points already done stay: a weight below them would erase reported work.
    const old = p.id ? byId.get(p.id) : null;
    if (old && phasePoints(old) > Number(p.weight)) {
      add(`${f}.weight`, `"${p.name}" already has ${phasePoints(old)} points done, so its weight cannot be lower than ${phasePoints(old)}.`);
    }
  });

  // A phase that already has reported work cannot be removed (it would erase progress).
  const keep = new Set(phases.filter((p) => p.id).map((p) => p.id));
  for (const old of existing) {
    if (!keep.has(old.id) && phasePoints(old) > 0) {
      add('phases', `"${old.name}" already has ${phasePoints(old)} points done and cannot be removed.`);
    }
  }
  for (const p of phases) {
    if (p.id && !byId.has(p.id)) add('phases', 'A phase does not belong to this project.');
  }
  return problems;
}

// ---------------------------------------------------------------------------
// 2. Progress update (POST /projects/:id/progress)
// ---------------------------------------------------------------------------
/** 035: every phase whose points change shows its work in 1–3 photos and a short note. */
export const MAX_PHOTOS_PER_PHASE = 3;
export const PHASE_NOTE_MIN = 5;
export const NO_CHANGE_MESSAGE = 'Change the points of at least one phase.';
export const phasePhotosMessage = (name) => `Attach 1 to ${MAX_PHOTOS_PER_PHASE} photos that show the work done in "${name}".`;
export const phaseNoteMessage = (name) => `Say what was finished in "${name}" (at least ${PHASE_NOTE_MIN} characters).`;

/** The points of every phase after a progress update (pure): Map(phase_id → points). Phases not listed keep theirs. */
export function applyProgressUpdate({ phases, update }) {
  const values = new Map(phases.map((p) => [p.id, phasePoints(p)]));
  for (const u of update.phases) if (values.has(u.phase_id) && u.points !== undefined) values.set(u.phase_id, Number(u.points));
  return values;
}

/** The phases whose points change in `update`: [{ phase, from, to, note }] in phase order. */
export function changedPhases({ phases, update }) {
  const listed = new Map(update.phases.map((u) => [u.phase_id, u]));
  const after = applyProgressUpdate({ phases, update });
  return phases
    .filter((p) => after.get(p.id) !== phasePoints(p))
    .map((p) => ({ phase: p, from: phasePoints(p), to: after.get(p.id), note: listed.get(p.id)?.note?.trim() || '' }));
}

/**
 * `photoCounts`: Map(phase_id → number of photos sent for that phase). Photos are only for the
 * phases whose points change, 1–3 each.
 */
export function checkProgressUpdate({ project, phases, lastReportDate = null, update, photoCounts = new Map(), now }) {
  const problems = [];
  const add = (field, message) => problems.push({ field, message });
  const t = today(now);
  const { report_date: reportDate } = update;

  if (!phases.length) add('phases', 'Set up the construction phases before reporting progress.');
  if (reportDate > t) add('report_date', 'The report date cannot be in the future.');
  if (project.notice_to_proceed && reportDate < project.notice_to_proceed) {
    add('report_date', `The report date cannot be earlier than the Notice to Proceed (${project.notice_to_proceed}).`);
  }
  if (lastReportDate && reportDate < lastReportDate) {
    add('report_date', `A later report already exists (${lastReportDate}). Progress reports must be in date order.`);
  }

  const byId = new Map(phases.map((p) => [p.id, p]));
  const seen = new Set();
  const after = applyProgressUpdate({ phases, update });
  const explained = Boolean(update.remarks && update.remarks.trim().length >= 10);

  update.phases.forEach((u, i) => {
    const f = `phases.${i}`;
    const ph = byId.get(u.phase_id);
    if (!ph) return add(`${f}.phase_id`, 'A phase does not belong to this project.');
    if (seen.has(u.phase_id)) return add(`${f}.phase_id`, `"${ph.name}" is listed twice.`);
    seen.add(u.phase_id);

    const weight = Number(ph.weight);
    const before = phasePoints(ph);
    const value = after.get(ph.id);
    if (value > weight) return add(`${f}.points`, `"${ph.name}" has ${weight} points: enter 0 to ${weight}.`);
    if (value !== before) {
      // Points normally only go up; fewer points is a correction and needs a reason.
      if (value < before && !explained) {
        add(`${f}.points`, `"${ph.name}" is lower than the last report (${before} / ${weight}). Explain the correction in the remarks (at least 10 characters).`);
      }
      if ((u.note || '').trim().length < PHASE_NOTE_MIN) add(`${f}.note`, phaseNoteMessage(ph.name));
      const count = photoCounts.get(ph.id) ?? 0;
      if (count < 1 || count > MAX_PHOTOS_PER_PHASE) add(`${f}.photos`, phasePhotosMessage(ph.name));
    }
    if (u.actual_start && u.actual_start > reportDate) add(`${f}.actual_start`, `"${ph.name}" cannot start after the report date.`);
    if (u.actual_start && project.notice_to_proceed && u.actual_start < project.notice_to_proceed) {
      add(`${f}.actual_start`, `"${ph.name}" cannot start before the Notice to Proceed.`);
    }
    if (u.actual_end) {
      if (value < weight) add(`${f}.actual_end`, `"${ph.name}" can only have an actual end date when all its points are done.`);
      if (u.actual_end > reportDate) add(`${f}.actual_end`, `"${ph.name}" cannot end after the report date.`);
      const start = u.actual_start ?? ph.actual_start;
      if (start && u.actual_end < start) add(`${f}.actual_end`, `"${ph.name}" cannot end before it started.`);
    }
  });

  // Photos belong to the phases whose points change.
  const changed = new Set(phases.filter((p) => after.get(p.id) !== phasePoints(p)).map((p) => p.id));
  for (const [phaseId, count] of photoCounts) {
    if (!count) continue;
    const ph = byId.get(phaseId);
    if (!ph) add('photos', 'A photo is for a phase that does not belong to this project.');
    else if (!changed.has(phaseId)) add('photos', `"${ph.name}" did not change: photos are only for phases whose points changed.`);
  }
  if (phases.length && !changed.size && !update.actual_completion_date) add('phases', NO_CHANGE_MESSAGE);

  if (update.actual_completion_date) {
    const allDone = phases.every((p) => after.get(p.id) >= Number(p.weight));
    if (!allDone) add('actual_completion_date', 'The project can only get an actual completion date when every phase has all its points done.');
    if (update.actual_completion_date > t) add('actual_completion_date', 'The actual completion date cannot be in the future.');
    if (project.notice_to_proceed && update.actual_completion_date < project.notice_to_proceed) {
      add('actual_completion_date', 'The actual completion date cannot be earlier than the Notice to Proceed.');
    }
  }
  return problems;
}

// ---------------------------------------------------------------------------
// 3. Financial record (POST /projects/:id/finance)
// ---------------------------------------------------------------------------
export function checkFinancialRecord({ project, records = [], record, now }) {
  const problems = [];
  const add = (field, message) => problems.push({ field, message });
  const sum = (type) => records.filter((r) => r.record_type === type).reduce((s, r) => s + Number(r.amount), 0);
  const amount = Number(record.amount);
  const contract = Number(project.contract_amount || 0);
  const vo = sum('variation_order');
  const revised = contract + vo;
  const disbursed = sum('disbursement');

  if (record.record_date > today(now)) add('record_date', 'The record date cannot be in the future.');

  if (['variation_order', 'obligation', 'disbursement'].includes(record.record_type) && !contract) {
    add('record_type', 'Enter the contract amount on the project first (the contract must be awarded).');
    return problems;
  }

  // Every obligation, disbursement and expense belongs to one construction phase (no "whole project" records for new entries).
  if (['obligation', 'disbursement', 'expense'].includes(record.record_type) && !record.phase_id) {
    add('phase_id', 'Choose the construction phase this amount is for. Whole-project amounts are not accepted.');
  }

  if (record.reference_no) {
    const dup = records.some((r) => r.record_type === record.record_type && r.reference_no && r.reference_no.trim().toLowerCase() === record.reference_no.trim().toLowerCase());
    if (dup) add('reference_no', `Reference no. ${record.reference_no} is already recorded for this project.`);
  }

  switch (record.record_type) {
    case 'disbursement':
      if (project.notice_to_proceed && record.record_date < project.notice_to_proceed) {
        add('record_date', `Payments can only be released on or after the Notice to Proceed (${project.notice_to_proceed}).`);
      }
      if (disbursed + amount > revised + 0.005) {
        add('amount', `Total disbursements would reach ${peso(disbursed + amount)}, above the contract amount of ${peso(revised)}. Remaining balance: ${peso(revised - disbursed)}.`);
      }
      break;
    case 'obligation': {
      const obligated = sum('obligation');
      if (obligated + amount > revised + 0.005) {
        add('amount', `Total obligations would reach ${peso(obligated + amount)}, above the contract amount of ${peso(revised)}.`);
      }
      break;
    }
    case 'variation_order': {
      // RA 9184 IRR Annex E: the 10% cap is on ADDITIVE variation orders; a deductive VO only has to stay above
      // what is disbursed (below). Owner decision, 2026-12-02.
      const additive = additiveVariationOrders(records);
      const limit = contract * VARIATION_ORDER_LIMIT;
      if (amount > 0 && additive + amount > limit + 0.005) {
        add('amount', `Additive variation orders would total ${peso(additive + amount)}, more than 10% of the original contract (${peso(limit)}).`);
      }
      if (revised + amount < disbursed - 0.005) {
        add('amount', `The revised contract amount (${peso(revised + amount)}) cannot be lower than what is already disbursed (${peso(disbursed)}).`);
      }
      if (revised + amount < sum('obligation') - 0.005) {
        add('amount', `The revised contract amount (${peso(revised + amount)}) cannot be lower than the obligated amount (${peso(sum('obligation'))}). Correct the obligation first.`);
      }
      break;
    }
    case 'expense': {
      const expenses = sum('expense');
      if (expenses + amount > Number(project.approved_budget) + 0.005) {
        add('amount', `Total expenses would exceed the approved budget (ABC) of ${peso(project.approved_budget)}.`);
      }
      break;
    }
    default:
      add('record_type', 'Unknown record type.');
  }
  return problems;
}

// ---------------------------------------------------------------------------
// 4. Contract amount / ABC edit (PATCH /projects/:id) — the money rules of a new record still hold afterwards
// ---------------------------------------------------------------------------
/**
 * `contractAmount` / `approvedBudget`: the new values when the edit sends them (undefined otherwise); `current`: the
 * project as it is. Checks: contract ≤ ABC (also when only one of the two is edited), the revised contract not below
 * what is disbursed, and the variation orders within 10% of the (new) original contract.
 */
export function checkContractAmountChange({ contractAmount, approvedBudget, current = {}, records = [] }) {
  if (contractAmount === undefined && approvedBudget === undefined) return [];
  const problems = [];
  const sum = (type) => records.filter((r) => r.record_type === type).reduce((s, r) => s + Number(r.amount), 0);
  const contract = contractAmount !== undefined ? Number(contractAmount || 0) : Number(current.contract_amount || 0);
  const abc = approvedBudget !== undefined ? approvedBudget : current.approved_budget;
  if (abc != null && contract > Number(abc) + 0.005) {
    problems.push({ field: approvedBudget !== undefined ? 'approved_budget' : 'contract_amount', message: 'The contract amount cannot exceed the approved budget (ABC).' });
  }
  if (contractAmount !== undefined) {
    const disbursed = sum('disbursement');
    const revised = contract + sum('variation_order');
    if (disbursed > 0 && revised < disbursed - 0.005) {
      problems.push({ field: 'contract_amount', message: `The contract amount cannot be lowered below what is already disbursed (${peso(disbursed)}).` });
    }
    const obligated = sum('obligation');
    if (obligated > revised + 0.005) {
      problems.push({ field: 'contract_amount', message: `The revised contract amount (${peso(revised)}) cannot be lower than the obligated amount (${peso(obligated)}). Correct the obligation first.` });
    }
    const additive = additiveVariationOrders(records);
    if (additive > 0 && additive > contract * VARIATION_ORDER_LIMIT + 0.005) {
      problems.push({ field: 'contract_amount', message: `The additive variation orders (${peso(additive)}) would be more than 10% of a contract of ${peso(contract)}.` });
    }
  }
  return problems;
}

/**
 * Owner decision (2026-12-02): moving the Notice to Proceed or the target date must not contradict finished work.
 * A completed phase is locked, so its planned dates can no longer move: the NTP may not fall after its planned start
 * and the target may not fall before its planned end. The NTP may not move after the first progress report either.
 * (Unfinished phases may still be re-planned in the phase plan.)
 */
export function checkScheduleChange({ ntp, target, phases = [], firstReportDate = null }) {
  const problems = [];
  for (const p of phases.filter(phaseDone)) {
    if (ntp && p.planned_start && p.planned_start < ntp) {
      problems.push({ field: 'notice_to_proceed', message: `The Notice to Proceed cannot be after the planned start of the completed phase "${p.name}" (${p.planned_start}).` });
    }
    if (target && p.planned_end && p.planned_end > target) {
      problems.push({ field: 'duration_days', message: `The target completion cannot be before the planned end of the completed phase "${p.name}" (${p.planned_end}).` });
    }
  }
  if (ntp && firstReportDate && firstReportDate < ntp) {
    problems.push({ field: 'notice_to_proceed', message: `The Notice to Proceed cannot be after the first progress report (${firstReportDate}).` });
  }
  return problems;
}

/** Deleting a record must not leave the disbursements above the revised contract (removing a positive variation order). */
export function checkRecordDelete({ project, record, records = [] }) {
  if (record.record_type !== 'variation_order') return [];
  const sum = (type) => records.filter((r) => r.record_type === type && r.id !== record.id).reduce((s, r) => s + Number(r.amount), 0);
  const revised = Number(project.contract_amount || 0) + sum('variation_order');
  const disbursed = sum('disbursement');
  if (disbursed > revised + 0.005) {
    return [{ field: 'record', message: `Deleting this variation order would leave ${peso(disbursed)} disbursed against a revised contract of ${peso(revised)}. Record a correction first.` }];
  }
  const obligated = sum('obligation');
  if (obligated > revised + 0.005) {
    return [{ field: 'record', message: `Deleting this variation order would leave ${peso(obligated)} obligated against a revised contract of ${peso(revised)}. Correct the obligation first.` }];
  }
  return [];
}

const COORDINATE_TOLERANCE = 1e-6;

/**
 * True when a coordinate in `patch` differs from the current one by more than 1e-6 degrees.
 * The edit form re-sends unchanged coordinates, and the database stores numeric(9,6),
 * so values (numbers or numeric strings) are compared numerically with a tolerance.
 */
export function isLocationChange(current, patch) {
  return ['latitude', 'longitude'].some((key) => {
    if (patch[key] === undefined || patch[key] === null) return false;
    return Math.abs(Number(patch[key]) - Number(current[key])) > COORDINATE_TOLERANCE;
  });
}
