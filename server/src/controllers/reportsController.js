/**
 * Visual PDF reports (Manuel Cedric Goco, Leader / Back-end). All staff roles.
 *   GET /reports/flagged.pdf              flagged projects: summary cards, flag charts, table, reasons, decisions, findings
 *   GET /reports/financial.pdf            contract, disbursed, expenses and liquidation per project, with totals
 *   GET /reports/projects/:id/audit.pdf   full audit report of one project
 * Filters (query): flag (flagged report only: default yellow+red; "all" for every project, or one
 * colour), municipality_id, agency_id, contractor_id, status (as the project list).
 * Wet signing (050): loadReport is shared with signedReportsController ("Download for signing").
 * Every PDF ends with Prepared by (the signed-in user: name, position, date and time in Manila)
 * and blank Checked by / Approved by lines, signed and named by hand (the typed signatories setting
 * was retired, 052). The CSV and Excel exports were removed (28 Nov 2026).
 */
import { buildAuditReportPdf, buildFinancialPdf, buildFlaggedProjectsPdf } from '../services/report.js';
import { buildMoaPdf } from '../services/moa.js';
import { MOA_CONTRACTOR_MESSAGE } from '../services/signedReports.js';
import { adminClient } from '../config/supabase.js';
import { fillMissingNames } from '../services/profileNames.js';
import { annexFiles, buildAnnex } from '../services/reportAnnex.js';
import { loadThumbnails } from '../services/reportThumbnails.js';
import { summarizeFinance } from '../services/completion.js';
import { verificationState } from '../services/completionVerification.js';
import { projectLiquidation } from '../services/liquidation.js';
import { badRequest, notFound, unwrap } from '../utils/httpError.js';
import { readAllPages } from '../utils/pagination.js';
import { searchTerm } from '../utils/search.js';
import { loadVerifications } from './completionController.js';
import { loadFinanceOverview, loadReceipts } from './financeController.js';
import { FILTERABLE_STATUSES, applyProjectFilters } from './projectsController.js';

const stamp = () => new Date().toISOString().slice(0, 10);
const RANK = { red: 0, yellow: 1, green: 2 };
const ROLE_TITLE = { admin: 'System Administrator', dpwh_personnel: 'DPWH Personnel', auditor: 'Auditor' };

/** Prepared by: the signed-in user's name and position (role when no position is set), and the time of generation. */
export function preparedBy(user, at = new Date()) {
  return {
    name: user?.profile?.full_name || user?.email || '',
    title: user?.profile?.position || ROLE_TITLE[user?.role] || '',
    at,
  };
}

const FLAG_FILTER_TEXT = { flagged: 'Yellow and Red', all: 'All flags' };
const label = (v) => String(v).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

/**
 * The "Filters" line of a PDF: every filter applyProjectFilters (and the flag filter) applied, by name
 * where the listed rows carry it, so a filtered report never says "None". '' when nothing is filtered.
 */
export function reportFilterText(query = {}, rows = [], flag = null) {
  const first = rows[0] ?? {};
  const named = (key, nameKey, noun) => query[key] && `${noun}: ${first[nameKey] || 'the selected one (no matching projects)'}`;
  const search = searchTerm(query.search);
  return [
    flag && `Flag: ${FLAG_FILTER_TEXT[flag] ?? `${label(flag)} only`}`,
    named('municipality_id', 'municipality_name', 'Municipality'),
    named('barangay_id', 'barangay_name', 'Barangay'),
    named('agency_id', 'agency_name', 'Implementing office'),
    named('contractor_id', 'contractor_name', 'Contractor'),
    FILTERABLE_STATUSES.has(query.status) && `Status: ${label(query.status)}`,
    query.type && `Type: ${label(query.type)}`,
    search && `Search: "${search}"`,
  ]
    .filter(Boolean)
    .join(' · ');
}

function sendPdf(res, filename, doc) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);
}

/** Rows of `table` whose project_id is one of `ids`, every page, in chunks of 100 ids (read as the caller). */
async function byProject(db, table, cols, ids) {
  const out = [];
  for (let i = 0; i < ids.length; i += 100) out.push(...(await readAllPages(() => db.from(table).select(cols).in('project_id', ids.slice(i, i + 100)))));
  return out.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))); // newest first
}

/** The flagged report's projects (every page), with their findings and auditor decisions, newest first. */
export async function loadFlagged(req) {
  const flag = req.query.flag || 'flagged';
  // every page (past the 1000-row cap), then the report's order: Red, Yellow, Green, then by Project ID
  const all = await readAllPages(() => {
    let q = applyProjectFilters(req.db.from('v_project_summary').select('*'), req.query);
    if (flag === 'flagged') q = q.in('current_flag', ['yellow', 'red']);
    else if (flag !== 'all') q = q.eq('current_flag', flag);
    return q;
  });
  const projects = all.sort((a, b) => (RANK[a.current_flag] ?? 3) - (RANK[b.current_flag] ?? 3) || a.project_code.localeCompare(b.project_code));
  const ids = projects.map((p) => p.id);
  const [findings, reviews] = await Promise.all([
    byProject(req.db, 'audit_findings', '*', ids),
    byProject(req.db, 'flag_reviews', '*, auditor:profiles!flag_reviews_auditor_id_fkey(full_name)', ids),
  ]);
  const group = (rows) => rows.reduce((m, r) => ({ ...m, [r.project_id]: [...(m[r.project_id] || []), r] }), {});
  return { projects, findingsByProject: group(findings), reviewsByProject: group(reviews.map(({ auditor, ...r }) => ({ ...r, auditor_name: auditor?.full_name }))), flag };
}

/**
 * Load one report's data (read as the caller) and return how to draw it. Used by the normal downloads
 * and by "Download for signing" (signedReportsController), so a signed copy shows the same figures.
 *   type       'flagged' | 'financial' | 'project_audit' | 'moa' (the project's Memorandum of Agreement, 052)
 *   query      the report filters (flagged / financial)
 *   projectId  the project (project_audit, moa); 404 when the caller cannot see it
 * @returns {Promise<{ filename: string, filterText: string|null, project: object|null, build: (signing?: { refNo: string }) => PDFKit.PDFDocument }>}
 */
export async function loadReport(req, type, { query = {}, projectId = null } = {}) {
  const ctx = { db: req.db, user: req.user, query };
  const by = preparedBy(req.user);
  if (type === 'flagged') {
    const { projects, findingsByProject, reviewsByProject, flag } = await loadFlagged(ctx);
    const filters = reportFilterText(query, projects, flag);
    return {
      filename: `ipmats-flagged-projects-${stamp()}.pdf`,
      filterText: filters,
      project: null,
      build: (signing) => buildFlaggedProjectsPdf({ projects, findingsByProject, reviewsByProject, filters, preparedBy: by, signing }),
    };
  }
  if (type === 'financial') {
    // the same rows and totals as GET /finance/overview
    const { rows, totals } = await loadFinanceOverview(req.db, query);
    const filters = reportFilterText(query, rows);
    return {
      filename: `ipmats-financial-report-${stamp()}.pdf`,
      filterText: filters,
      project: null,
      build: (signing) => buildFinancialPdf({ rows, totals, filters, preparedBy: by, signing }),
    };
  }
  if (type === 'moa') return loadMoa(req, projectId, by);
  if (type !== 'project_audit') throw notFound('Report not found');

  const id = projectId;
  const project = unwrap(await req.db.from('v_project_summary').select('*').eq('id', id).maybeSingle());
  if (!project) throw notFound('Project not found');
  const [phases, findings, reviews, records, history, receipts, verifications] = await Promise.all([
    req.db.from('project_phases').select('*').eq('project_id', id).order('sequence_no').then(unwrap),
    req.db.from('audit_findings').select('*').eq('project_id', id).order('created_at', { ascending: false }).then(unwrap),
    req.db.from('flag_reviews').select('*, auditor:profiles!flag_reviews_auditor_id_fkey(full_name)').eq('project_id', id).order('created_at', { ascending: false }).then(unwrap),
    req.db.from('financial_records').select('*').eq('project_id', id).then(unwrap),
    req.db.from('flag_history').select('*').eq('project_id', id).order('created_at', { ascending: false }).limit(15).then(unwrap),
    loadReceipts(req.db, id),
    loadVerifications(req.db, id),
  ]);
  // the same figures as GET /projects/:id/finance and GET /projects/:id/completion-verification
  const summary = summarizeFinance(project, records);
  const { annex, thumbs } = await loadAnnex(req.db, { phases, records, receipts, reviews, findings });
  return {
    filename: `audit-report-${project.project_code}-${stamp()}.pdf`,
    filterText: null,
    project,
    build: (signing) =>
      buildAuditReportPdf({
        project,
        phases,
        findings,
        reviews: reviews.map(({ auditor, ...r }) => ({ ...r, auditor_name: auditor?.full_name })),
        history,
        finance: { summary, liquidation: projectLiquidation(records, receipts, summary.revised_contract_amount) },
        verification: verificationState(project, verifications),
        annex,
        thumbs,
        preparedBy: by,
        signing,
      }),
  };
}

/** Read a stored file with the service role (the annex thumbnails); throws when it cannot be read. */
async function downloadFile(bucket, path) {
  const { data, error } = await adminClient.storage.from(bucket).download(path);
  if (error || !data) throw new Error(`cannot read ${bucket}/${path}`);
  return Buffer.from(await data.arrayBuffer());
}

/**
 * The annex of the project audit report (2026-12-02): every receipt, the proof photos of the ticked checklist items
 * and the flag-review / finding evidence, with names and small thumbnails, read as the caller (staff RLS).
 */
async function loadAnnex(db, { phases, records, receipts, reviews, findings }) {
  const phaseIds = phases.map((p) => p.id);
  const items = phaseIds.length ? unwrap(await db.from('phase_checklist_items').select('id, phase_id, sequence_no, description, points, checked_at, checked_by, progress_update_id, removed_from_scope, removed_reason').in('phase_id', phaseIds)) : [];
  const ticked = items.filter((i) => i.checked_at);
  const photos = ticked.length
    ? unwrap(await db.from('progress_photos').select('id, checklist_item_id, progress_update_id, storage_path, created_at').in('checklist_item_id', ticked.map((i) => i.id)).order('created_at'))
    : [];
  const [namedReceipts, namedItems, namedFindings] = await Promise.all([
    fillMissingNames(receipts.map((r) => ({ ...r, uploaded_by_name: null, reviewed_by_name: null })), [
      { id: 'uploaded_by', name: 'uploaded_by_name' },
      { id: 'reviewed_by', name: 'reviewed_by_name' },
    ]),
    fillMissingNames(ticked.map((i) => ({ ...i, checked_by_name: null })), [{ id: 'checked_by', name: 'checked_by_name' }]),
    fillMissingNames(findings.map((f) => ({ ...f, recorded_by_name: null })), [{ id: 'auditor_id', name: 'recorded_by_name' }]),
  ]);
  const annex = buildAnnex({
    receipts: namedReceipts,
    records,
    phases,
    items: namedItems,
    photos,
    reviews: reviews.map(({ auditor, ...v }) => ({ ...v, auditor_name: auditor?.full_name ?? null })),
    findings: namedFindings,
  });
  const thumbs = adminClient ? await loadThumbnails(annexFiles(annex), { download: downloadFile }) : new Map();
  return { annex, thumbs };
}

/** The MOA of one project: its summary row and contractor (read as the caller); 400 without a contractor. */
async function loadMoa(req, projectId, by) {
  const project = unwrap(await req.db.from('v_project_summary').select('*').eq('id', projectId).maybeSingle());
  if (!project) throw notFound('Project not found');
  if (!project.contractor_id) throw badRequest(MOA_CONTRACTOR_MESSAGE, [{ field: 'project_id', message: MOA_CONTRACTOR_MESSAGE }]);
  const contractor = unwrap(await req.db.from('contractors').select('id, name, pcab_license_no, address').eq('id', project.contractor_id).maybeSingle()) ?? { name: project.contractor_name };
  return {
    filename: `moa-${project.project_code}-${stamp()}.pdf`,
    filterText: null,
    project,
    build: (signing) => buildMoaPdf({ project, contractor, preparedBy: by, signing }),
  };
}

async function sendReport(req, res, type, opts) {
  const { filename, build } = await loadReport(req, type, opts);
  sendPdf(res, filename, build());
}

export const flaggedPdf = (req, res) => sendReport(req, res, 'flagged', { query: req.query });
export const financialPdf = (req, res) => sendReport(req, res, 'financial', { query: req.query });
export const projectAuditPdf = (req, res) => sendReport(req, res, 'project_audit', { projectId: req.params.id });
