import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { safe } from '../services/pdfLayout.js';
import { buildAuditReportPdf, buildFinancialPdf, buildFlaggedProjectsPdf, signatureEntries } from '../services/report.js';
import { verificationState } from '../services/completionVerification.js';
import { signingNote } from '../services/signedReports.js';

const collect = (doc) =>
  new Promise((resolve, reject) => {
    const parts = [];
    doc.on('data', (c) => parts.push(c));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });
const pageCount = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;

// pdfkit refuses NaN and Infinity in any coordinate ("unsupported number"), so a chart that divided by
// zero would throw while building the report; every build below completing is that check.

/** The signature block was drawn once, on one page, above the footer, with the closing note under it on the same page. */
const assertSignaturesKept = (doc) => {
  const blocks = doc.layoutBlocks.filter((b) => b.kind === 'signatures');
  assert.equal(blocks.length, 1);
  assert.ok(blocks[0].bottom <= doc.page.height - 60, `signature block ends at ${blocks[0].bottom}, inside the bottom margin`);
  assert.ok(blocks[0].top >= 60);
  // the closing note is drawn after the signatures, on the same page (never alone on a trailing page)
  const notes = doc.layoutBlocks.filter((b) => b.kind === 'note');
  assert.equal(notes.length, 1);
  assert.equal(notes[0].page, blocks[0].page, 'note on the signature page');
  assert.ok(notes[0].top >= blocks[0].bottom);
  assert.ok(notes[0].bottom <= doc.page.height - 60);
};

const project = {
  id: 'p1', project_code: '26OM0332', name: 'Test road', project_type: 'road', municipality_name: 'Mamburao', barangay_name: null,
  latitude: 13.22, longitude: 120.6, status: 'ongoing', current_flag: 'red', auto_flag: 'red', flag_review_status: 'pending',
  audit_status: 'not_audited', overall_progress: 40, planned_progress: 60, financial_progress: 30, approved_budget: 1000000,
  contract_amount: 900000, revised_contract_amount: 900000, total_disbursed: 270000,
  auto_flag_reasons: [{ severity: 'red', check: 'schedule', message: 'Slippage of 20% (planned 60%, actual 40%).' }],
};
const preparedBy = { name: 'Ana Auditor', title: 'Auditor III', at: new Date('2026-11-28T07:05:00Z') };
const signatories = { checked_by: { name: 'Engr. Ramon Cruz', title: 'Chief, Construction Section' }, approved_by: { name: '', title: 'District Engineer' } };
const many = (n) =>
  Array.from({ length: n }, (_, i) => ({
    ...project,
    id: `p${i}`,
    project_code: `26OM${String(i).padStart(4, '0')}`,
    name: i % 5 ? `Road ${i}` : 'Construction of a very long coastal road name that goes on and on with slope protection and drainage, phase two',
    municipality_name: `Town ${i % 14}`,
    current_flag: ['red', 'yellow', 'green', null][i % 4],
  }));
const zeroTotals = { projects: 0, contract_amount: 0, revised_contract_amount: 0, total_obligated: 0, total_disbursed: 0, total_expenses: 0, remaining_balance: 0, utilization_pct: 0, liquidated_amount: 0, unliquidated_amount: 0, liquidated_pct: 0 };
const financeRow = (p, i) => ({ ...p, total_obligated: 0, total_expenses: i % 2 ? 1000 : 0, liquidated_amount: i % 3 ? 1000 : 0, unliquidated_amount: 0, liquidated_pct: i % 3 ? 50 : 0 });

describe('Signature block entries', () => {
  it('uses exactly Prepared by / Checked by / Approved by, with the preparer and the date', () => {
    const e = signatureEntries(preparedBy, signatories);
    assert.deepEqual(e.map((x) => x.label), ['Prepared by', 'Checked by', 'Approved by']);
    assert.equal(e[0].name, 'Ana Auditor');
    assert.equal(e[0].title, 'Auditor III');
    assert.match(e[0].date, /2026/);
    assert.deepEqual([e[1].name, e[1].title], ['Engr. Ramon Cruz', 'Chief, Construction Section']);
    assert.deepEqual([e[2].name, e[2].title, e[2].date], ['', 'District Engineer', undefined]);
  });
  it('gives empty names and titles when no signatories are set (signed by hand)', () => {
    const e = signatureEntries(preparedBy, undefined);
    assert.deepEqual(e.slice(1).map((x) => [x.name, x.title]), [['', ''], ['', '']]);
  });
});

describe('PDF reports (visual)', () => {
  it('flagged projects: no data, one project and many projects; signature block never split', async () => {
    for (const projects of [[], [project], many(40)]) {
      const doc = buildFlaggedProjectsPdf({ projects, findingsByProject: {}, reviewsByProject: {}, filters: 'Yellow and Red', preparedBy, signatories });
      const pdf = await collect(doc);
      assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
      assertSignaturesKept(doc);
      if (projects.length === 40) assert.ok(pageCount(pdf) >= 3, `expected several pages, got ${pageCount(pdf)}`);
    }
  });

  it('flagged projects: the signature block moves whole to the next page wherever the content ends', async () => {
    // card heights vary with the number of reason lines, so the end of the content lands at many places on the page
    for (let n = 3; n <= 4; n += 1) {
      for (let k = 0; k <= 8; k += 1) {
        const reasons = Array.from({ length: k }, (_, i) => ({ severity: 'yellow', check: 'schedule', message: `Reason ${i + 1}` }));
        const projects = many(n).map((p) => ({ ...p, auto_flag_reasons: reasons }));
        const doc = buildFlaggedProjectsPdf({ projects, findingsByProject: {}, reviewsByProject: {}, filters: '', preparedBy, signatories: {} });
        await collect(doc);
        assertSignaturesKept(doc);
      }
    }
  });

  it('financial report: no data (zero totals), one project and many projects', async () => {
    for (const rows of [[], [financeRow(project, 1)], many(45).map(financeRow)]) {
      const totals = rows.length ? { ...zeroTotals, projects: rows.length, contract_amount: 1, revised_contract_amount: 1 } : zeroTotals;
      const doc = buildFinancialPdf({ rows, totals, filters: '', preparedBy, signatories });
      const pdf = await collect(doc);
      assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
      assertSignaturesKept(doc);
    }
  });

  it('financial report: projects with no amounts at all draw an empty chart, not NaN', async () => {
    const rows = many(3).map((p) => ({ ...p, contract_amount: 0, revised_contract_amount: 0, total_disbursed: 0, total_expenses: 0, liquidated_amount: 0, liquidated_pct: 0 }));
    const doc = buildFinancialPdf({ rows, totals: { ...zeroTotals, projects: 3 }, filters: '', preparedBy, signatories });
    await collect(doc);
  });

  it('project audit report: empty sections, and a completed project with phases, finance and verifications', async () => {
    const bare = buildAuditReportPdf({ project, preparedBy, signatories: {} });
    const pdf = await collect(bare);
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    assert.ok(pdf.length > 20000, 'contains the logo and embedded fonts');
    assertSignaturesKept(bare);

    const done = { ...project, status: 'completed', completed_at: '2026-11-10T00:00:00Z', completion_verified_at: null, overall_progress: 99 };
    const phases = Array.from({ length: 9 }, (_, i) => ({ id: `ph${i}`, sequence_no: i + 1, name: `Phase ${i + 1}`, weight: 11, accomplishment: 100 - i, planned_start: i % 3 ? '2026-01-01' : null, planned_end: i % 3 ? '2026-06-01' : null }));
    const doc = buildAuditReportPdf({
      project: done,
      phases,
      findings: [{ title: 'Missing outlet', severity: 'high', action_status: 'open', description: 'Not built', created_at: '2026-11-12T00:00:00Z' }],
      history: [{ created_at: '2026-11-20T00:00:00Z', source: 'system', trigger_event: 'daily_check', flag: 'yellow', project_status: 'completed' }],
      finance: { summary: { revised_contract_amount: 0 }, liquidation: { total_to_liquidate: 0, liquidated: 0, liquidated_pct: 0 } },
      verification: verificationState(done, [{ id: 'v', verifier_role: 'pacc', decision: 'not_yet', verifier_name: 'PACC', created_at: '2026-11-15T00:00:00Z' }]),
      preparedBy,
      signatories,
      today: new Date('2026-11-28'),
    });
    await collect(doc);
    assertSignaturesKept(doc);
  });

  it('a copy for signing carries its ref no. and the signing note; a normal download does not', async () => {
    const refNo = 'RPT-2026-000001';
    const signing = { refNo };
    const builds = [
      (extra) => buildFlaggedProjectsPdf({ projects: [project], filters: '', preparedBy, signatories, ...extra }),
      (extra) => buildFinancialPdf({ rows: [financeRow(project, 1)], totals: { ...zeroTotals, projects: 1 }, filters: '', preparedBy, signatories, ...extra }),
      (extra) => buildAuditReportPdf({ project, preparedBy, signatories, ...extra }),
    ];
    for (const build of builds) {
      const signed = build({ signing });
      await collect(signed);
      assert.equal(signed.reportReference, refNo);
      assert.ok(signed.closingNote.startsWith(signingNote(refNo)), 'the signing note comes first');
      assertSignaturesKept(signed);

      const normal = build({});
      await collect(normal);
      assert.match(normal.reportReference, /^(FPR|FIN|AR)-/);
      assert.ok(!normal.closingNote.includes('sign by hand'));
    }
  });

  it('spells out characters the PDF font cannot draw', () => {
    assert.equal(safe('₱1,000'), 'PHP 1,000');
    assert.equal(safe('RED → GREEN'), 'RED to GREEN');
    assert.equal(safe(null), '—');
  });
});
