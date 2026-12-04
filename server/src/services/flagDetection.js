/**
 * WEEK 3 — Automatic completion, status and flag detection (Objective 5).
 *
 * evaluateProject() is a PURE function: given a project and its related rows it
 * returns the detected completion status, lifecycle status, metrics and a
 * GREEN / YELLOW / RED flag with the reasons that produced it.
 *
 * Persisting the result (and recording history) is done by projectEvaluation.js.
 * Thresholds come from system_settings.flag_rules (fixed defaults in Week 3).
 *
 * Flag = the most severe reason found:
 *   RED    target date passed, severe slippage, terminated, reused photo, photo far
 *          from the site, contract above ABC, payments far ahead of the work
 *   YELLOW minor slippage, suspended, completed late, no / outdated / undated photo,
 *          photo GPS or date doubtful, payments somewhat ahead, missing completion requirements
 *   GREEN  on track (or completed with every requirement met)
 */
import { computePlannedProgress, daysBetween, detectCompletion, officialProgress, round2, toDate } from './completion.js';
import { haversineMeters } from '../utils/geo.js';

export const DEFAULT_RULES = Object.freeze({
  slippage_green_max: 5,
  slippage_yellow_max: 15,
  image_max_age_days: 30,
  gps_tolerance_m: 500,
  gps_red_m: 2000,
  financial_variance_yellow: 10,
  financial_variance_red: 25,
  late_completion_tolerance_days: 0,
  image_date_tolerance_days: 7,
});

/**
 * How far payments run ahead of the work: `gap` = paid % − work % (points). Red above financial_variance_red,
 * Yellow above financial_variance_yellow, otherwise null. The same thresholds as the FINANCIAL_AHEAD_* flags below,
 * so the "paid ahead" labels (Financial Monitoring, dashboard) always agree with the flag.
 */
export function paidAheadLevel(gap, rules = DEFAULT_RULES) {
  const g = Number(gap);
  if (!Number.isFinite(g)) return null;
  if (g > rules.financial_variance_red) return 'red';
  if (g > rules.financial_variance_yellow) return 'yellow';
  return null;
}

const RANK = { info: -1, green: 0, yellow: 1, red: 2 };

export function maxFlag(a, b) {
  return RANK[b] > RANK[a] ? b : a;
}

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Flag reasons are read by engineers, auditors and the public, so they are written in plain English:
// no "slippage", "accomplishment", "ABC" or "disbursement". The official term stays in brackets
// where staff need it to find the document (Notice to Proceed, suspended, terminated).
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;
const meters = (n) => `${Number(n).toLocaleString('en-PH')} m`;
/** "1 photo was" / "3 photos were" — `one` and `many` are the verb forms. */
const photos = (n, one, many) => `${n} ${n === 1 ? `photo ${one}` : `photos ${many}`}`;

/**
 * @param {object}   input
 * @param {object}   input.project      projects row
 * @param {object[]} input.phases       project_phases rows
 * @param {object[]} input.images       site_images rows for the project
 * @param {object[]} input.financials   financial_records rows for the project
 * @param {Set<string>} [input.hashesUsedElsewhere] file hashes that also appear in OTHER projects
 * @param {Set<string>} [input.nearDuplicateIds] ids of images that look almost identical to another project's / an earlier photo
 * @param {object}   [input.rules]      flag rules (merged over DEFAULT_RULES)
 * @param {Date|string} [input.today]
 */
export function evaluateProject({
  project,
  phases = [],
  images = [],
  financials = [],
  hashesUsedElsewhere = new Set(),
  nearDuplicateIds = new Set(),
  rules: rulesInput = {},
  today: todayInput = new Date(),
}) {
  const rules = { ...DEFAULT_RULES, ...(rulesInput || {}) };
  const today = toDate(todayInput);
  const reasons = [];
  const add = (check, severity, code, message) => reasons.push({ check, severity, code, message });

  const ntp = toDate(project.notice_to_proceed);
  const target = toDate(project.target_completion_date);
  const hasStarted = Boolean(ntp && today >= ntp);
  const manualStatus = ['suspended', 'terminated'].includes(project.status) ? project.status : null;

  // ---------------------------------------------------------------- completion
  const completion = detectCompletion({ project, phases, images });
  const isCompleted = completion.isCompleted;
  // Progress rules (030): the shown progress stays at most 99% until the Auditor and PACC have
  // verified the completion; a verification counts only while the project is still Completed.
  const verified = Boolean(project.completion_verified_at) && isCompleted && !manualStatus;
  const overallProgress = officialProgress(completion.overallProgress, verified ? project.completion_verified_at : null);

  if (isCompleted) {
    add('completion', 'green', 'COMPLETED', 'All work is 100% done, the finish date is recorded and the final 360° photo is uploaded.');
  } else if (completion.overallProgress >= 100 || completion.hasCompletionDate) {
    add(
      'completion',
      'yellow',
      'COMPLETION_INCOMPLETE_REQUIREMENTS',
      `The project is marked as finished but these are still missing: ${completion.missing.join(', ')}.`,
    );
  }
  if (!phases.length) {
    add('completion', 'yellow', 'NO_PHASES', 'The work stages (phases) of this project are not set up yet.');
  }

  // ------------------------------------------------------------------ schedule
  const plannedProgress = isCompleted ? 100 : computePlannedProgress(project, phases, today);
  const slippage = isCompleted ? 0 : round2(plannedProgress - overallProgress); // + = behind schedule
  let scheduledStatus;

  // The schedule checks run for every project, so a manual Suspended / Terminated
  // status never hides an overdue or slipping project.
  if (isCompleted) {
    scheduledStatus = 'completed';
    const actual = toDate(project.actual_completion_date);
    if (target && actual) {
      const lateDays = daysBetween(target, actual);
      if (lateDays > rules.late_completion_tolerance_days) {
        add('schedule', 'yellow', 'COMPLETED_LATE', `The project was finished ${days(lateDays)} after its deadline.`);
      }
    }
  } else if (!hasStarted) {
    scheduledStatus = 'not_started';
    if (!ntp) add('schedule', 'info', 'NO_NTP', 'No start date (Notice to Proceed) is recorded yet.');
    else add('schedule', 'info', 'NOT_STARTED', `Work has not started yet. The start date (Notice to Proceed) is ${project.notice_to_proceed}.`);
  } else if (target && today > target) {
    scheduledStatus = 'delayed';
    const overdue = daysBetween(target, today);
    add(
      'schedule',
      'red',
      'TARGET_DATE_PASSED',
      `The deadline passed ${days(overdue)} ago and the project is still not finished (only ${overallProgress}% done).`,
    );
  } else if (slippage > rules.slippage_yellow_max) {
    scheduledStatus = 'delayed';
    add(
      'schedule',
      'red',
      'SLIPPAGE_SEVERE',
      `The project is far behind schedule: it should be ${plannedProgress}% done by now but is only ${overallProgress}% done (${slippage} points behind).`,
    );
  } else if (slippage > rules.slippage_green_max) {
    scheduledStatus = 'delayed';
    add(
      'schedule',
      'yellow',
      'SLIPPAGE_MINOR',
      `The project is a little behind schedule: it should be ${plannedProgress}% done by now but is only ${overallProgress}% done (${slippage} points behind).`,
    );
  } else {
    scheduledStatus = 'ongoing';
  }

  const status = manualStatus ?? scheduledStatus;
  if (manualStatus === 'suspended') {
    add('schedule', 'yellow', 'SUSPENDED', 'Work on the project is on hold (suspended).');
  } else if (manualStatus === 'terminated' && !isCompleted) {
    add('schedule', 'red', 'TERMINATED_INCOMPLETE', `The contract was stopped (terminated) when the project was only ${overallProgress}% done.`);
  }

  // ------------------------------------------------------------- documentation
  const sortedImages = [...images].sort((a, b) => toDate(b.inspection_date) - toDate(a.inspection_date));
  const latest = sortedImages[0];

  if (!images.length) {
    add(
      'documentation',
      hasStarted || isCompleted ? 'yellow' : 'info',
      'NO_360_IMAGE',
      'No 360° photo has been uploaded for this project yet.',
    );
  } else if (!isCompleted && hasStarted && latest) {
    const age = daysBetween(latest.inspection_date, today);
    if (age > rules.image_max_age_days) {
      add(
        'documentation',
        'yellow',
        'IMAGE_OUTDATED',
        `The latest 360° photo is ${days(age)} old. A new photo is needed at least every ${days(rules.image_max_age_days)}.`,
      );
    }
  }

  // Reused images: same file hash in another project, or reused on different
  // inspection dates within this project.
  const reused = new Set();
  const byHash = new Map();
  for (const img of images) {
    if (!img.file_hash) continue;
    if (hashesUsedElsewhere.has(img.file_hash)) reused.add(img.file_hash);
    const dates = byHash.get(img.file_hash) || new Set();
    dates.add(String(img.inspection_date));
    byHash.set(img.file_hash, dates);
  }
  for (const [hash, dates] of byHash) if (dates.size > 1) reused.add(hash);
  if (reused.size) {
    add(
      'documentation',
      'red',
      'IMAGE_REUSED',
      `${photos(reused.size, 'is an exact copy', 'are exact copies')} of a photo already used in another project or on another inspection date.`,
    );
  }

  const nearCount = images.filter((img) => nearDuplicateIds.has(img.id)).length;
  if (nearCount) {
    add(
      'documentation',
      'yellow',
      'IMAGE_NEAR_DUPLICATE',
      `${photos(nearCount, 'looks', 'look')} almost the same as a photo from another project or an earlier inspection.`,
    );
  }

  // GPS consistency
  let maxDistance = 0;
  let farCount = 0;
  let veryFarCount = 0;
  let noGpsCount = 0;
  for (const img of images) {
    if (img.latitude == null || img.longitude == null) {
      noGpsCount += 1;
      continue;
    }
    const d = haversineMeters(project.latitude, project.longitude, img.latitude, img.longitude);
    maxDistance = Math.max(maxDistance, d);
    if (d > rules.gps_red_m) veryFarCount += 1;
    else if (d > rules.gps_tolerance_m) farCount += 1;
  }
  if (veryFarCount) {
    add('documentation', 'red', 'GPS_FAR', `${photos(veryFarCount, 'was', 'were')} taken more than ${meters(rules.gps_red_m)} away from the project site.`);
  }
  if (farCount) {
    add('documentation', 'yellow', 'GPS_MISMATCH', `${photos(farCount, 'was', 'were')} taken more than ${meters(rules.gps_tolerance_m)} away from the project site.`);
  }
  // a location read by the in-app camera when the photo was taken counts as the camera's own
  const manualGps = images.filter((img) => img.gps_source === 'manual' && img.validation?.location_method !== 'camera').length;
  if (manualGps) {
    add(
      'documentation',
      'yellow',
      'GPS_MANUAL',
      `${photos(manualGps, 'has', 'have')} a location entered at upload (typed in or the phone's location) instead of the location saved by the camera.`,
    );
  }
  if (noGpsCount) {
    add('documentation', 'yellow', 'GPS_MISSING', `${photos(noGpsCount, 'has', 'have')} no location (GPS) saved.`);
  }

  // Timestamp consistency (capture time stored in the photo vs. the inspection date)
  let undated = 0;
  let dateMismatch = 0;
  let beforeNtp = 0;
  for (const img of images) {
    if (!img.captured_at) {
      undated += 1;
      continue;
    }
    const captured = toDate(img.captured_at);
    if (Math.abs(daysBetween(captured, img.inspection_date)) > rules.image_date_tolerance_days) dateMismatch += 1;
    if (ntp && captured < ntp) beforeNtp += 1;
  }
  if (beforeNtp) {
    add(
      'documentation',
      'red',
      'IMAGE_BEFORE_NTP',
      `${photos(beforeNtp, 'was', 'were')} taken before work was allowed to start (Notice to Proceed), so ${beforeNtp === 1 ? 'it cannot' : 'they cannot'} show this project's work.`,
    );
  }
  if (dateMismatch) {
    add(
      'documentation',
      'yellow',
      'IMAGE_DATE_MISMATCH',
      `${photos(dateMismatch, 'was', 'were')} taken more than ${days(rules.image_date_tolerance_days)} before or after ${dateMismatch === 1 ? 'its' : 'their'} inspection date.`,
    );
  }
  const manualDate = images.filter((img) => img.validation?.timestamp_source === 'manual').length;
  if (manualDate) {
    add(
      'documentation',
      'yellow',
      'IMAGE_DATE_MANUAL',
      `${photos(manualDate, 'has', 'have')} a date and time typed in by hand instead of the one saved by the camera.`,
    );
  }
  if (undated) {
    add('documentation', 'yellow', 'IMAGE_UNDATED', `${photos(undated, 'has', 'have')} no date saved in the file.`);
  }
  // ----------------------------------------------------------------- financial
  const sumOf = (type) =>
    financials.filter((f) => f.record_type === type).reduce((s, f) => s + Number(f.amount || 0), 0);
  const baseContract = Number(project.contract_amount ?? project.approved_budget ?? 0);
  const variationOrders = sumOf('variation_order');
  const revisedContractAmount = round2(baseContract + variationOrders);
  const totalDisbursed = round2(sumOf('disbursement'));
  const totalObligated = round2(sumOf('obligation'));
  const financialProgress = revisedContractAmount > 0 ? round2((totalDisbursed / revisedContractAmount) * 100) : 0;
  const financialVariance = round2(financialProgress - overallProgress); // + = paid ahead of physical work

  if (project.contract_amount != null && Number(project.contract_amount) > Number(project.approved_budget)) {
    add(
      'financial',
      'red',
      'CONTRACT_EXCEEDS_ABC',
      `The contract price ${peso(project.contract_amount)} is higher than the approved budget ${peso(project.approved_budget)}.`,
    );
  }
  if (totalDisbursed > revisedContractAmount && revisedContractAmount > 0) {
    add(
      'financial',
      'red',
      'DISBURSEMENT_EXCEEDS_CONTRACT',
      `The total paid so far (${peso(totalDisbursed)}) is more than the contract price (${peso(revisedContractAmount)}, including approved changes).`,
    );
  } else if (financialVariance > rules.financial_variance_red) {
    add(
      'financial',
      'red',
      'FINANCIAL_AHEAD_SEVERE',
      `Paid far more than the work done: ${Math.round(financialProgress)}% of the money is paid but only ${overallProgress}% of the work is finished.`,
    );
  } else if (financialVariance > rules.financial_variance_yellow) {
    add(
      'financial',
      'yellow',
      'FINANCIAL_AHEAD_MINOR',
      `Paid a little more than the work done: ${Math.round(financialProgress)}% of the money is paid but only ${overallProgress}% of the work is finished.`,
    );
  }

  // ---------------------------------------------------------------- final flag
  const flag = reasons.reduce((acc, r) => (r.severity === 'info' ? acc : maxFlag(acc, r.severity)), 'green');
  if (flag === 'green' && status !== 'not_started' && !reasons.some((r) => r.severity === 'green')) {
    add('summary', 'green', 'ON_TRACK', 'The project is on schedule and its photos are complete.');
  }

  return {
    flag,
    completionStatus: isCompleted ? 'completed' : 'not_completed',
    status,
    reasons,
    metrics: {
      overallProgress,
      plannedProgress,
      slippage,
      financialProgress,
      financialVariance,
      totalDisbursed,
      totalObligated,
      variationOrders: round2(variationOrders),
      revisedContractAmount,
      imageCount: images.length,
      latestImageDate: latest ? String(latest.inspection_date) : null,
      maxImageDistanceM: Math.round(maxDistance),
      completionMissing: completion.missing,
      evaluatedFor: today.toISOString().slice(0, 10),
    },
  };
}
