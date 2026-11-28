/**
 * Visual PDF reports (Manuel Cedric Goco, Leader / Back-end). All staff roles.
 *   GET /reports/flagged.pdf              flagged projects: summary cards, flag charts, table, reasons, decisions, findings
 *   GET /reports/financial.pdf            contract, disbursed, expenses and liquidation per project, with totals
 *   GET /reports/projects/:id/audit.pdf   full audit report of one project
 * Filters (query): flag (flagged report only: default yellow+red; "all" for every project, or one
 * colour), municipality_id, agency_id, contractor_id, status (as the project list).
 * Every PDF ends with Prepared by (the signed-in user: name, position, date and time in Manila)
 * and the Checked by / Approved by set by the System Administrator (system_settings
 * `report_signatories`). The CSV and Excel exports were removed (28 Nov 2026).
 */
import { buildAuditReportPdf, buildFinancialPdf, buildFlaggedProjectsPdf } from '../services/report.js';
import { summarizeFinance } from '../services/completion.js';
import { verificationState } from '../services/completionVerification.js';
import { projectLiquidation } from '../services/liquidation.js';
import { getReportSignatories } from '../services/settings.js';
import { notFound, unwrap } from '../utils/httpError.js';
import { loadBidding } from './biddingController.js';
import { loadVerifications } from './completionController.js';
import { loadFinanceOverview, loadReceipts } from './financeController.js';
import { applyProjectFilters } from './projectsController.js';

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

const filterText = (req, flag = null) =>
  [
    flag && (flag === 'flagged' ? 'Yellow and Red' : flag === 'all' ? 'All flags' : `${flag} only`),
    req.query.municipality_id && 'one municipality',
    req.query.agency_id && 'one implementing office',
    req.query.contractor_id && 'one contractor',
    req.query.status && `status ${req.query.status}`,
  ]
    .filter(Boolean)
    .join(', ');

function sendPdf(res, filename, doc) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  doc.pipe(res);
}

async function loadFlagged(req) {
  let q = req.db.from('v_project_summary').select('*');
  q = applyProjectFilters(q, req.query);
  const flag = req.query.flag || 'flagged';
  if (flag === 'flagged') q = q.in('current_flag', ['yellow', 'red']);
  else if (flag !== 'all') q = q.eq('current_flag', flag);
  const projects = unwrap(await q).sort((a, b) => (RANK[a.current_flag] ?? 3) - (RANK[b.current_flag] ?? 3) || a.project_code.localeCompare(b.project_code));
  const ids = projects.map((p) => p.id);
  const [findings, reviews] = ids.length
    ? await Promise.all([
        req.db.from('audit_findings').select('*').in('project_id', ids).order('created_at', { ascending: false }).then(unwrap),
        req.db.from('flag_reviews').select('*, auditor:profiles!flag_reviews_auditor_id_fkey(full_name)').in('project_id', ids).order('created_at', { ascending: false }).then(unwrap),
      ])
    : [[], []];
  const group = (rows) => rows.reduce((m, r) => ({ ...m, [r.project_id]: [...(m[r.project_id] || []), r] }), {});
  return { projects, findingsByProject: group(findings), reviewsByProject: group(reviews.map(({ auditor, ...r }) => ({ ...r, auditor_name: auditor?.full_name }))), flag };
}

export async function flaggedPdf(req, res) {
  const [{ projects, findingsByProject, reviewsByProject, flag }, { signatories }] = await Promise.all([loadFlagged(req), getReportSignatories(req.db)]);
  sendPdf(
    res,
    `ipmats-flagged-projects-${stamp()}.pdf`,
    buildFlaggedProjectsPdf({ projects, findingsByProject, reviewsByProject, filters: filterText(req, flag), preparedBy: preparedBy(req.user), signatories }),
  );
}

export async function financialPdf(req, res) {
  // the same rows and totals as GET /finance/overview
  const [{ rows, totals }, { signatories }] = await Promise.all([loadFinanceOverview(req.db, req.query), getReportSignatories(req.db)]);
  sendPdf(res, `ipmats-financial-report-${stamp()}.pdf`, buildFinancialPdf({ rows, totals, filters: filterText(req), preparedBy: preparedBy(req.user), signatories }));
}

export async function projectAuditPdf(req, res) {
  const { id } = req.params;
  const project = unwrap(await req.db.from('v_project_summary').select('*').eq('id', id).maybeSingle());
  if (!project) throw notFound('Project not found');
  const [phases, findings, reviews, records, history, receipts, bidding, verifications, { signatories }] = await Promise.all([
    req.db.from('project_phases').select('*').eq('project_id', id).order('sequence_no').then(unwrap),
    req.db.from('audit_findings').select('*').eq('project_id', id).order('created_at', { ascending: false }).then(unwrap),
    req.db.from('flag_reviews').select('*, auditor:profiles!flag_reviews_auditor_id_fkey(full_name)').eq('project_id', id).order('created_at', { ascending: false }).then(unwrap),
    req.db.from('financial_records').select('*').eq('project_id', id).then(unwrap),
    req.db.from('flag_history').select('*').eq('project_id', id).order('created_at', { ascending: false }).limit(15).then(unwrap),
    loadReceipts(req.db, id),
    loadBidding(req.db, id),
    loadVerifications(req.db, id),
    getReportSignatories(req.db),
  ]);
  // the same figures as GET /projects/:id/finance and GET /projects/:id/completion-verification
  const summary = summarizeFinance(project, records);
  sendPdf(
    res,
    `audit-report-${project.project_code}-${stamp()}.pdf`,
    buildAuditReportPdf({
      project,
      phases,
      findings,
      reviews: reviews.map(({ auditor, ...r }) => ({ ...r, auditor_name: auditor?.full_name })),
      history,
      finance: { summary, liquidation: projectLiquidation(records, receipts, summary.revised_contract_amount) },
      bidding,
      verification: verificationState(project, verifications),
      preparedBy: preparedBy(req.user),
      signatories,
    }),
  );
}
