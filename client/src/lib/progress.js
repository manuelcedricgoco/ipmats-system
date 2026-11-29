/**
 * Progress rules (migrations 030, 035): a Completed project awaiting verification stores 99% against a
 * plan of 100%. That is not "behind schedule": a Completed project always has 0 slippage.
 */
import { STATUS_META } from './constants.js';

/** Points behind schedule (planned − actual; positive = behind), 0 for a Completed project. Whole numbers. */
export function pointsBehind(actual, planned, status = null) {
  if (status === 'completed' || planned == null) return 0;
  return Math.round(Number(planned) - Number(actual || 0));
}

/** Points behind schedule of a stored project row (overall_progress, planned_progress, status). */
export const rowPointsBehind = (row) => pointsBehind(row?.overall_progress, row?.planned_progress, row?.status);

// ---------------------------------------------------------------------------
// Progress rules (030, 035): phase progress in whole points, 1–3 photos and a note per changed
// phase, verified 100%. The server is the authority (server/src/services/completion.js,
// validationRules.js, completionVerification.js); these mirror its rules so the forms can explain them.
// ---------------------------------------------------------------------------
export const COMPLETED_AWAITING_LABEL = 'Completed – awaiting verification';
export const COMPLETED_VERIFIED_LABEL = 'Completed – verified';
export const VERIFIED_LOCK_MESSAGE = "This project's completion was verified; its progress and photos can no longer change.";
export const PACC_OPEN_CASE_MESSAGE = 'Close the PACC case before verifying completion.';
export const MAX_PHOTOS_PER_PHASE = 3;
export const MAX_REPORT_PHOTOS = 15;
export const MAX_REFERENCE_PHOTO_BYTES = 10 * 1024 * 1024;
export const REFERENCE_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
export const PHASE_NOTE_MIN = 5;
export const PHASE_NOTE_MAX = 500;
export const NOT_YET_NOTE_MIN = 5;
export const NOT_YET_NOTE_MAX = 500;
export const NO_CHANGE_MESSAGE = 'Change the points of at least one phase.';
export const REPORT_PHOTOS_LIMIT_MESSAGE = `At most ${MAX_REPORT_PHOTOS} photos per report: report fewer phases at a time.`;
export const phasePhotosMessage = (name) => `Attach 1 to ${MAX_PHOTOS_PER_PHASE} photos that show the work done in "${name}".`;
export const phaseNoteMessage = (name) => `Say what was finished in "${name}" (at least ${PHASE_NOTE_MIN} characters).`;

const clamp = (n) => Math.min(100, Math.max(0, Number(n) || 0));

/** A phase's points done (rows from the API always carry `points`). */
export const phasePoints = (phase) => Number(phase?.points ?? 0);

/** "8 / 15": a phase's points done out of its weight. */
export const pointsText = (points, weight) => `${Number(points) || 0} / ${Number(weight) || 0}`;

/** Overall progress (whole number): the points done out of the total weight (Σ points when the weights total 100). */
export function overallPoints(rows = []) {
  const total = rows.reduce((s, r) => s + Number(r.weight || 0), 0);
  return total > 0 ? Math.round(clamp((rows.reduce((s, r) => s + phasePoints(r), 0) * 100) / total)) : 0;
}

/** Highest overall progress shown until the Auditor and PACC have both verified the completion (API officialProgress). */
export const UNVERIFIED_PROGRESS_CAP = 99;

/** The overall % that will be stored and shown: a whole number, at most 99 until verified. */
export const officialProgress = (computed, verifiedAt) => {
  const v = Math.round(clamp(computed));
  return verifiedAt ? v : Math.min(v, UNVERIFIED_PROGRESS_CAP);
};

/** PUT /projects/:id/phases body from the plan editor rows (in order). */
export function phasePlanPayload(rows) {
  return {
    phases: rows.map((r, i) => ({
      ...(r.id ? { id: r.id } : {}),
      sequence_no: i + 1,
      name: String(r.name || '').trim(),
      weight: Number(r.weight),
      planned_start: r.planned_start || null,
      planned_end: r.planned_end || null,
    })),
  };
}

/** Total of the plan's weights (points). */
export const planWeightTotal = (rows = []) => rows.reduce((s, r) => s + (Number(r.weight) || 0), 0);

/**
 * Why a plan row's weight cannot be saved, or null: a whole number 1–100 and not below the points already done.
 */
export function planWeightProblem(row) {
  const w = Number(row?.weight);
  if (!Number.isInteger(w) || w < 1 || w > 100) return 'A whole number from 1 to 100.';
  if (phasePoints(row) > w) return `Already ${phasePoints(row)} points done: at least ${phasePoints(row)}.`;
  return null;
}

/** Whole weights totalling 100, each valid, and every phase named. */
export function phasePlanReady(rows = []) {
  return rows.length > 0 && planWeightTotal(rows) === 100 && rows.every((r) => !planWeightProblem(r) && String(r.name || '').trim().length >= 2);
}

/** Progress form rows from GET /projects/:id/phases: the last points are kept to show changes. */
export function progressFormRows(phases = []) {
  return phases.map((ph) => ({
    phase_id: ph.id,
    name: ph.name,
    weight: Number(ph.weight),
    previous: phasePoints(ph),
    points: phasePoints(ph),
    note: '',
    files: [],
  }));
}

/** A form row whose points changed (it then needs a note and 1–3 photos). */
export const rowChanged = (row) => Number(row.points) !== row.previous;

/** The `phases` of a progress report: only the changed phases, with their points and note. */
export function progressPayloadPhases(rows = []) {
  return rows.filter(rowChanged).map((r) => ({ phase_id: r.phase_id, points: Number(r.points), note: String(r.note || '').trim() }));
}

/** Fewer points than the last report somewhere: the remarks must explain it. */
export const progressDecreased = (rows = []) => rows.some((r) => Number(r.points) < r.previous);

/** Why a row's points cannot be saved, or null (whole number, 0 to the weight). */
export function pointsProblem(row) {
  const v = Number(row.points);
  if (String(row.points).trim() === '' || !Number.isInteger(v) || v < 0 || v > row.weight) return `"${row.name}" has ${row.weight} points: enter 0 to ${row.weight}.`;
  return null;
}

/** Why one picked file cannot be a photo, or null. */
export function referencePhotoProblem(file) {
  if (!file || !REFERENCE_PHOTO_TYPES.includes(file.type)) return 'The file is not a JPEG, PNG or WebP image.';
  if (file.size > MAX_REFERENCE_PHOTO_BYTES) return 'Each photo can be at most 10 MB.';
  return null;
}

/** Add picked files to the chosen ones: good files up to `max`; `error` says why any were left out. */
export function addReferencePhotos(current = [], picked = [], max = MAX_PHOTOS_PER_PHASE) {
  const files = [...current];
  let error = null;
  for (const f of picked) {
    const problem = referencePhotoProblem(f);
    if (problem) error = error || problem;
    else if (files.length >= max) error = error || `At most ${max} photos.`;
    else files.push(f);
  }
  return { files, error };
}

/** The first thing a progress report still needs (same messages as the API), or null. */
export function progressFormProblem({ rows = [], completionDate = '' }) {
  for (const r of rows) {
    const p = pointsProblem(r);
    if (p) return p;
  }
  const changed = rows.filter(rowChanged);
  if (!changed.length && !completionDate) return NO_CHANGE_MESSAGE;
  for (const r of changed) {
    if (String(r.note || '').trim().length < PHASE_NOTE_MIN) return phaseNoteMessage(r.name);
    if (r.files.length < 1 || r.files.length > MAX_PHOTOS_PER_PHASE) return phasePhotosMessage(r.name);
  }
  if (changed.reduce((s, r) => s + r.files.length, 0) > MAX_REPORT_PHOTOS) return REPORT_PHOTOS_LIMIT_MESSAGE;
  return null;
}

/** The multipart body of POST /projects/:id/progress: the fields as JSON in "payload", each changed phase's photos in "photos_<phase id>". */
export function progressFormData(fields, rows = []) {
  const fd = new FormData();
  fd.append('payload', JSON.stringify({ ...fields, phases: progressPayloadPhases(rows) }));
  for (const r of rows.filter(rowChanged)) for (const f of r.files) fd.append(`photos_${r.phase_id}`, f);
  return fd;
}

/** "Completed – verified" / "Completed – awaiting verification" for a Completed project; otherwise null. */
export function completionLabel(project) {
  if (project?.status !== 'completed') return null;
  return project.completion_verified_at ? COMPLETED_VERIFIED_LABEL : COMPLETED_AWAITING_LABEL;
}

/** The status text of a project: the completion label when Completed, else the status label. */
export const statusLabel = (status, verifiedAt) => completionLabel({ status, completion_verified_at: verifiedAt }) || STATUS_META[status]?.label || status;

/** Verified completion: progress, phase plan and 360° photos can no longer change. */
export const isLocked = (project) => Boolean(project?.completion_verified_at);

const SIDE_TITLES = { auditor: 'Auditor', pacc: 'PACC' };
export const DECISION_TEXT = { verified: 'Verified', not_yet: 'Not yet' };

/**
 * What the completion verification card shows and allows.
 * `actor`: 'auditor' on the staff Flag & audit tab for an Auditor, 'pacc' on the PACC project page; anyone else
 * reads only. phase: 'not_completed' | 'awaiting' | 'awaiting_case' (both verified, a PACC case is open) | 'verified'.
 * `showPacc`: staff and PACC only. Anyone else never learns that a
 * PACC case is open: 'awaiting_case' becomes the neutral 'finalizing'.
 */
export const FINALIZING_TEXT = 'Both sides verified; the verification is being finalised.';

export function verificationCard(state, actor = null, { showPacc = false } = {}) {
  const s = state || {};
  const role = actor === 'auditor' || actor === 'pacc' ? actor : null;
  const completed = Boolean(s.is_completed);
  const verified = Boolean(s.is_verified);
  const sides = ['auditor', 'pacc'].map((r) => {
    const d = s[r] || null;
    return { role: r, title: SIDE_TITLES[r], decision: d?.decision ?? null, text: d ? DECISION_TEXT[d.decision] || d.decision : 'No decision yet', note: d?.note ?? null, by: d?.verifier_name ?? null, at: d?.created_at ?? null };
  });
  const waitingFor = sides.filter((x) => x.decision !== 'verified').map((x) => x.title);
  const phase = verified ? 'verified' : !completed ? 'not_completed' : waitingFor.length ? 'awaiting' : showPacc ? 'awaiting_case' : 'finalizing';
  const canAct = Boolean(role) && completed && !verified;
  let verifyBlockedReason = null;
  if (canAct && role === 'pacc' && showPacc && s.pacc_case_open) verifyBlockedReason = PACC_OPEN_CASE_MESSAGE;
  else if (canAct && s[role]?.decision === 'verified') verifyBlockedReason = `Already verified by ${role === 'pacc' ? 'PACC' : 'the Auditor'}.`;
  return {
    phase,
    label: s.label ?? null,
    sides,
    waitingFor: verified ? [] : waitingFor,
    canAct,
    canVerify: canAct && !verifyBlockedReason,
    canNotYet: canAct,
    verifyBlockedReason,
    history: s.history || [],
  };
}
