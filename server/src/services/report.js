/**
 * Visual PDF reports (InfraWatch PH letterhead, charts, coloured flag badges, summary cards and a
 * Prepared by / Checked by / Approved by signature block):
 *   buildFlaggedProjectsPdf   flagged projects: summary cards, flag donut, flags per municipality, table, details
 *   buildFinancialPdf         budgets, disbursements and liquidation per project, with totals (landscape)
 *   buildAuditReportPdf       one project: facts, completion label, phase progress, finance and liquidation,
 *                             flag and history, findings, completion verifications
 * Layout and chart drawing live in pdfLayout.js (geometry in pdfCharts.js). Numbers come from the
 * same loaders and helpers as the API (finance overview, liquidation, completion label).
 */
import { behindSchedule, completionLabel, phaseDone, phasePoints, plannedPhaseProgress } from './completion.js';
import { flagsByMunicipality, topBy } from './pdfCharts.js';
import { COLORS, FLAG_FILL, FLAG_STYLE, Report, SERIES, fmt, safe } from './pdfLayout.js';
import { signingNote } from './signedReports.js';

const DISCLAIMER =
  'Automatic flags are a monitoring aid computed from data submitted by DPWH personnel (schedule, phase accomplishment, ' +
  'payments and 360° site photos). They do not replace an engineering inspection or a formal audit. ' +
  'A 360° image documents visible site conditions only.';
const FINANCE_NOTE =
  'Liquidated amounts count accepted receipts only, capped at each disbursement or expense; submitted and returned receipts ' +
  'are not counted. Fund utilization is disbursed ÷ revised contract amount (contract + variation orders).';

const flagCell = (f) => (f ? { flag: f, text: FLAG_STYLE[f]?.label } : { text: 'Not evaluated', color: COLORS.muted });
const slippageColor = (s) => (s > 15 ? FLAG_STYLE.red.color : s > 5 ? FLAG_STYLE.yellow.color : FLAG_STYLE.green.color);
const severityStyle = {
  low: { color: '#334155', tint: '#e2e8f0' },
  medium: { color: FLAG_STYLE.yellow.color, tint: FLAG_STYLE.yellow.tint },
  high: { color: FLAG_STYLE.red.color, tint: FLAG_STYLE.red.tint },
  critical: { color: '#ffffff', tint: '#7f1d1d' },
};
/** Status as the portal shows it: "Completed – awaiting verification" / "Completed – verified" for a Completed project. */
const statusText = (p) => completionLabel(p) ?? fmt.label(p.status);
/** The flag the public portal shows (migration 051): the current flag right away (the Auditor's decision once reviewed). */
const publicFlagText = (p) => (p.current_flag ? FLAG_STYLE[p.current_flag].label : 'Not evaluated');
const FLAG_SERIES = [
  { key: 'red', label: 'Red', color: FLAG_FILL.red },
  { key: 'yellow', label: 'Yellow', color: FLAG_FILL.yellow },
  { key: 'green', label: 'Green', color: FLAG_FILL.green },
  { key: 'none', label: 'Not evaluated', color: FLAG_FILL.none },
];

/** Prepared by (who generates the report), then blank Checked by / Approved by lines signed and named by hand. */
export function signatureEntries(preparedBy = {}) {
  return [
    { label: 'Prepared by', name: preparedBy.name || '', title: preparedBy.title || '', date: preparedBy.at ? fmt.dateTime(preparedBy.at) : '' },
    { label: 'Checked by', name: '', title: '' },
    { label: 'Approved by', name: '', title: '' },
  ];
}

const preparedText = (preparedBy = {}) => [preparedBy.name, preparedBy.title].filter(Boolean).join(', ') || '—';

/** `signing` ({ refNo }): a copy for wet signing carries the signing's ref no. instead of the usual reference. */
function newReport(opts, preparedBy, signing) {
  return new Report({ ...opts, ...(signing?.refNo ? { reference: signing.refNo } : {}), generatedBy: preparedText(preparedBy), generatedAt: preparedBy?.at ? new Date(preparedBy.at) : new Date() });
}

function finish(r, { preparedBy, note: closing, signing }) {
  // a copy for signing says, first, how to sign and upload it
  const note = signing?.refNo ? [signingNote(signing.refNo), closing].filter(Boolean).join('\n\n') : closing;
  // the closing note stays on the signature block's page (never alone on a trailing page)
  r.signatureBlock(signatureEntries(preparedBy), { keepWith: note ? r.noteHeight(note) + 2 : 0 });
  if (note) r.note(note);
  return r.end();
}

// ---------------------------------------------------------------------------------------------
// Flagged projects
// ---------------------------------------------------------------------------------------------

const MAX_MUNICIPALITY_ROWS = 12;

/** Flags per municipality as chart rows (the rest folded into "Other"). */
function municipalityRows(projects) {
  const all = flagsByMunicipality(projects);
  const rows = all.length > MAX_MUNICIPALITY_ROWS ? all.slice(0, MAX_MUNICIPALITY_ROWS - 1) : all;
  if (all.length > MAX_MUNICIPALITY_ROWS) {
    const rest = all.slice(MAX_MUNICIPALITY_ROWS - 1);
    const add = (k) => rest.reduce((s, r) => s + r[k], 0);
    rows.push({ label: `Other (${rest.length})`, red: add('red'), yellow: add('yellow'), green: add('green'), none: add('none') });
  }
  return rows.map((r) => ({ label: r.label, values: FLAG_SERIES.map((f) => r[f.key]) }));
}

/**
 * @param {object} data { projects, findingsByProject, reviewsByProject, filters, preparedBy: { name, title, at } }
 * @returns {PDFKit.PDFDocument} stream – pipe it to the response
 */
export function buildFlaggedProjectsPdf({ projects, findingsByProject = {}, reviewsByProject = {}, filters, preparedBy, signing }) {
  const r = newReport(
    {
      title: 'Audit Report of Flagged Projects',
      docType: 'FLAGGED PROJECTS REPORT',
      reference: `FPR-${fmt.stamp()}`,
      subtitle: 'Infrastructure projects flagged by the automatic checks, with the flag reasons, the auditor decisions and the audit findings.',
      meta: [['Filters', filters || 'None']],
    },
    preparedBy,
    signing,
  );
  const count = (f) => projects.filter((p) => (f === 'none' ? !['green', 'yellow', 'red'].includes(p.current_flag) : p.current_flag === f)).length;
  const pending = projects.filter((p) => p.flag_review_status === 'pending' && p.current_flag && p.current_flag !== 'green').length;
  r.kpis([
    { label: 'Projects listed', value: String(projects.length), hint: 'Matching the filters' },
    { label: 'Red · investigation', value: String(count('red')), color: FLAG_STYLE.red.color },
    { label: 'Yellow · attention', value: String(count('yellow')), color: FLAG_STYLE.yellow.color },
    { label: 'Green · on track', value: String(count('green')), color: FLAG_STYLE.green.color },
    { label: 'Awaiting review', value: String(pending), color: COLORS.brand, hint: 'No auditor decision yet' },
  ]);

  const munis = municipalityRows(projects);
  const chartH = Math.max(118, Report.stackedBarsHeight(munis.length));
  r.charts([
    {
      title: 'Projects by flag',
      width: 1,
      height: chartH,
      draw: (box) =>
        r.donut(box, {
          items: FLAG_SERIES.map((f) => ({ label: f.label, value: count(f.key), color: f.color })),
          centerValue: String(projects.length),
          centerLabel: projects.length === 1 ? 'project' : 'projects',
          emptyText: 'No projects',
        }),
    },
    {
      title: 'Flags per municipality',
      width: 1.25,
      height: chartH,
      draw: (box) => r.stackedBars(box, { rows: munis, series: FLAG_SERIES, emptyText: 'No projects match the selected filters.' }),
    },
  ]);

  r.section('Summary of flagged projects');
  r.table(
    [
      { header: 'Project ID', width: 1.25, value: (p) => ({ text: p.project_code, bold: true }) },
      { header: 'Project', width: 3, value: (p) => p.name },
      { header: 'Municipality', width: 1.2, value: (p) => p.municipality_name },
      { header: 'Status', width: 1.2, value: statusText },
      { header: 'Actual / planned', width: 1.25, align: 'right', value: (p) => `${fmt.pct(p.overall_progress)} / ${fmt.pct(p.planned_progress)}` },
      { header: 'Flag', width: 0.95, value: (p) => flagCell(p.current_flag) },
      { header: 'Review', width: 1.05, value: (p) => fmt.label(p.flag_review_status) },
    ],
    projects,
    { emptyText: 'No projects match the selected filters.', fontSize: 7.8 },
  );

  if (projects.length) r.section('Project details');
  for (const p of projects) {
    const reasons = (p.auto_flag_reasons || []).filter((x) => x.severity === 'yellow' || x.severity === 'red');
    const review = (reviewsByProject[p.id] || [])[0];
    const findings = findingsByProject[p.id] || [];
    r.card({
      accent: FLAG_STYLE[p.current_flag]?.color,
      title: `${p.project_code} — ${p.name}`,
      badges: [
        flagCell(p.current_flag).flag ? { text: `${FLAG_STYLE[p.current_flag].label} FLAG`, flag: p.current_flag } : { text: 'NOT EVALUATED', style: { color: COLORS.muted, tint: '#e2e8f0' } },
        { text: statusText(p).toUpperCase(), style: { color: COLORS.brand, tint: COLORS.brandTint } },
        { text: `AUDIT: ${fmt.label(p.audit_status).toUpperCase()}`, style: { color: '#334155', tint: '#e2e8f0' } },
      ],
      fields: [
        ['Location / contractor', `${p.municipality_name} · ${p.contractor_name || 'No contractor yet'}`],
        ['Progress', `${fmt.pct(p.overall_progress)} done, ${fmt.pct(p.planned_progress)} planned · paid ${fmt.peso(p.total_disbursed)} of ${fmt.peso(p.revised_contract_amount)}`],
        ['Flag', `${p.current_flag ? FLAG_STYLE[p.current_flag].label : 'Not evaluated'} (automatic ${String(p.auto_flag || '—').toUpperCase()}, review ${fmt.label(p.flag_review_status)}) · public portal shows ${publicFlagText(p)}`],
        ['Flag reasons', reasons.length ? reasons.map((x) => `[${x.severity.toUpperCase()}] ${x.message}`).join('\n') : 'None'],
        [
          'Auditor decision',
          review
            ? `${fmt.label(review.decision)} ${String(review.auto_flag).toUpperCase()} to ${String(review.final_flag).toUpperCase()} by ${review.auditor_name || 'Auditor'} on ${fmt.date(review.created_at)}: ${review.reason}`
            : 'Awaiting auditor review',
        ],
        [
          'Audit findings',
          findings.length
            ? findings.map((f) => `${f.title} (${fmt.label(f.severity)}, ${fmt.label(f.action_status)}${f.due_date ? `, due ${fmt.date(f.due_date)}` : ''}): ${f.description}`).join('\n')
            : 'None recorded',
        ],
      ],
    });
  }
  return finish(r, { preparedBy, note: DISCLAIMER, signing });
}

// ---------------------------------------------------------------------------------------------
// Financial report
// ---------------------------------------------------------------------------------------------

export const FINANCE_CHART_TOP = 8;
const toLiquidate = (x) => Number(x.total_disbursed || 0) + Number(x.total_expenses || 0);
const MONEY_SERIES = [
  { label: 'Revised contract', color: SERIES.contract },
  { label: 'Disbursed + expenses', color: SERIES.disbursed },
  { label: 'Liquidated', color: SERIES.liquidated },
];

/**
 * @param {object} data { rows, totals } as GET /finance/overview returns them, plus { filters, preparedBy }
 */
export function buildFinancialPdf({ rows, totals, filters, preparedBy, signing }) {
  const r = newReport(
    {
      title: 'Financial Report of Infrastructure Projects',
      docType: 'FINANCIAL REPORT',
      reference: `FIN-${fmt.stamp()}`,
      subtitle: 'Contract amounts, disbursements, expenses and their liquidation with accepted receipts, per project.',
      meta: [['Filters', filters || 'None']],
      layout: 'landscape',
    },
    preparedBy,
    signing,
  );
  const t = totals;
  r.kpis([
    { label: 'Contract amount', value: fmt.peso(t.contract_amount), hint: `${t.projects} project${t.projects === 1 ? '' : 's'}` },
    { label: 'Revised contract', value: fmt.peso(t.revised_contract_amount), hint: 'With variation orders' },
    { label: 'Disbursed', value: fmt.peso(t.total_disbursed), hint: `${fmt.pct(t.utilization_pct)} utilization` },
    { label: 'Expenses', value: fmt.peso(t.total_expenses), hint: 'Other project expenses' },
    { label: 'Liquidated', value: fmt.peso(t.liquidated_amount), color: FLAG_STYLE.green.color, hint: 'Accepted receipts' },
    { label: 'Unliquidated', value: fmt.peso(t.unliquidated_amount), color: Number(t.unliquidated_amount) > 0 ? FLAG_STYLE.yellow.color : COLORS.navy, hint: 'Still to be liquidated' },
    { label: '% liquidated', value: fmt.pct(t.liquidated_pct), hint: 'Of disbursed + expenses' },
  ]);

  const top = topBy(rows, (x) => x.revised_contract_amount, FINANCE_CHART_TOP).filter((x) => Number(x.revised_contract_amount) > 0 || toLiquidate(x) > 0);
  r.charts([
    {
      title: rows.length > FINANCE_CHART_TOP ? `Top ${FINANCE_CHART_TOP} projects by revised contract amount` : 'Projects by revised contract amount',
      height: Report.groupedBarsHeight(top.length),
      draw: (box) =>
        r.groupedBars(box, {
          rows: top.map((x) => ({ label: `${x.project_code} ${x.name}`, values: [x.revised_contract_amount, toLiquidate(x), x.liquidated_amount] })),
          series: MONEY_SERIES,
        }),
    },
  ]);

  r.section('Finance and liquidation per project');
  r.paragraph('Amounts in Philippine pesos (PHP).', { size: 8, color: COLORS.muted });
  const money = (key, opts = {}) => ({ header: opts.header, width: 1.05, align: 'right', value: (x) => ({ text: fmt.amount(x[key]), bold: x.isTotal }) });
  r.table(
    [
      { header: 'Project', width: 2.45, value: (x) => ({ text: x.isTotal ? x.name : `${x.project_code} ${x.name}`, bold: x.isTotal }) },
      { header: 'Municipality', width: 0.85, value: (x) => (x.isTotal ? ' ' : x.municipality_name) },
      money('contract_amount', { header: 'Contract' }),
      money('revised_contract_amount', { header: 'Revised contract' }),
      money('total_obligated', { header: 'Obligated' }),
      money('total_disbursed', { header: 'Disbursed' }),
      money('total_expenses', { header: 'Expenses' }),
      money('liquidated_amount', { header: 'Liquidated' }),
      money('unliquidated_amount', { header: 'Unliquidated' }),
      { header: 'Liquidated %', width: 0.75, align: 'right', value: (x) => ({ text: fmt.pct(x.liquidated_pct), bold: x.isTotal }) },
    ],
    rows.length ? [...rows, { isTotal: true, name: `Total (${rows.length} project${rows.length === 1 ? '' : 's'})`, ...t, liquidated_pct: t.liquidated_pct }] : [],
    { emptyText: 'No projects match the selected filters.', fontSize: 7.2 },
  );
  return finish(r, { preparedBy, note: FINANCE_NOTE, signing });
}

// ---------------------------------------------------------------------------------------------
// One project's audit report
// ---------------------------------------------------------------------------------------------

const DECISION_TEXT = { verified: 'Verified', not_yet: 'Not yet' };
const VERIFIER_TEXT = { auditor: 'Auditor', pacc: 'PACC' };

/**
 * @param {object} data { project, phases, findings, reviews, history,
 *   finance: { summary, liquidation } (as GET /projects/:id/finance computes them),
 *   verification: verificationState(...), preparedBy, today }
 * @returns {PDFKit.PDFDocument} stream – pipe it to the response
 */
export function buildAuditReportPdf({ project: p, phases = [], findings = [], reviews = [], history = [], finance, verification, preparedBy, signing, annex = null, thumbs = new Map(), today = new Date() }) {
  const r = newReport(
    {
      title: p.name,
      docType: 'PROJECT AUDIT REPORT',
      reference: `AR-${p.project_code}-${fmt.stamp()}`,
      subtitle: `${p.barangay_name ? `Barangay ${p.barangay_name}, ` : ''}${p.municipality_name}, Occidental Mindoro`,
      meta: [['Project ID', p.project_code]],
    },
    preparedBy,
    signing,
  );

  const planned = Number(p.planned_progress || 0);
  const actual = Number(p.overall_progress || 0);
  const slip = behindSchedule(p); // 0 for a Completed project (030: 99% awaiting verification vs a plan of 100%)
  const flag = p.current_flag;
  const label = completionLabel(p);
  const fin = finance?.summary ?? {};
  const liq = finance?.liquidation ?? {};
  r.kpis([
    { label: 'Flag', value: flag ? FLAG_STYLE[flag].label : 'NOT EVALUATED', color: flag ? FLAG_STYLE[flag].color : COLORS.muted, hint: `${fmt.label(p.flag_review_status)} · automatic ${String(p.auto_flag || '—').toUpperCase()}` },
    { label: 'Progress', value: fmt.pct(actual), hint: label ?? `Planned ${fmt.pct(planned)} as of today` },
    { label: 'Ahead / behind plan', value: `${slip > 0 ? '' : slip < 0 ? '+' : ''}${Math.abs(slip).toFixed(2)} pts`, color: slippageColor(slip), hint: slip > 15 ? 'Behind schedule (severe)' : slip > 5 ? 'Behind schedule' : slip > 0 ? 'Slightly behind (within 5 pts)' : 'On or ahead of schedule' },
    { label: 'Disbursed', value: fmt.pct(p.financial_progress), hint: `${fmt.peso(p.total_disbursed)} paid` },
    { label: 'Liquidated', value: fmt.pct(liq.liquidated_pct ?? 0), color: FLAG_STYLE.green.color, hint: 'Of disbursed + expenses' },
  ]);

  r.section('Project profile');
  r.keyValue([
    ['Project ID', p.project_code],
    ['Project type', fmt.label(p.project_type)],
    ['Implementing office', p.agency_name],
    ['Contractor', p.contractor_name || 'Not yet awarded'],
    ['Contract reference', p.contract_ref_no],
    ['Fund source', p.fund_source],
    ['Location', `${p.barangay_name ? `Brgy. ${p.barangay_name}, ` : ''}${p.municipality_name}`],
    ['Coordinates', `${Number(p.latitude).toFixed(6)}, ${Number(p.longitude).toFixed(6)}`],
    ['Notice to proceed', fmt.date(p.notice_to_proceed)],
    ['Contract duration', p.duration_days ? `${p.duration_days} calendar days` : '—'],
    ['Target completion', fmt.date(p.target_completion_date)],
    ['Actual completion', fmt.date(p.actual_completion_date)],
    ['Project status', statusText(p)],
    ['Audit status', fmt.label(p.audit_status)],
  ]);

  r.section('Construction phases');
  // 035: points done out of each phase's weight, and where the schedule says it should be today.
  const pointsText = (done, weight) => `${done} / ${Number(weight)}`;
  const plannedPoints = (ph) => {
    const pc = plannedPhaseProgress(ph, today);
    return pc == null ? '—' : pointsText(Math.round((Number(ph.weight) * pc) / 100), ph.weight);
  };
  r.table(
    [
      { header: 'No.', width: 0.45, align: 'center', value: (ph) => ph.sequence_no },
      { header: 'Phase', width: 3, value: (ph) => ({ text: ph.name, bold: true }) },
      { header: 'Points done', width: 1, align: 'right', value: (ph) => ({ text: pointsText(phasePoints(ph), ph.weight), color: phaseDone(ph) ? FLAG_STYLE.green.color : COLORS.text }) },
      { header: 'Planned today', width: 1, align: 'right', value: plannedPoints },
      { header: 'Planned schedule', width: 2, value: (ph) => `${fmt.date(ph.planned_start)} – ${fmt.date(ph.planned_end)}` },
      { header: 'Actual schedule', width: 2, value: (ph) => (ph.actual_start ? `${fmt.date(ph.actual_start)} – ${ph.actual_end ? fmt.date(ph.actual_end) : 'ongoing'}` : 'Not started') },
    ],
    phases,
    { emptyText: 'No construction phases have been set up for this project.' },
  );

  r.section('Finance and liquidation');
  const moneyRows = [
    { label: 'Revised contract', values: [fin.revised_contract_amount], color: SERIES.contract },
    { label: 'Disbursed + expenses', values: [Number(liq.total_to_liquidate ?? 0)], color: SERIES.disbursed },
    { label: 'Liquidated', values: [liq.liquidated], color: SERIES.liquidated },
  ];
  r.charts([
    {
      title: 'Contract, payments and liquidation',
      height: Report.groupedBarsHeight(3, 1, false),
      draw: (box) => r.groupedBars(box, { rows: moneyRows, series: [{ label: 'Amount', color: SERIES.contract }], legend: false }),
    },
  ]);
  const amountRow = (item, value, bold = false) => [item, value, bold];
  r.table(
    [
      { header: 'Item', width: 3, value: (x) => ({ text: x[0], bold: x[2] }) },
      { header: 'Amount', width: 2, align: 'right', value: (x) => ({ text: x[1], bold: x[2] }) },
    ],
    [
      amountRow('Approved budget for the contract (ABC)', fmt.peso(fin.approved_budget)),
      amountRow('Contract amount', fmt.peso(fin.contract_amount)),
      amountRow('Variation orders', fmt.peso(fin.variation_orders)),
      amountRow('Revised contract amount', fmt.peso(fin.revised_contract_amount), true),
      amountRow('Total obligated', fmt.peso(fin.total_obligated)),
      amountRow('Total disbursed', fmt.peso(fin.total_disbursed)),
      amountRow('Other expenses', fmt.peso(fin.total_expenses)),
      amountRow('Remaining balance (revised contract − disbursed)', fmt.peso(fin.remaining_balance), true),
      amountRow('Fund utilization (disbursed / revised contract)', fmt.pct(fin.utilization_pct)),
      amountRow('To liquidate (disbursed + expenses)', fmt.peso(liq.total_to_liquidate)),
      amountRow('Liquidated (accepted receipts)', fmt.peso(liq.liquidated)),
      amountRow('Unliquidated', fmt.peso(liq.unliquidated), true),
      amountRow('Liquidated %', fmt.pct(liq.liquidated_pct)),
      amountRow('Receipts: accepted / submitted / returned', `${liq.accepted_count ?? 0} / ${liq.submitted_count ?? 0} / ${liq.returned_count ?? 0}`),
      ...(liq.over_liquidated ? [amountRow('Accepted receipts above the record amounts (not counted)', fmt.peso(liq.over_liquidated_by))] : []),
    ],
  );

  r.section('Flag and automatic checks');
  r.keyValue([
    ['Current flag', flag ? FLAG_STYLE[flag].label : 'Not evaluated'],
    ['Automatic flag', p.auto_flag ? FLAG_STYLE[p.auto_flag]?.label ?? String(p.auto_flag).toUpperCase() : 'Not evaluated'],
    ['Auditor review', fmt.label(p.flag_review_status)],
    ['Public portal shows', publicFlagText(p)],
    ['Last automatic check', fmt.dateTime(p.auto_flag_evaluated_at)],
  ]);
  const reasons = (p.auto_flag_reasons || []).filter((x) => x.severity !== 'info');
  r.table(
    [
      { header: 'Severity', width: 1, value: (x) => flagCell(x.severity) },
      { header: 'Check', width: 1.6, value: (x) => ({ text: fmt.label(x.check), bold: true }) },
      { header: 'Finding', width: 5, value: (x) => x.message },
    ],
    reasons,
    { emptyText: `No issues detected. Last automatic check: ${fmt.dateTime(p.auto_flag_evaluated_at)}.` },
  );

  r.section('Auditor flag decisions');
  if (!reviews.length) r.paragraph('No auditor decision has been recorded for this project yet.', { color: COLORS.muted, size: 8.5 });
  for (const v of reviews) {
    r.card({
      accent: FLAG_STYLE[v.final_flag]?.color,
      title: `${fmt.label(v.decision)} — ${fmt.dateTime(v.created_at)}`,
      badges: [
        { text: `AUTOMATIC ${String(v.auto_flag).toUpperCase()}`, flag: v.auto_flag },
        { text: `FINAL ${String(v.final_flag).toUpperCase()}`, flag: v.final_flag },
      ],
      fields: [
        ['Auditor', v.auditor_name || 'Auditor'],
        ['Reason', v.reason],
        ...(v.evidence_path ? [['Evidence', 'Attached in the system (audit-evidence storage)']] : []),
      ],
    });
  }

  r.section('Audit findings and corrective actions');
  if (!findings.length) r.paragraph('No audit findings have been recorded for this project.', { color: COLORS.muted, size: 8.5 });
  for (const f of findings) {
    r.card({
      accent: severityStyle[f.severity]?.tint === '#7f1d1d' ? '#7f1d1d' : severityStyle[f.severity]?.color,
      title: f.title,
      badges: [
        { text: `${String(f.severity).toUpperCase()} SEVERITY`, style: severityStyle[f.severity] },
        { text: fmt.label(f.action_status).toUpperCase(), style: { color: COLORS.brand, tint: COLORS.brandTint } },
        ...(f.due_date ? [{ text: `DUE ${fmt.date(f.due_date).toUpperCase()}`, style: { color: '#334155', tint: '#e2e8f0' } }] : []),
      ],
      fields: [
        ['Description', f.description],
        ...(f.recommendation ? [['Recommendation', f.recommendation]] : []),
        ...(f.corrective_action ? [['Corrective action', f.corrective_action]] : []),
        ['Recorded', fmt.dateTime(f.created_at)],
      ],
    });
  }

  r.section('Completion verification');
  const v = verification ?? { is_completed: p.status === 'completed', label, history: [] };
  r.keyValue([
    ['Status', v.label || (v.is_completed ? label : `Not completed (${fmt.label(p.status)})`)],
    ['Completed on', fmt.dateTime(v.completed_at)],
    ['Auditor decision', v.auditor ? `${DECISION_TEXT[v.auditor.decision] ?? fmt.label(v.auditor.decision)} — ${fmt.date(v.auditor.created_at)}` : 'None yet'],
    ['PACC decision', v.pacc ? `${DECISION_TEXT[v.pacc.decision] ?? fmt.label(v.pacc.decision)} — ${fmt.date(v.pacc.created_at)}` : 'None yet'],
    ['Verified on', fmt.dateTime(v.completion_verified_at)],
    ['Progress shown', `${fmt.pct(actual)}${v.is_completed && !v.completion_verified_at ? ' (at most 99% until verified)' : ''}`],
  ]);
  r.table(
    [
      { header: 'Date and time', width: 1.6, value: (x) => fmt.dateTime(x.created_at) },
      { header: 'Verifier', width: 0.9, value: (x) => VERIFIER_TEXT[x.verifier_role] ?? fmt.label(x.verifier_role) },
      { header: 'Decision', width: 0.9, value: (x) => ({ text: DECISION_TEXT[x.decision] ?? fmt.label(x.decision), color: x.decision === 'verified' ? FLAG_STYLE.green.color : COLORS.text, bold: true }) },
      { header: 'By', width: 1.4, value: (x) => x.verifier_name || '—' },
      { header: 'Note', width: 3, value: (x) => `${x.note || ''}${x.counts === false ? `${x.note ? ' ' : ''}(before the current completion; does not count)` : ''}` || '—' },
    ],
    v.history || [],
    { emptyText: 'No completion verification has been recorded for this project.' },
  );

  r.section('Flag history (latest checks)');
  r.table(
    [
      { header: 'Date and time', width: 1.7, value: (h) => fmt.dateTime(h.created_at) },
      { header: 'Source', width: 1, value: (h) => fmt.label(h.source) },
      { header: 'Trigger', width: 1.9, value: (h) => fmt.label(h.trigger_event) },
      { header: 'Flag', width: 0.9, value: (h) => flagCell(h.flag) },
      { header: 'Project status', width: 1.2, value: (h) => fmt.label(h.project_status) },
    ],
    history.slice(0, 15),
    { emptyText: 'No flag history yet.' },
  );

  if (annex) drawAnnex(r, annex, thumbs);
  return finish(r, { preparedBy, note: DISCLAIMER, signing });
}

// ---------------------------------------------------------------------------------------------
// Annex (2026-12-02): the receipts and evidence behind the figures, for the Auditor's verification
// ---------------------------------------------------------------------------------------------

const THUMB_W = 92;
const THUMB_H = 64;
const ANNEX_NOTE =
  'Thumbnails are for reference. The full-size files are in IPMATS under the same reference (Ref.); the Auditor verifies them there. ' +
  'Only accepted receipts count as liquidated.';

/** One thumbnail box: the image, or a short reason in a grey box (PDF file, not available, over the limit). */
function thumbBox(r, x, y, thumb) {
  if (Buffer.isBuffer(thumb)) {
    try {
      r.doc.image(thumb, x, y, { fit: [THUMB_W, THUMB_H], align: 'center', valign: 'center' });
      r.doc.rect(x, y, THUMB_W, THUMB_H).lineWidth(0.4).stroke(COLORS.border);
      return;
    } catch {
      /* fall through to the text box */
    }
  }
  const text = thumb === 'pdf' ? 'PDF file: open it in IPMATS' : thumb === 'limit' ? 'Not shown (thumbnail limit)' : 'File not available';
  r.doc.rect(x, y, THUMB_W, THUMB_H).fill(COLORS.brandTint);
  r.font('Body', 7, COLORS.muted).text(text, x + 6, y + THUMB_H / 2 - 8, { width: THUMB_W - 12, align: 'center' });
}

const thumbOf = (thumbs, f) => (f ? thumbs.get(`${f.bucket}:${f.path}`) ?? null : null);

/** A row kept on one page: text lines on the right of one thumbnail, or under-text thumbnails (checklist photos). */
function annexRow(r, { thumbs = [], lines, thumbsBelow = false }) {
  const textW = thumbsBelow ? r.width : r.width - THUMB_W - 12;
  const textH = lines.length * 11 + 2;
  const h = thumbsBelow ? textH + (thumbs.length ? THUMB_H + 6 : 0) : Math.max(THUMB_H, textH);
  r.ensureSpace(h + 10);
  const top = r.y;
  const tx = thumbsBelow ? r.left : r.left + THUMB_W + 12;
  lines.forEach(([kind, text, color], i) => {
    r.font(kind, i === 0 ? 8.6 : 7.8, color ?? (i === 0 ? COLORS.text : COLORS.muted)).text(safe(text), tx, top + i * 11, { width: textW, height: 10, ellipsis: true, lineBreak: false });
  });
  if (thumbsBelow) thumbs.forEach((t, i) => thumbBox(r, r.left + i * (THUMB_W + 8), top + textH + 2, t));
  else thumbBox(r, r.left, top, thumbs[0]);
  const bottom = top + h;
  r.blocks.push({ kind: 'annex-row', page: r.page, top, bottom });
  r.doc.moveTo(r.left, bottom + 5).lineTo(r.left + r.width, bottom + 5).lineWidth(0.4).stroke(COLORS.border);
  r.y = bottom + 10;
}

function drawAnnex(r, annex, thumbs) {
  const statusColor = (status) => (status === 'accepted' ? FLAG_STYLE.green.color : status === 'returned' ? FLAG_STYLE.red.color : COLORS.text);

  r.section(`Annex A — Receipts (${annex.receipts.length})`);
  if (!annex.receipts.length) r.paragraph('No receipts have been uploaded for this project.', { color: COLORS.muted });
  for (const x of annex.receipts) {
    annexRow(r, {
      thumbs: [thumbOf(thumbs, x.file)],
      lines: [
        ['Bold', `Ref. ${x.ref} · ${fmt.peso(x.amount)} · receipt dated ${fmt.date(x.date)}`],
        ['Semibold', x.statusText, statusColor(x.status)],
        ['Body', `Liquidates: ${x.recordText}`],
        ['Body', x.description || '—'],
        ['Body', `Uploaded by ${x.uploadedBy}${x.reviewedBy ? ` · reviewed by ${x.reviewedBy}${x.reviewedAt ? `, ${fmt.date(x.reviewedAt)}` : ''}` : ''}`],
      ],
    });
  }

  r.section(`Annex B — Progress proof photos (${annex.items.length} completed checklist item${annex.items.length === 1 ? '' : 's'})`);
  if (!annex.items.length) r.paragraph('No checklist items have been completed yet.', { color: COLORS.muted });
  for (const x of annex.items) {
    annexRow(r, {
      thumbsBelow: true,
      thumbs: x.files.slice(0, 3).map((f) => thumbOf(thumbs, f)),
      lines: x.removedReason
        ? [
            ['Bold', `${x.phase} · ${x.description}`],
            ['Semibold', `Removed from scope (${x.points} pts counted, no work done): ${x.removedReason}`, COLORS.text],
            ['Body', `Ref. ${x.ref} · closed ${fmt.date(x.date)} by ${x.by}`],
          ]
        : [
            ['Bold', `${x.phase} · ${x.description}`],
            ['Body', `Ref. ${x.ref} · ${x.points} pts · done ${fmt.date(x.date)} by ${x.by}${x.files.length ? '' : ' · no photos on file'}`],
          ],
    });
  }

  r.section(`Annex C — Flag-review and finding evidence (${annex.evidence.length})`);
  if (!annex.evidence.length) r.paragraph('No evidence files are attached to flag reviews or findings.', { color: COLORS.muted });
  for (const x of annex.evidence) {
    annexRow(r, {
      thumbs: [thumbOf(thumbs, x.file)],
      lines: [
        ['Bold', x.title],
        ['Body', `Ref. ${x.ref} · ${fmt.dateTime(x.date)} · ${x.by}`],
      ],
    });
  }
  r.paragraph(ANNEX_NOTE, { size: 7.8, color: COLORS.muted });
}
