/**
 * Phase checklists (048) — the Liquidation tab's progress reporting.
 *   GET  /projects/:id/checklist                    every phase with its items, who ticked them and the photos
 *   PUT  /projects/:id/phases/:phaseId/checklist    replace a phase's items (unticked items only change)
 *   POST /projects/:id/checklist/:itemId/check      tick an item: report date, 1–3 photos, optional note
 *   POST /projects/:id/checklist/:itemId/uncheck    undo a tick with a reason (phase below 100% only)
 *   POST /projects/:id/checklist/:itemId/remove-from-scope   Admin: close an open item whose work was removed
 *                                                    from the contract, with a reason (054; points count, labelled)
 *
 * A tick or untick is an ordinary progress report (phasesController.saveProgressReport), so the
 * history, flags, slippage and PDF reports keep working. A phase at 100% is locked here and by the
 * triggers of 048. Rules: services/checklist.js.
 */
import { manilaDate } from '../services/citizenReports.js';
import { adminClient } from '../config/supabase.js';
import { logActivity, projectCode } from '../services/activityLog.js';
import { checkChecklistSave, checkRemoveFromScope, checkTick, checkUntick, isPhaseComplete, PHASE_LOCK_MESSAGE, removePatch, tickPatch, untickPatch } from '../services/checklist.js';
import { ensureChecklists, loadItems } from '../services/checklistStore.js';
import { assertNotLocked } from '../services/completionVerification.js';
import { phasePoints } from '../services/completion.js';
import { fillMissingNames } from '../services/profileNames.js';
import { signedUrls } from '../services/storage.js';
import { assertValid } from '../services/validationRules.js';
import { conflict, notFound, unwrap } from '../utils/httpError.js';
import { PHOTO_BUCKET, loadPhases, loadProject, photoFormats, saveProgressReport } from './phasesController.js';

const todayIso = () => manilaDate(); // the Philippine day

async function lastReportDate(projectId) {
  const rows = unwrap(await adminClient.from('progress_updates').select('report_date').eq('project_id', projectId).order('report_date', { ascending: false }).limit(1));
  return rows[0]?.report_date ?? null;
}

/** The item, its phase and all phases of the project (404 when the item is not this project's). */
async function loadItemContext(projectId, itemId) {
  const item = unwrap(await adminClient.from('phase_checklist_items').select('*').eq('id', itemId).maybeSingle());
  if (!item) throw notFound('Checklist item not found');
  const phases = await loadPhases(adminClient, projectId);
  const phase = phases.find((p) => p.id === item.phase_id);
  if (!phase) throw notFound('Checklist item not found');
  return { item, phase, phases };
}

const phaseOut = (p, items) => ({
  id: p.id,
  sequence_no: p.sequence_no,
  name: p.name,
  weight: Number(p.weight),
  points: phasePoints(p),
  complete: isPhaseComplete(p),
  items,
});

export async function getChecklist(req, res) {
  const { id } = req.params;
  const project = await loadProject(req.db, id);
  await ensureChecklists(project);
  const phases = await loadPhases(req.db, id);
  const rows = await loadItems(req.db, phases.map((p) => p.id));
  const items = await fillMissingNames(rows.map((r) => ({ ...r, checked_by_name: null, checked_by_role: null })), [{ id: 'checked_by', name: 'checked_by_name', role: 'checked_by_role' }]);

  const photoRows = items.length
    ? unwrap(await req.db.from('progress_photos').select('id, checklist_item_id, progress_update_id, storage_path, created_at').in('checklist_item_id', items.map((i) => i.id)).order('created_at'))
    : [];
  // Only the photos of the item's current tick: an undone tick keeps its photos in the report history only.
  const current = new Map(items.map((i) => [i.id, i.progress_update_id]));
  const stale = (r) => r.progress_update_id !== current.get(r.checklist_item_id);
  const proof = photoRows.filter((r) => !stale(r));
  const urls = proof.length ? await signedUrls(PHOTO_BUCKET, proof.map((r) => r.storage_path)) : {};
  const photos = new Map();
  for (const r of proof) {
    const list = photos.get(r.checklist_item_id) ?? [];
    list.push({ id: r.id, url: urls[r.storage_path] ?? null });
    photos.set(r.checklist_item_id, list);
  }

  const out = phases.map((p) =>
    phaseOut(
      p,
      items
        .filter((i) => i.phase_id === p.id)
        .sort((a, b) => a.sequence_no - b.sequence_no)
        .map((i) => ({
          id: i.id,
          sequence_no: i.sequence_no,
          description: i.description,
          points: i.points,
          is_legacy: i.is_legacy,
          checked_at: i.checked_at,
          checked_by_name: i.checked_by_name ?? null,
          note: i.note,
          photos: photos.get(i.id) ?? [],
        })),
    ),
  );
  res.json({ data: { phases: out, locked: Boolean(project.completion_verified_at) } });
}

export async function saveChecklist(req, res) {
  const { id, phaseId } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const phase = (await loadPhases(adminClient, id)).find((p) => p.id === phaseId);
  if (!phase) throw notFound('Phase not found');
  await ensureChecklists(project);
  const existing = await loadItems(adminClient, [phaseId]);
  const items = req.body.items;
  assertValid(checkChecklistSave({ phase, existing, items }));

  const kept = new Set(items.filter((i) => i.id).map((i) => i.id));
  const ticked = new Set(existing.filter((i) => i.checked_at).map((i) => i.id));
  const drop = existing.filter((i) => !kept.has(i.id)).map((i) => i.id);
  // Only items still unticked: one ticked meanwhile is kept (the 048 trigger keeps the phase points right).
  if (drop.length) unwrap(await adminClient.from('phase_checklist_items').delete().in('id', drop).is('checked_at', null));
  // Move kept items out of the way first so re-ordering never collides on (phase_id, sequence_no).
  for (const it of items.filter((i) => i.id)) {
    unwrap(await adminClient.from('phase_checklist_items').update({ sequence_no: 100 + items.indexOf(it) }).eq('id', it.id));
  }
  for (const [i, it] of items.entries()) {
    const row = { sequence_no: i + 1, description: it.description.trim(), points: it.points };
    // A ticked item only moves; an unticked one is rewritten only if nobody ticked it meanwhile.
    if (it.id && ticked.has(it.id)) unwrap(await adminClient.from('phase_checklist_items').update({ sequence_no: row.sequence_no }).eq('id', it.id));
    else if (it.id) unwrap(await adminClient.from('phase_checklist_items').update(row).eq('id', it.id).is('checked_at', null));
    else unwrap(await adminClient.from('phase_checklist_items').insert({ ...row, phase_id: phaseId }));
  }

  await logActivity(req, {
    action: 'checklist.update',
    entityType: 'project',
    entityId: id,
    projectId: id,
    summary: `Updated the checklist of phase "${phase.name}" of ${await projectCode(id)} (${items.length} items)`,
    details: { phase_id: phaseId, items: items.map((i) => ({ description: i.description, points: i.points })) },
  });
  const saved = await loadItems(adminClient, [phaseId]);
  res.json({ data: phaseOut(phase, saved) });
}

export async function checkItem(req, res) {
  const { id, itemId } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const { item, phase, phases } = await loadItemContext(id, itemId);
  const files = req.files || [];
  const { report_date: reportDate, note = '' } = req.body;
  assertValid(checkTick({ project, phase, item, lastReportDate: await lastReportDate(id), reportDate, photoCount: files.length, note }));
  const formats = photoFormats(files);

  const t = tickPatch({ phases, phase, item, note });
  const report = await saveProgressReport({
    req,
    project,
    phases: t.phases,
    reportDate,
    changes: t.changes,
    photos: files.map((file, i) => ({ phaseId: phase.id, itemId: item.id, file, format: formats[i] })),
    setCompletionDate: true,
    beforePhases: async (reportId) => {
      // Only an unticked item is ticked (two ticks at once: the second finds it ticked).
      const done = unwrap(
        await adminClient
          .from('phase_checklist_items')
          .update({ checked_at: reportDate, checked_by: req.user.id, progress_update_id: reportId, note: String(note || '').trim() || null })
          .eq('id', item.id)
          .is('checked_at', null)
          .select('id'),
      );
      if (!done.length) throw conflict('This item is already ticked.');
    },
  });
  res.status(201).json({ data: { ...report, phase_complete: Boolean(report.phases.find((p) => p.id === phase.id)?.points >= Number(phase.weight)) } });
}

export async function uncheckItem(req, res) {
  const { id, itemId } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const { item, phase, phases } = await loadItemContext(id, itemId);
  const reason = req.body.reason.trim();
  assertValid(checkUntick({ phase, item, reason }));
  if (isPhaseComplete(phase)) throw conflict(PHASE_LOCK_MESSAGE);
  const last = await lastReportDate(id);
  const reportDate = last && last > todayIso() ? last : todayIso();

  const u = untickPatch({ phases, phase, item });
  const report = await saveProgressReport({
    req,
    project,
    phases: u.phases,
    reportDate,
    remarks: reason,
    changes: u.changes,
    beforePhases: async () => {
      const done = unwrap(
        await adminClient
          .from('phase_checklist_items')
          .update({ checked_at: null, checked_by: null, progress_update_id: null, note: null, removed_from_scope: false, removed_reason: null })
          .eq('id', item.id)
          .not('checked_at', 'is', null)
          .select('id'),
      );
      if (!done.length) throw conflict('This item is not ticked.');
    },
  });
  res.status(201).json({ data: report });
}

/** Admin: close an open item as removed from scope (054). A progress report without photos, dated like an untick. */
export async function removeFromScope(req, res) {
  const { id, itemId } = req.params;
  const project = await loadProject(adminClient, id);
  assertNotLocked(project);
  const { item, phase, phases } = await loadItemContext(id, itemId);
  const reason = String(req.body.reason || '').trim();
  assertValid(checkRemoveFromScope({ phase, item, reason }));
  const last = await lastReportDate(id);
  const reportDate = last && last > todayIso() ? last : todayIso();

  const t = removePatch({ phases, phase, item, reason });
  const report = await saveProgressReport({
    req,
    project,
    phases: t.phases,
    reportDate,
    remarks: `Removed from scope: ${item.description} — ${reason}`,
    changes: t.changes,
    setCompletionDate: true,
    beforePhases: async (reportId) => {
      const done = unwrap(
        await adminClient
          .from('phase_checklist_items')
          .update({ checked_at: reportDate, checked_by: req.user.id, progress_update_id: reportId, note: null, removed_from_scope: true, removed_reason: reason })
          .eq('id', item.id)
          .is('checked_at', null)
          .select('id'),
      );
      if (!done.length) throw conflict('This item is already done.');
    },
  });
  await logActivity(req, {
    action: 'checklist.remove_from_scope',
    entityType: 'checklist_item',
    entityId: item.id,
    projectId: id,
    summary: `Removed "${item.description}" (${item.points} pts) from the scope of ${await projectCode(id)}: ${reason}`,
    details: { phase_id: phase.id, points: Number(item.points), reason, progress_update_id: report.id ?? null },
  });
  res.status(201).json({ data: report });
}
