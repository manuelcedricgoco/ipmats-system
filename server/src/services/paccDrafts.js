/**
 * Draft PACC cases (migration 058). When a project's system flag turns Red, the system makes a DRAFT case
 * for PACC. The draft holds the Red reasons in plain text; PACC opens a real case from it or dismisses it.
 * Drafts are never shown to staff or the public.
 */
import { adminClient } from '../config/supabase.js';

export const CHARGES_MAX = 4000;

/** Whether a new evaluation should make a draft: the system flag became Red (not still Red after a dismissal). */
export function shouldOpenDraft({ autoFlag, flagChanged }) {
  return autoFlag === 'red' && Boolean(flagChanged);
}

/** Plain-text reasons for the draft, using the Red reasons only. Trimmed to what a case's charges box can hold. */
export function draftReasonText(projectCode, reasons = []) {
  const lines = (Array.isArray(reasons) ? reasons : []).filter((r) => r?.severity === 'red' && r.message).map((r) => `- ${r.message}`);
  return lines.length ? lines.join('\n') : `- The system found a Red reason for ${projectCode}. See the project flag history.`;
}

/** The draft's starting text for the charges box: what the system saw, to be edited by PACC. */
export function draftCharges(projectCode, reasonText) {
  return `Automatic system flag: Red on ${projectCode}. Reasons found by the system:\n${reasonText}`.slice(0, CHARGES_MAX);
}

/**
 * Make a pending draft for a project, unless it already has one or an open case. Best-effort: the caller logs
 * a failure and carries on, so a draft never blocks the flag check.
 */
export async function openDraftForRed({ project, reasons, db = adminClient }) {
  const [pending, open] = await Promise.all([
    db.from('pacc_case_drafts').select('id').eq('project_id', project.id).eq('status', 'pending').limit(1),
    db.from('pacc_cases').select('id').eq('project_id', project.id).in('status', ['under_investigation', 'case_filed']).limit(1),
  ]);
  if (pending.error) throw pending.error;
  if (open.error) throw open.error;
  if (pending.data?.length || open.data?.length) return null;
  const { data, error } = await db
    .from('pacc_case_drafts')
    .insert({ project_id: project.id, project_code: project.project_code, contractor_id: project.contractor_id ?? null, reasons: draftReasonText(project.project_code, reasons) })
    .select('*')
    .single();
  // 23505: another evaluation made the draft at the same moment. Either way there is one pending draft.
  if (error && error.code !== '23505') throw error;
  return data ?? null;
}
