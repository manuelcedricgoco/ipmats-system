/**
 * WEEK 1 — Projects API (Julina Mae Escabosa, Back-end)
 * Register, update, list and view infrastructure projects: identification,
 * implementing office (agency), contractor, location, budget and duration.
 * Reads run as the signed-in user (RLS); writes use the service key after the
 * role check in the route.
 */
import { readAllPages } from '../utils/pagination.js';
import { adminClient } from '../config/supabase.js';
import { addDays } from '../services/completion.js';
import { pagination } from '../utils/pagination.js';
import { changedFields, logActivity } from '../services/activityLog.js';
import { assertCompletionDateEditable } from '../services/completionVerification.js';
import { reevaluate } from '../services/projectEvaluation.js';
import { assertValid, checkContractAmountChange, checkScheduleChange, isLocationChange } from '../services/validationRules.js';
import { OUTSIDE_PROVINCE_MESSAGE, isWithinOccidentalMindoro } from '../utils/geo.js';
import { badRequest, forbidden, notFound, unwrap } from '../utils/httpError.js';

const LIST_COLUMNS =
  'id, project_code, name, project_type, status, approved_budget, contract_amount, notice_to_proceed, duration_days, ' +
  'target_completion_date, actual_completion_date, municipality_id, municipality_name, barangay_id, barangay_name, ' +
  'agency_id, agency_name, contractor_id, contractor_name, updated_at, ' +
  // Week 2
  'overall_progress, phase_count, revised_contract_amount, total_disbursed, remaining_balance, ' +
  // Week 3
  'current_flag, flag_review_status, planned_progress, image_count, latest_inspection_date, ' +
  // 027: status of a non-closed PACC case (staff only; never the case itself)
  'pacc_case_status, ' +
  // 030: Completed – awaiting verification (99%) / Completed – verified (100%)
  'completed_at, completion_verified_at';
export const FILTERABLE_STATUSES = new Set(['not_started', 'ongoing', 'delayed', 'completed']);
/** The search text as the list filter applies it ('' = no search). */
export const searchTerm = (v) => (v ? String(v).replace(/[%,()]/g, ' ').trim() : '');

/** Filters shared by the list endpoint. */
export function applyProjectFilters(query, f) {
  let q = query;
  if (f.municipality_id) q = q.eq('municipality_id', f.municipality_id);
  if (f.barangay_id) q = q.eq('barangay_id', f.barangay_id);
  if (f.agency_id) q = q.eq('agency_id', f.agency_id);
  if (f.contractor_id) q = q.eq('contractor_id', f.contractor_id);
  if (FILTERABLE_STATUSES.has(f.status)) q = q.eq('status', f.status);
  if (f.type) q = q.eq('project_type', f.type);
  if (f.search) {
    const s = searchTerm(f.search);
    if (s) q = q.or(`name.ilike.%${s}%,project_code.ilike.%${s}%,contractor_name.ilike.%${s}%`);
  }
  return q;
}

export async function listProjects(req, res) {
  const { page, pageSize, from, to } = pagination(req.query);
  const sortable = ['updated_at', 'name', 'project_code', 'approved_budget', 'contract_amount', 'duration_days', 'target_completion_date', 'overall_progress', 'total_disbursed'];
  const sort = sortable.includes(req.query.sort) ? req.query.sort : 'updated_at';
  const ascending = req.query.order === 'asc';
  let q = req.db.from('v_project_summary').select(LIST_COLUMNS, { count: 'exact' });
  q = applyProjectFilters(q, req.query).order(sort, { ascending }).range(from, to);
  const { data, count, error } = await q;
  unwrap({ data, error });
  res.json({ data, page, pageSize, total: count ?? 0 });
}

export async function getProject(req, res) {
  const project = unwrap(await req.db.from('v_project_summary').select('*').eq('id', req.params.id).maybeSingle());
  if (!project) throw notFound('Project not found');
  res.json({ data: project });
}

/** Counts and totals of the given projects, including per office (`by_agency`: { count, contract_total }). */
export function statsFromRows(rows) {
  const countBy = (k) => rows.reduce((acc, r) => ({ ...acc, [r[k]]: (acc[r[k]] || 0) + 1 }), {});
  const sum = (k) => rows.reduce((t, r) => t + Number(r[k] || 0), 0);
  const byAgency = {};
  for (const r of rows) {
    const x = (byAgency[r.agency_id] ||= { count: 0, contract_total: 0 });
    x.count += 1;
    x.contract_total += Number(r.contract_amount || 0);
  }
  return {
    total_projects: rows.length,
    by_status: countBy('status'),
    by_type: countBy('project_type'),
    by_agency: byAgency,
    total_approved_budget: sum('approved_budget'),
    total_contract_amount: sum('contract_amount'),
    contractors_with_projects: new Set(rows.map((r) => r.contractor_id).filter(Boolean)).size,
    offices_with_projects: new Set(rows.map((r) => r.agency_id)).size,
    // Week 2
    average_progress: rows.length ? Math.round((sum('overall_progress') / rows.length) * 100) / 100 : 0,
    projects_without_phases: rows.filter((r) => !Number(r.phase_count)).length,
    total_revised_contract: sum('revised_contract_amount'),
    total_disbursed: sum('total_disbursed'),
    total_remaining_balance: sum('remaining_balance'),
  };
}

/** Dashboard numbers (counts and totals of every project the user can see, read page by page). */
export async function projectStats(req, res) {
  const rows = await readAllPages(() =>
    req.db.from('v_project_summary').select('id, status, project_type, approved_budget, contract_amount, agency_id, contractor_id, overall_progress, phase_count, revised_contract_amount, total_disbursed, remaining_balance'),
  );
  res.json({ data: statsFromRows(rows) });
}

/** The barangay an edit leaves on the project: the one sent (null clears it), else the current one. */
export function barangayToCheck(body, current) {
  return body.barangay_id !== undefined ? body.barangay_id : current.barangay_id;
}

async function assertBarangayInMunicipality(barangayId, municipalityId) {
  if (!barangayId) return;
  const b = unwrap(await adminClient.from('barangays').select('municipality_id').eq('id', barangayId).maybeSingle());
  if (!b || b.municipality_id !== municipalityId) throw badRequest('The selected barangay does not belong to the selected municipality.');
}

/** Server-side location rule: the project must be inside Occidental Mindoro (not just the map's view). */
function assertInsideProvince(latitude, longitude) {
  if (!isWithinOccidentalMindoro(latitude, longitude)) {
    throw badRequest(OUTSIDE_PROVINCE_MESSAGE, [{ field: 'latitude', message: OUTSIDE_PROVINCE_MESSAGE }]);
  }
}

export const LOCATION_LOCKED_MESSAGE = 'The project location cannot be changed once 360° photos are on file.';

/** Once 360° photos are on file, nobody may move the project site (027: the Admin included). */
export function assertLocationEditable({ locationChanged, photoCount }) {
  if (locationChanged && photoCount > 0) throw forbidden(LOCATION_LOCKED_MESSAGE);
}

/** Activity-log details of a location move: the old and new coordinates; nothing when the location did not change. */
export function locationMoveDetails(current, patch) {
  if (!isLocationChange(current, patch)) return {};
  return {
    location: {
      from: { latitude: current.latitude, longitude: current.longitude },
      to: { latitude: patch.latitude ?? current.latitude, longitude: patch.longitude ?? current.longitude },
    },
  };
}

async function getProjectOrThrow(id, columns = '*') {
  const data = unwrap(await adminClient.from('projects').select(columns).eq('id', id).maybeSingle());
  if (!data) throw notFound('Project not found');
  return data;
}

export async function createProject(req, res) {
  const body = { ...req.body };
  const statusOverride = ['not_started', 'ongoing'].includes(body.status) ? body.status : undefined;
  if (!statusOverride) delete body.status;
  assertInsideProvince(body.latitude, body.longitude);
  await assertBarangayInMunicipality(body.barangay_id, body.municipality_id);
  if (body.notice_to_proceed && body.duration_days && !body.target_completion_date) {
    body.target_completion_date = addDays(body.notice_to_proceed, body.duration_days);
  }
  const project = unwrap(
    await adminClient
      .from('projects')
      .insert({ ...body, created_by: req.user.id, updated_by: req.user.id })
      .select('id, project_code')
      .single(),
  );
  const evaluation = await reevaluate(project.id, 'project_created', req.user.id, { statusOverride });
  await logActivity(req, {
    action: 'project.create',
    entityType: 'project',
    entityId: project.id,
    projectId: project.id,
    summary: `Registered project ${project.project_code} — ${body.name}`,
    details: { flag: evaluation?.flag ?? null },
  });
  res.status(201).json({ data: { ...project, evaluation } });
}

export async function updateProject(req, res) {
  const { id } = req.params;
  const current = await getProjectOrThrow(id, 'id, municipality_id, barangay_id, notice_to_proceed, duration_days, status, latitude, longitude, actual_completion_date, completion_verified_at, contract_amount, approved_budget');
  // 030: a verified completion cannot be undone by changing the actual completion date.
  assertCompletionDateEditable(current, req.body);
  if (req.body.latitude !== undefined || req.body.longitude !== undefined) {
    assertInsideProvince(req.body.latitude ?? current.latitude, req.body.longitude ?? current.longitude);
  }
  // Once 360° photos exist, nobody may move the project site (027: the Admin included).
  if (isLocationChange(current, req.body)) {
    const { count, error } = await adminClient.from('site_images').select('id', { count: 'exact', head: true }).eq('project_id', id);
    unwrap({ data: null, error });
    assertLocationEditable({ locationChanged: true, photoCount: count ?? 0 });
  }
  const body = { ...req.body };
  // "auto" requests a fresh status evaluation; any other status input is discarded.
  if (body.status === 'auto') {
    if (['suspended', 'terminated'].includes(current.status)) body.status = 'ongoing';
    else delete body.status;
  } else delete body.status;
  if (body.contract_amount !== undefined || body.approved_budget !== undefined) {
    const records = unwrap(await adminClient.from('financial_records').select('record_type, amount').eq('project_id', id));
    assertValid(checkContractAmountChange({ contractAmount: body.contract_amount, approvedBudget: body.approved_budget, current, records }));
  }
  if (body.barangay_id !== undefined || body.municipality_id !== undefined) {
    await assertBarangayInMunicipality(barangayToCheck(body, current), body.municipality_id ?? current.municipality_id);
  }
  const ntp = body.notice_to_proceed ?? current.notice_to_proceed;
  const days = body.duration_days ?? current.duration_days;
  if ((body.notice_to_proceed || body.duration_days) && !body.target_completion_date && ntp && days) {
    body.target_completion_date = addDays(ntp, days);
  }
  if (body.notice_to_proceed !== undefined || body.target_completion_date !== undefined) {
    const [phases, first] = await Promise.all([
      adminClient.from('project_phases').select('name, weight, points, accomplishment, planned_start, planned_end').eq('project_id', id).then(unwrap),
      adminClient.from('progress_updates').select('report_date').eq('project_id', id).order('report_date').limit(1).then(unwrap),
    ]);
    const target = body.target_completion_date ?? (await adminClient.from('projects').select('target_completion_date').eq('id', id).single().then(unwrap)).target_completion_date;
    assertValid(checkScheduleChange({ ntp, target, phases, firstReportDate: first[0]?.report_date ?? null }));
  }
  const before = unwrap(await adminClient.from('projects').select('*').eq('id', id).single());
  unwrap(await adminClient.from('projects').update({ ...body, updated_by: req.user.id }).eq('id', id));
  const evaluation = await reevaluate(id, 'project_updated', req.user.id);
  const changed = changedFields(before, body);
  await logActivity(req, {
    action: 'project.update',
    entityType: 'project',
    entityId: id,
    projectId: id,
    summary: `Updated project ${before.project_code}${changed.length ? ` (${changed.join(', ')})` : ''}`,
    details: { changed, ...locationMoveDetails(current, body) },
  });
  res.json({ data: { id, evaluation } });
}
