/**
 * PACC portal: the overview pages (all read-only)
 *   GET /pacc/dashboard   headline numbers: projects by system flag, inbox, cases, citizen reports, latest flag alerts
 *   GET /pacc/projects    every project with its system (automatic) flag, reviewed flag, PACC case and open reports
 *   GET /pacc/reports     every citizen report (never the tracking hash), newest first
 *   GET /pacc/alerts      flag alerts: each time the system flag of a project became Yellow or Red
 * PACC sees the system flag as the system computed it (projects.auto_flag), without waiting for the Auditor.
 */
import { adminClient } from '../config/supabase.js';
import { applyProjectFilters } from './projectsController.js';
import { loadInbox } from './paccController.js';
import { reviewedFlagOf } from '../services/citizenReports.js';
import { pagination, readAllPages } from '../utils/pagination.js';
import { unwrap } from '../utils/httpError.js';

export const FLAGS = ['green', 'yellow', 'red'];
const ALERT_FLAGS = ['yellow', 'red'];
const OPEN_CASE = ['under_investigation', 'case_filed'];
const REPORT_STATUSES = ['received', 'under_review', 'closed'];
const CHUNK = 100;
const DAY_MS = 86_400_000;

const PROJECT_COLUMNS =
  'id, project_code, name, project_type, status, municipality_id, municipality_name, barangay_name, agency_name, contractor_id, contractor_name, ' +
  'contract_amount, overall_progress, planned_progress, financial_progress, auto_flag, auto_flag_evaluated_at, current_flag, flag_review_status, ' +
  'pacc_case_status, completion_verified_at, latitude, longitude, updated_at';

/**
 * Flag alerts from the system's flag history (pure): every automatic evaluation whose flag became Yellow or Red, that
 * is, differs from the project's previous automatic flag (a first evaluation that is already Yellow or Red counts).
 * `rows`: flag_history rows { id, project_id, flag, created_at } of source 'auto', in any order.
 * Returns [{ id, project_id, from_flag, to_flag, created_at }], newest first.
 */
export function flagTransitions(rows) {
  const sorted = [...rows].sort((a, b) => (a.project_id === b.project_id ? (a.created_at === b.created_at ? String(a.id).localeCompare(String(b.id)) : a.created_at < b.created_at ? -1 : 1) : a.project_id < b.project_id ? -1 : 1));
  const out = [];
  let prev = null;
  for (const r of sorted) {
    const before = prev && prev.project_id === r.project_id ? prev.flag : null;
    if (ALERT_FLAGS.includes(r.flag) && r.flag !== before) out.push({ id: r.id, project_id: r.project_id, from_flag: before, to_flag: r.flag, created_at: r.created_at });
    prev = r;
  }
  return out.sort((a, b) => (a.created_at === b.created_at ? 0 : a.created_at < b.created_at ? 1 : -1));
}

/** Project details for a list of ids, read in chunks: Map(id → row). */
async function projectInfo(db, ids, columns) {
  const out = new Map();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += CHUNK) {
    const rows = unwrap(await db.from('v_project_summary').select(columns).in('id', unique.slice(i, i + CHUNK)));
    for (const r of rows) out.set(r.id, r);
  }
  return out;
}

/**
 * The flag alerts, newest first, `offset`…`offset + limit`, each with its project and the reasons of that evaluation.
 * Returns { data, total }.
 */
export async function loadAlerts(db, { offset = 0, limit = 25, flag = null } = {}) {
  const history = await readAllPages(() => db.from('flag_history').select('id, project_id, flag, created_at').eq('source', 'auto'));
  let all = flagTransitions(history);
  if (ALERT_FLAGS.includes(flag)) all = all.filter((a) => a.to_flag === flag);
  const page = all.slice(offset, offset + limit);
  if (!page.length) return { data: [], total: all.length };
  const [info, reasons] = await Promise.all([
    projectInfo(db, page.map((a) => a.project_id), 'id, project_code, name, municipality_name, contractor_name, auto_flag, current_flag, pacc_case_status'),
    db.from('flag_history').select('id, reasons').in('id', page.map((a) => a.id)).then(unwrap),
  ]);
  const reasonsOf = new Map(reasons.map((r) => [r.id, (r.reasons || []).filter((x) => ALERT_FLAGS.includes(x.severity))]));
  const data = page
    .filter((a) => info.has(a.project_id))
    .map((a) => {
      const p = info.get(a.project_id);
      return {
        ...a,
        project_code: p.project_code,
        name: p.name,
        municipality_name: p.municipality_name ?? null,
        contractor_name: p.contractor_name ?? null,
        system_flag: p.auto_flag ?? null,
        current_flag: p.current_flag ?? null,
        pacc_case_status: p.pacc_case_status ?? null,
        reasons: reasonsOf.get(a.id) ?? [],
      };
    });
  return { data, total: all.length };
}

/** Headline numbers of the PACC dashboard (pure). `today` is YYYY-MM-DD. */
export function dashboardSummary({ projects, inbox, cases, reports, today }) {
  const bySystemFlag = { green: 0, yellow: 0, red: 0, none: 0 };
  for (const p of projects) bySystemFlag[FLAGS.includes(p.auto_flag) ? p.auto_flag : 'none'] += 1;
  const weekAgo = new Date(Date.parse(`${today}T00:00:00Z`) - 6 * DAY_MS).toISOString().slice(0, 10);
  const casesByStatus = {};
  for (const c of cases) casesByStatus[c.status] = (casesByStatus[c.status] || 0) + 1;
  return {
    projects: projects.length,
    system_flags: bySystemFlag,
    awaiting_auditor: projects.filter((p) => p.auto_flag === 'red' && reviewedFlagOf(p) !== 'red').length,
    inbox: inbox.length,
    inbox_system_red: inbox.filter((x) => x.reasons.includes('system_red')).length,
    open_cases: cases.filter((c) => OPEN_CASE.includes(c.status)).length,
    cases_by_status: casesByStatus,
    open_reports: reports.filter((r) => r.status !== 'closed').length,
    reports_this_week: reports.filter((r) => r.submitted_on >= weekAgo).length,
    reports_total: reports.length,
  };
}

const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());

export async function dashboard(req, res) {
  const db = adminClient ?? req.db;
  const [projects, inbox, cases, reports, alerts] = await Promise.all([
    readAllPages(() => db.from('projects').select('id, auto_flag, current_flag, flag_review_status')),
    loadInbox(db),
    readAllPages(() => db.from('pacc_cases').select('id, status')),
    readAllPages(() => db.from('citizen_reports').select('id, status, submitted_on')),
    loadAlerts(db, { limit: 8 }),
  ]);
  res.json({
    data: {
      ...dashboardSummary({ projects, inbox, cases, reports, today: manilaToday() }),
      inbox_top: inbox.slice(0, 5),
      alerts: alerts.data,
      alerts_total: alerts.total,
    },
  });
}

export async function listProjects(req, res) {
  const { page, pageSize, from, to } = pagination(req.query);
  const sortable = ['updated_at', 'name', 'project_code', 'overall_progress', 'contract_amount'];
  const sort = sortable.includes(req.query.sort) ? req.query.sort : 'project_code';
  let q = req.db.from('v_project_summary').select(PROJECT_COLUMNS, { count: 'exact' });
  q = applyProjectFilters(q, req.query);
  if (FLAGS.includes(req.query.flag)) q = q.eq('auto_flag', req.query.flag);
  if (req.query.case === 'open') q = q.not('pacc_case_status', 'is', null);
  const { data, count, error } = await q.order(sort, { ascending: req.query.order !== 'desc' }).range(from, to);
  unwrap({ data, error });
  // Open citizen reports per project on this page.
  const ids = data.map((p) => p.id);
  const open = new Map();
  for (let i = 0; i < ids.length; i += CHUNK) {
    const rows = unwrap(await req.db.from('citizen_reports').select('project_id').neq('status', 'closed').in('project_id', ids.slice(i, i + CHUNK)));
    for (const r of rows) open.set(r.project_id, (open.get(r.project_id) || 0) + 1);
  }
  res.json({ data: data.map(({ auto_flag, ...p }) => ({ ...p, system_flag: auto_flag ?? null, open_reports: open.get(p.id) || 0 })), page, pageSize, total: count ?? 0 });
}

export async function listReports(req, res) {
  const { page, pageSize, from, to } = pagination(req.query);
  let q = req.db
    .from('citizen_reports')
    .select('id, project_id, project_code, project_name, category, description, status, outcome, case_id, submitted_on', { count: 'exact' });
  if (req.query.status === 'open') q = q.neq('status', 'closed');
  else if (REPORT_STATUSES.includes(req.query.status)) q = q.eq('status', req.query.status);
  if (req.query.category) q = q.eq('category', String(req.query.category));
  if (req.query.project_id) q = q.eq('project_id', String(req.query.project_id));
  const { data, count, error } = await q.order('submitted_on', { ascending: false }).order('id').range(from, to);
  unwrap({ data, error });
  // How many proof photos each report has (the photos themselves open on the project page).
  const files = new Map();
  const ids = data.map((r) => r.id);
  for (let i = 0; i < ids.length; i += CHUNK) {
    const rows = unwrap(await req.db.from('citizen_report_files').select('report_id').in('report_id', ids.slice(i, i + CHUNK)));
    for (const f of rows) files.set(f.report_id, (files.get(f.report_id) || 0) + 1);
  }
  res.json({ data: data.map((r) => ({ ...r, photo_count: files.get(r.id) || 0 })), page, pageSize, total: count ?? 0 });
}

export async function listAlerts(req, res) {
  const { page, pageSize, from } = pagination(req.query);
  const { data, total } = await loadAlerts(req.db, { offset: from, limit: pageSize, flag: req.query.flag });
  res.json({ data, page, pageSize, total });
}
