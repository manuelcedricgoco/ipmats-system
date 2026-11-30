/**
 * WEEK 2 — Phase plan and progress update API (Julina Mae Escabosa, Back-end)
 *   GET  /projects/:id/phases     phases (weight and points done) + overall, planned and slippage
 *   PUT  /projects/:id/phases     set up / change the phase plan
 *   GET  /projects/:id/progress   progress report history (what changed per phase, its photos, breakdown)
 *   POST /projects/:id/progress   submit a progress update → recomputes overall completion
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
  percentFromPoints,
  phasePoints,
  planFromTemplate,
} from '../services/completion.js';
import { assertNotLocked } from '../services/completionVerification.js';
import { assertImageFormat } from '../services/imageFormat.js';
import { reevaluate } from '../services/projectEvaluation.js';
import { signedUrls } from '../services/storage.js';
import { applyProgressUpdate, assertValid, changedPhases, checkPhasePlan, checkProgressUpdate } from '../services/validationRules.js';
import { photosByPhase } from '../middleware/upload.js';
import { HttpError, conflict, notFound, unwrap } from '../utils/httpError.js';

export const PHOTO_BUCKET = 'progress-photos';
const EXT = { jpeg: 'jpg', png: 'png', webp: 'webp' };
const PROJECT_COLS = 'id, project_type, status, notice_to_proceed, duration_days, target_completion_date, actual_completion_date, overall_progress, completed_at, completion_verified_at';

async function loadProject(db, id) {
  const p = unwrap(await db.from('projects').select(PROJECT_COLS).eq('id', id).maybeSingle());
  if (!p) throw notFound('Project not found');
  return p;
}
const loadPhases = async (db, id) => unwrap(await db.from('project_phases').select('*').eq('project_id', id).order('sequence_no'));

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
  if (remove.length) {
    const trackedMaterials = unwrap(
      await adminClient.from('phase_materials').select('phase_id').in('phase_id', remove).limit(1),
    );
    if (trackedMaterials.length) {
      throw conflict('A phase with planned materials cannot be removed. Keep it in the phase plan so its quantity history remains available.');
    }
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
 * on failure. `photos`: [{ phaseId, file, format }].
 */
async function storePhotos(projectId, reportId, photos) {
  const stored = [];
  try {
    for (const { phaseId, file, format } of photos) {
      const path = `${projectId}/${reportId}/${randomUUID()}.${EXT[format]}`;
      const { error } = await adminClient.storage.from(PHOTO_BUCKET).upload(path, file.buffer, { contentType: `image/${format}`, upsert: false });
      if (error) throw Object.assign(new HttpError(500, 'Storage upload failed'), { cause: error });
      stored.push({ path, size: file.buffer.length, phaseId });
    }
    return stored;
  } catch (err) {
    if (stored.length) await adminClient.storage.from(PHOTO_BUCKET).remove(stored.map((s) => s.path));
    throw err;
  }
}

export async function submitProgress(req, res) {
  const { id } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const [phases, last] = await Promise.all([
    loadPhases(adminClient, id),
    adminClient.from('progress_updates').select('report_date').eq('project_id', id).order('report_date', { ascending: false }).limit(1).then(unwrap),
  ]);
  const update = req.body;
  const byPhase = photosByPhase(req.files);
  const photoCounts = new Map([...byPhase].map(([phaseId, files]) => [phaseId, files.length]));
  assertValid(checkProgressUpdate({ project, phases, lastReportDate: last[0]?.report_date, update, photoCounts }));
  const photos = [...byPhase].flatMap(([phaseId, files]) => {
    const formats = photoFormats(files);
    return files.map((file, i) => ({ phaseId, file, format: formats[i] }));
  });

  // Work out every new value first; nothing is written until the report and its photos are stored.
  const changes = changedPhases({ phases, update });
  const points = applyProgressUpdate({ phases, update });
  const listed = new Map(update.phases.map((u) => [u.phase_id, u]));
  const phasePatches = [];
  for (const ph of phases) {
    const u = listed.get(ph.id);
    const value = points.get(ph.id);
    if (!u && value === phasePoints(ph)) continue;
    const done = value >= Number(ph.weight);
    const patch = { points: value };
    // Fill in actual start / end dates automatically when they were not given.
    if (u?.actual_start !== undefined) patch.actual_start = u.actual_start;
    else if (!ph.actual_start && value > 0) patch.actual_start = update.report_date;
    if (u?.actual_end !== undefined) patch.actual_end = u.actual_end;
    else if (done && !ph.actual_end) patch.actual_end = update.report_date;
    if (!done) patch.actual_end = null;
    if (u?.remarks !== undefined) patch.remarks = u.remarks;
    phasePatches.push([ph.id, patch]);
    Object.assign(ph, patch, { accomplishment: percentFromPoints(value, ph.weight) });
  }
  const overall = officialProgress(computeOverallProgress(phases), project.completion_verified_at);

  const reportId = randomUUID();
  const stored = await storePhotos(id, reportId, photos);
  let reportSaved = false;
  try {
    unwrap(
      await adminClient.from('progress_updates').insert({
        id: reportId,
        project_id: id,
        report_date: update.report_date,
        overall_progress: overall,
        phase_snapshot: phases.map((p) => ({ phase_id: p.id, sequence_no: p.sequence_no, name: p.name, weight: Number(p.weight), points: phasePoints(p), accomplishment: Number(p.accomplishment) })),
        phase_changes: changes.map((c) => ({ phase_id: c.phase.id, sequence_no: c.phase.sequence_no, name: c.phase.name, weight: Number(c.phase.weight), from: c.from, to: c.to, note: c.note })),
        remarks: update.remarks || null,
        submitted_by: req.user.id,
      }),
    );
    reportSaved = true;
    if (stored.length) {
      unwrap(
        await adminClient
          .from('progress_photos')
          .insert(stored.map((s) => ({ progress_update_id: reportId, project_id: id, phase_id: s.phaseId, storage_path: s.path, size_bytes: s.size, uploaded_by: req.user.id }))),
      );
    }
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

  for (const [phaseId, patch] of phasePatches) {
    unwrap(await adminClient.from('project_phases').update(patch).eq('id', phaseId));
  }
  const extra = { updated_by: req.user.id };
  if (update.actual_completion_date) extra.actual_completion_date = update.actual_completion_date;
  await saveOverall(project, phases, extra);

  const evaluation = await reevaluate(id, 'progress_update', req.user.id);
  const previous = Number(project.overall_progress);
  await logActivity(req, {
    action: 'progress.submit',
    entityType: 'progress_update',
    entityId: reportId,
    projectId: id,
    summary: `Submitted progress report of ${await projectCode(id)} as of ${update.report_date}: ${previous}% → ${overall}% (${changes.length} phase${changes.length === 1 ? '' : 's'}, ${stored.length} photo${stored.length === 1 ? '' : 's'})`,
    details: {
      report_date: update.report_date,
      previous,
      overall,
      phases: changes.map((c) => ({ name: c.phase.name, from: c.from, to: c.to, weight: Number(c.phase.weight) })),
      photos: stored.length,
      flag: evaluation?.flag ?? null,
    },
  });
  res.status(201).json({
    data: {
      id: reportId,
      overall_progress: overall,
      previous_progress: previous,
      planned_progress: computePlannedProgress(project, phases, update.report_date),
      status: evaluation?.status ?? project.status,
      photos: stored.length,
      evaluation,
    },
  });
}
