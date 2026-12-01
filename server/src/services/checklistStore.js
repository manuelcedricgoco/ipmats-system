/**
 * Phase checklists (048) in the database: seeding the first checklist of every phase and reading
 * them back. Writes use the service role (adminClient); the rules are in services/checklist.js.
 */
import { adminClient } from '../config/supabase.js';
import { unwrap } from '../utils/httpError.js';
import { seedItems } from './checklist.js';

export const ITEM_COLS = 'id, phase_id, sequence_no, description, points, is_legacy, checked_at, checked_by, progress_update_id, note, removed_from_scope, removed_reason, created_at';

/** Items of the given phases, in phase and sequence order. */
export async function loadItems(db, phaseIds) {
  if (!phaseIds.length) return [];
  return unwrap(await db.from('phase_checklist_items').select(ITEM_COLS).in('phase_id', phaseIds).order('phase_id').order('sequence_no'));
}

/** The latest report that changed the phase (its date and id), else the latest report of the project. */
function lastChange(reports, phaseId) {
  const own = reports.find((r) => (r.phase_changes || []).some((c) => c.phase_id === phaseId));
  return own || reports[0] || null;
}

/**
 * Give every phase of the project that has no checklist its first one (services/checklist.js seedItems):
 * points reported before 048 become one ticked legacy item. Safe to run concurrently: a second seeder
 * of the same phase loses on the (phase_id, sequence_no) key and its insert is ignored.
 */
export async function ensureChecklists(project) {
  const phases = unwrap(await adminClient.from('project_phases').select('id, name, weight, points, accomplishment').eq('project_id', project.id));
  if (!phases.length) return;
  const items = await loadItems(adminClient, phases.map((p) => p.id));
  const has = new Set(items.map((i) => i.phase_id));
  const missing = phases.filter((p) => !has.has(p.id));
  if (!missing.length) return;

  const reports = unwrap(
    await adminClient
      .from('progress_updates')
      .select('id, report_date, phase_changes')
      .eq('project_id', project.id)
      .order('report_date', { ascending: false })
      .order('created_at', { ascending: false }),
  );
  for (const phase of missing) {
    const last = lastChange(reports, phase.id);
    const rows = seedItems(project.project_type, phase, last?.report_date ?? null).map((it, i) => ({
      phase_id: phase.id,
      sequence_no: i + 1,
      description: it.description,
      points: it.points,
      is_legacy: it.is_legacy,
      checked_at: it.checked_at,
      progress_update_id: it.is_legacy ? last?.id ?? null : null,
    }));
    if (!rows.length) continue;
    const { error } = await adminClient.from('phase_checklist_items').insert(rows);
    if (error && error.code !== '23505') unwrap({ data: null, error });
  }
}
