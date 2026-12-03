/**
 * PACC draft cases (migration 058): PACC reads the drafts the system made from Red flags, then opens a case
 * (with the charges PACC wrote) or dismisses the draft with a note. PACC only.
 */
import { adminClient } from '../config/supabase.js';
import { logPacc } from '../services/paccActivity.js';
import { conflict, notFound, unwrap } from '../utils/httpError.js';

const OPEN_CASE_EXISTS = 'This project already has an open PACC case.';

async function pendingDraft(draftId) {
  const draft = unwrap(await adminClient.from('pacc_case_drafts').select('*').eq('id', draftId).maybeSingle());
  if (!draft) throw notFound('Draft not found');
  if (draft.status !== 'pending') throw conflict('This draft was already decided.');
  return draft;
}

export async function listDrafts(req, res) {
  const rows = unwrap(
    await req.db
      .from('pacc_case_drafts')
      .select('id, project_id, project_code, contractor_id, reasons, created_at, contractor:contractors(name), project:projects(name)')
      .eq('status', 'pending')
      .order('created_at', { ascending: false }),
  );
  res.json({ data: rows.map(({ contractor, project, ...d }) => ({ ...d, contractor_name: contractor?.name ?? null, project_name: project?.name ?? null })) });
}

export async function acceptDraft(req, res) {
  const draft = await pendingDraft(req.params.draftId);
  const project = unwrap(await adminClient.from('projects').select('id, project_code, name').eq('id', draft.project_id).maybeSingle());
  if (!project) throw notFound('Project not found');
  const contractor = draft.contractor_id
    ? unwrap(await adminClient.from('contractors').select('name').eq('id', draft.contractor_id).maybeSingle())
    : null;
  const cs = unwrap(
    await adminClient
      .from('pacc_cases')
      .insert({
        project_id: project.id,
        project_code: project.project_code,
        project_name: project.name,
        contractor_id: draft.contractor_id,
        contractor_name: contractor?.name ?? null,
        charges: req.body.charges,
        status: 'under_investigation',
        opened_by: req.user.id,
      })
      .select('id')
      .single(),
    { conflictMessage: OPEN_CASE_EXISTS, foreignKeyMessage: 'Contractor not found.' },
  );
  unwrap(
    await adminClient
      .from('pacc_case_drafts')
      .update({ status: 'accepted', case_id: cs.id, decided_by: req.user.id, decided_at: new Date().toISOString() })
      .eq('id', draft.id),
  );
  await logPacc(req, {
    action: 'case.create',
    entityType: 'case',
    entityId: cs.id,
    projectId: project.id,
    summary: `Opened a PACC case on ${project.project_code} from the automatic Red draft.`,
  });
  res.status(201).json({ data: { case_id: cs.id } });
}

export async function dismissDraft(req, res) {
  const draft = await pendingDraft(req.params.draftId);
  unwrap(
    await adminClient
      .from('pacc_case_drafts')
      .update({ status: 'dismissed', decision_note: req.body.note, decided_by: req.user.id, decided_at: new Date().toISOString() })
      .eq('id', draft.id),
  );
  await logPacc(req, {
    action: 'draft.dismiss',
    entityType: 'project',
    entityId: draft.project_id,
    projectId: draft.project_id,
    summary: `Dismissed the automatic Red draft on ${draft.project_code}.`,
    details: { note: req.body.note },
  });
  res.json({ data: { id: draft.id, status: 'dismissed' } });
}
