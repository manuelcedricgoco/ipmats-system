/**
 * WEEK 2 — Phase plan and progress update API (Julina Mae Escabosa, Back-end)
 *   GET  /projects/:id/phases     phases (weight and points done) + overall, planned and slippage
 *   PUT  /projects/:id/phases     set up / change the phase plan
 *   GET  /projects/:id/progress   progress report history (what changed per phase, its photos, breakdown)
 *   (048) progress is reported by ticking checklist items (checklistController.js), each tick saved
 *   as a progress report through saveProgressReport below.
 * Every write runs Manuel's checks (services/validationRules.js) before saving.
 *
 * 035: a phase's weight is its share in whole points and its progress is the points done
 * ("8 / 15"); overall completion is the sum of the points. Every phase whose points change in a
 * report says what was finished and has 1–3 photos (private bucket "progress-photos"). The stored
 * overall progress is at most 99 until the completion is verified (officialProgress, 030), and a
 * verified project accepts no more reports or plan changes.
 */
import { randomUUID } from 'node:crypto';
import { adminClient } from '../config/supabase.js';
import { logActivity, projectCode } from '../services/activityLog.js';
import { fillMissingNames } from '../services/profileNames.js';
import {
  completionLabel,
  computeOverallProgress,
  computePlannedProgress,
  computeSlippage,
  officialProgress,
  phasePoints,
  planFromTemplate,
} from '../services/completion.js';
import { assertNotLocked } from '../services/completionVerification.js';
import { assertImageFormat } from '../services/imageFormat.js';
import { reevaluate } from '../services/projectEvaluation.js';
import { signedUrls } from '../services/storage.js';
import { assertValid, checkPhasePlan } from '../services/validationRules.js';
import { completionDateFor, isPhaseComplete, PHASE_LOCK_MESSAGE, respreadForWeight, restateChanges } from '../services/checklist.js';
import { ensureChecklists, loadItems } from '../services/checklistStore.js';
import { HttpError, badRequest, conflict, notFound, unwrap } from '../utils/httpError.js';

export const PHOTO_BUCKET = 'progress-photos';
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const PROJECT_COLS = 'id, project_type, status, notice_to_proceed, duration_days, target_completion_date, actual_completion_date, overall_progress, completed_at, completion_verified_at';

export async function loadProject(db, id) {
  const p = unwrap(await db.from('projects').select(PROJECT_COLS).eq('id', id).maybeSingle());
  if (!p) throw notFound('Project not found');
  return p;
}
export const loadPhases = async (db, id) => unwrap(await db.from('project_phases').select('*').eq('project_id', id).order('sequence_no'));

/** A phase as the API returns it: weight and points as whole numbers. */
export const phaseOut = (p) => ({ ...p, weight: Number(p.weight), points: phasePoints(p) });

/** Recompute and store overall completion (capped until verified). (Week 3: the status is then set by the automatic evaluation.) */
async function saveOverall(project, phases, extra = {}) {
  const overall = officialProgress(computeOverallProgress(phases), project.completion_verified_at);
  unwrap(await adminClient.from('projects').update({ overall_progress: overall, ...extra }).eq('id', project.id));
  return { overall };
}

export async function getPhases(req, res) {
  const project = await loadProject(req.db, req.params.id);
  const phases = await loadPhases(req.db, req.params.id);
  const overall = officialProgress(computeOverallProgress(phases), project.completion_verified_at);
  const planned = computePlannedProgress(project, phases);
  res.json({
    data: {
      phases: phases.map(phaseOut),
      overall_progress: overall,
      planned_progress: planned,
      slippage: computeSlippage(overall, planned, project.status),
      completion_verified_at: project.completion_verified_at ?? null,
      completion_label: completionLabel(project),
      locked: Boolean(project.completion_verified_at),
      template: phases.length ? null : planFromTemplate(project.project_type, project.notice_to_proceed, project.duration_days),
    },
  });
}

export async function replacePhases(req, res) {
  const { id } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const existing = await loadPhases(adminClient, id);
  assertValid(checkPhasePlan({ project, phases: req.body.phases, existing }));

  const byId = new Map(existing.map((p) => [p.id, p]));
  const keep = new Set(req.body.phases.filter((p) => p.id).map((p) => p.id));
  const remove = existing.filter((p) => !keep.has(p.id)).map((p) => p.id);

  // 048: a complete phase keeps its name, weight and planned dates; a removed phase has no ticked item;
  // a new weight re-splits the unticked checklist items. Seed first, so a phase whose project was never
  // opened in Liquidation gets its checklist (and the weight rule) before its weight can change.
  await ensureChecklists(project);
  const items = await loadItems(adminClient, existing.map((p) => p.id));
  const itemsOf = (phaseId) => items.filter((i) => i.phase_id === phaseId);
  const day = (v) => (v ? String(v).slice(0, 10) : null);
  const respread = [];
  for (const p of req.body.phases.filter((x) => x.id && byId.has(x.id))) {
    const old = byId.get(p.id);
    const changed = p.name !== old.name || p.weight !== Number(old.weight) || day(p.planned_start) !== day(old.planned_start) || day(p.planned_end) !== day(old.planned_end);
    if (isPhaseComplete(old) && changed) throw conflict(`"${old.name}": ${PHASE_LOCK_MESSAGE}`);
    if (p.weight !== Number(old.weight) && itemsOf(p.id).length) {
      const out = respreadForWeight({ items: itemsOf(p.id), newWeight: p.weight });
      if (out.problem) throw badRequest(`"${old.name}": ${out.problem}`, [{ field: 'phases', message: `"${old.name}": ${out.problem}` }]);
      respread.push(...out.items.filter((i) => !i.checked_at));
    }
  }
  for (const phaseId of remove) {
    const own = itemsOf(phaseId);
    if (own.some((i) => i.checked_at)) throw conflict(`"${byId.get(phaseId).name}" has ticked checklist items and cannot be removed.`);
  }
  if (remove.length) {
    const trackedMaterials = unwrap(
      await adminClient.from('phase_materials').select('phase_id').in('phase_id', remove).limit(1),
    );
    if (trackedMaterials.length) {
      throw conflict('A phase with planned materials cannot be removed. Keep it in the phase plan so its quantity history remains available.');
    }
  }
  // Every check passed: only now is anything deleted.
  if (remove.length) {
    const unticked = items.filter((i) => remove.includes(i.phase_id)).map((i) => i.id);
    if (unticked.length) unwrap(await adminClient.from('phase_checklist_items').delete().in('id', unticked).is('checked_at', null));
    unwrap(await adminClient.from('project_phases').delete().in('id', remove));
  }
  // Move kept phases out of the way first so re-ordering never collides on (project_id, sequence_no).
  for (const p of req.body.phases.filter((x) => x.id)) {
    unwrap(await adminClient.from('project_phases').update({ sequence_no: 100 + p.sequence_no }).eq('id', p.id));
  }
  for (const p of req.body.phases) {
    const row = { ...p, project_id: id };
    const old = p.id ? byId.get(p.id) : null;
    // A bigger weight leaves the phase unfinished: its actual end date goes (phases_end_needs_100).
    if (old && phasePoints(old) < p.weight) row.actual_end = null;
    if (p.id) unwrap(await adminClient.from('project_phases').update(row).eq('id', p.id));
    else unwrap(await adminClient.from('project_phases').insert(row));
  }
  for (const it of respread) {
    unwrap(await adminClient.from('phase_checklist_items').update({ points: it.points }).eq('id', it.id));
  }
  await ensureChecklists(project);

  const phases = await loadPhases(adminClient, id);
  const { overall } = await saveOverall(project, phases, { updated_by: req.user.id });
  const evaluation = await reevaluate(id, 'phases_updated', req.user.id);
  await logActivity(req, {
    action: 'phases.update',
    entityType: 'project',
    entityId: id,
    projectId: id,
    summary: `Set up construction phases of ${await projectCode(id)} (${phases.length} phases${remove.length ? `, ${remove.length} removed` : ''})`,
    details: { phases: phases.map((p) => ({ name: p.name, weight: Number(p.weight), points: phasePoints(p) })) },
  });
  res.json({ data: { phases: phases.map(phaseOut), overall_progress: overall, evaluation } });
}

export async function listProgress(req, res) {
  const rows = unwrap(
    await req.db
      .from('progress_updates')
      .select('id, report_date, overall_progress, phase_snapshot, phase_changes, description, remarks, created_at, submitted_by, submitter:profiles!progress_updates_submitted_by_fkey(full_name, role)')
      .eq('project_id', req.params.id)
      .order('report_date', { ascending: false })
      .order('created_at', { ascending: false }),
  );
  const photos = await loadReportPhotos(req.db, rows.map((r) => r.id));
  const named = rows.map(({ submitter, ...r }) => ({
    ...r,
    submitted_by_name: submitter?.full_name || null,
    submitted_by_role: submitter?.role ?? null,
    photos: photos.get(r.id) ?? [],
  }));
  res.json({ data: await fillMissingNames(named, [{ id: 'submitted_by', name: 'submitted_by_name', role: 'submitted_by_role' }]) });
}

/**
 * Photos of the given reports (read through `db`, so RLS applies) with short-lived signed links:
 * Map(progress_update_id → [{ id, phase_id, url, size_bytes, created_at }]). phase_id is null on
 * photos from before 035; old reports from before 030 have none.
 */
export async function loadReportPhotos(db, reportIds) {
  const out = new Map();
  const rows = [];
  for (let i = 0; i < reportIds.length; i += 100) {
    const chunk = reportIds.slice(i, i + 100);
    rows.push(...unwrap(await db.from('progress_photos').select('id, progress_update_id, phase_id, storage_path, size_bytes, created_at').in('progress_update_id', chunk).order('created_at')));
  }
  if (!rows.length) return out;
  const urls = await signedUrls(PHOTO_BUCKET, rows.map((r) => r.storage_path));
  for (const r of rows) {
    const list = out.get(r.progress_update_id) ?? [];
    list.push({ id: r.id, phase_id: r.phase_id ?? null, url: urls[r.storage_path] ?? null, size_bytes: r.size_bytes, created_at: r.created_at });
    out.set(r.progress_update_id, list);
  }
  return out;
}

/** Each photo must really be a JPEG, PNG or WebP (its bytes, not only its type). Returns their formats. */
export function photoFormats(files = []) {
  return files.map((f) => assertImageFormat(f.buffer));
}

/**
 * Store the photos as uploaded (no re-encoding) under <project_id>/<report_id>/<uuid>.<ext>; removes what it stored
 * on failure. `photos`: [{ phaseId, itemId, file, format }].
 */
async function storePhotos(projectId, reportId, photos) {
  const stored = [];
  try {
    for (const { phaseId, itemId, file, format } of photos) {
      const path = `${projectId}/${reportId}/${randomUUID()}.${EXT[format]}`;
      const { error } = await adminClient.storage.from(PHOTO_BUCKET).upload(path, file.buffer, { contentType: `image/${format}`, upsert: false });
      if (error) throw Object.assign(new HttpError(500, 'Storage upload failed'), { cause: error });
      stored.push({ path, size: file.buffer.length, phaseId, itemId });
    }
    return stored;
  } catch (err) {
    if (stored.length) await adminClient.storage.from(PHOTO_BUCKET).remove(stored.map((s) => s.path));
    throw err;
  }
}

/**
 * Save one progress report (048: every tick or untick of a checklist item is one). `phases` are the phases
 * as expected after the change, `changes` [{ phase, from, to, note }], `photos` [{ phaseId, itemId, file, format }].
 * `beforePhases(reportId)` runs once the report and its photos are stored; it writes the checklist item, and
 * the 048 trigger then sets the phase points from the ticked items. If it throws, the report and its photos
 * are removed again. The phases are then read back, so the report, the overall completion and the actual
 * completion date (`setCompletionDate`: when every phase is done) follow what is really stored, even with two
 * ticks at the same time. Then the project is re-evaluated and the activity logged.
 */
const snapshot = (phases) => phases.map((p) => ({ phase_id: p.id, sequence_no: p.sequence_no, name: p.name, weight: Number(p.weight), points: phasePoints(p), accomplishment: Number(p.accomplishment) }));
const changeRows = (changes) => changes.map((c) => ({ phase_id: c.phase.id, sequence_no: c.phase.sequence_no, name: c.phase.name, weight: Number(c.phase.weight), from: c.from, to: c.to, note: c.note }));

export async function saveProgressReport({ req, project, phases, reportDate, remarks = null, changes: expected, photos = [], setCompletionDate = false, beforePhases }) {
  const id = project.id;
  // Provisional (as expected); restated from the stored phases once the checklist item is written.
  let overall = officialProgress(computeOverallProgress(phases), project.completion_verified_at);
  const reportId = randomUUID();
  const stored = await storePhotos(id, reportId, photos);
  let reportSaved = false;
  try {
    unwrap(
      await adminClient.from('progress_updates').insert({
        id: reportId,
        project_id: id,
        report_date: reportDate,
        overall_progress: overall,
        phase_snapshot: snapshot(phases),
        phase_changes: changeRows(expected),
        remarks: remarks || null,
        submitted_by: req.user.id,
      }),
    );
    reportSaved = true;
    if (stored.length) {
      unwrap(
        await adminClient.from('progress_photos').insert(
          stored.map((s) => ({ progress_update_id: reportId, project_id: id, phase_id: s.phaseId, checklist_item_id: s.itemId ?? null, storage_path: s.path, size_bytes: s.size, uploaded_by: req.user.id })),
        ),
      );
    }
    if (beforePhases) await beforePhases(reportId);
  } catch (err) {
    // Never leave a report without its photos, or files without a report.
    try {
      if (stored.length) await adminClient.storage.from(PHOTO_BUCKET).remove(stored.map((s) => s.path));
      if (reportSaved) await adminClient.from('progress_updates').delete().eq('id', reportId);
    } catch (cleanup) {
      console.error('[progress] cleanup failed', cleanup.message);
    }
    throw err;
  }

  // The phases as the database left them (the 048 trigger), and the report restated from them.
  const fresh = await loadPhases(adminClient, id);
  const changes = restateChanges(expected, fresh);
  overall = officialProgress(computeOverallProgress(fresh), project.completion_verified_at);
  unwrap(
    await adminClient
      .from('progress_updates')
      .update({ overall_progress: overall, phase_snapshot: snapshot(fresh), phase_changes: changeRows(changes) })
      .eq('id', reportId),
  );
  const extra = { updated_by: req.user.id };
  const completedOn = setCompletionDate ? completionDateFor(fresh, reportDate) : null;
  // the final tick sets the completion date (it cannot be typed; an older typed date is replaced)
  if (completedOn && !project.completion_verified_at) extra.actual_completion_date = completedOn;
  await saveOverall(project, fresh, extra);

  const evaluation = await reevaluate(id, 'progress_update', req.user.id);
  const previous = Number(project.overall_progress);
  await logActivity(req, {
    action: 'progress.submit',
    entityType: 'progress_update',
    entityId: reportId,
    projectId: id,
    summary: `Submitted progress report of ${await projectCode(id)} as of ${reportDate}: ${previous}% → ${overall}% (${changes.map((c) => c.note).join('; ')}, ${stored.length} photo${stored.length === 1 ? '' : 's'})`,
    details: {
      report_date: reportDate,
      previous,
      overall,
      phases: changes.map((c) => ({ name: c.phase.name, from: c.from, to: c.to, weight: Number(c.phase.weight), note: c.note })),
      photos: stored.length,
      flag: evaluation?.flag ?? null,
    },
  });
  return {
    id: reportId,
    overall_progress: overall,
    previous_progress: previous,
    planned_progress: computePlannedProgress(project, fresh, reportDate),
    phases: fresh.map(phaseOut),
    status: evaluation?.status ?? project.status,
    photos: stored.length,
    evaluation,
  };
}
