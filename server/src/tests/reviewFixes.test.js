// Fixes from the 1 Dec 2026 system review.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { compareFlagQueue } from '../controllers/flagsController.js';
import { barangayToCheck } from '../controllers/projectsController.js';

describe('project edit: barangay check', () => {
  const current = { barangay_id: 12, municipality_id: 3 };
  it('a cleared barangay (null) is not replaced by the old one when the municipality changes', () => {
    assert.equal(barangayToCheck({ municipality_id: 5, barangay_id: null }, current), null);
  });
  it('keeps the current barangay when the edit does not send one', () => {
    assert.equal(barangayToCheck({ municipality_id: 3 }, current), 12);
    assert.equal(barangayToCheck({ barangay_id: 40 }, current), 40);
  });
});

describe('flag review queue order', () => {
  const row = (project_code, current_flag, flag_review_status) => ({ project_code, current_flag, flag_review_status });
  it('Red first, pending before reviewed within a colour, then by project code', () => {
    const rows = [row('B', 'red', 'confirmed'), row('C', 'red', 'pending'), row('A', 'red', 'pending'), row('D', 'yellow', 'pending'), row('E', null, 'pending')];
    assert.deepEqual([...rows].sort(compareFlagQueue).map((r) => r.project_code), ['A', 'C', 'B', 'D', 'E']);
    assert.equal(compareFlagQueue(row('A', 'red', 'pending'), row('A', 'red', 'pending')), 0);
  });
});

describe('decimal places (2026-12-02 review)', async () => {
  const { phaseMaterialCreate, phaseMaterialEntry } = await import('../routes/schemas.js');
  const { atMostDecimals } = await import('../utils/decimals.js');
  it('accepts ordinary decimals that floating-point multiplication gets wrong', () => {
    for (const v of [32.3, 16.1, 2.01, 1.005, 4.02, 0.001]) assert.equal(atMostDecimals(v, 3), true, String(v));
    for (const v of [0.57, 12.3456, 99.99]) assert.equal(atMostDecimals(v, 4), true, String(v));
    assert.equal(atMostDecimals(1.0001, 3), false);
    assert.equal(atMostDecimals(0.12345, 4), false);
  });
  it('the material schemas take 32.3 and 16.1', () => {
    const id = '11111111-0000-4000-8000-000000000001';
    assert.equal(phaseMaterialCreate.safeParse({ phase_id: id, name: 'Cement', unit: 'bag', planned_quantity: 32.3 }).success, true);
    assert.equal(phaseMaterialEntry.safeParse({ entry_date: '2026-11-01', entry_type: 'usage', quantity: 16.1 }).success, true);
  });
});

describe('reported purchased quantity (2026-12-02 review)', async () => {
  const { purchasedByMaterial } = await import('../controllers/phaseMaterialsController.js');
  it('counts submitted and accepted receipts, never returned ones (a corrected re-upload is not counted twice)', () => {
    const items = [
      { phase_material_id: 'm1', receipt_id: 'r1', purchase_quantity: '10' },
      { phase_material_id: 'm1', receipt_id: 'r2', purchase_quantity: '10' },
      { phase_material_id: 'm1', receipt_id: 'r3', purchase_quantity: '2.5' },
    ];
    const status = new Map([['r1', 'returned'], ['r2', 'submitted'], ['r3', 'accepted']]);
    assert.equal(purchasedByMaterial(items, status).get('m1'), 12.5);
  });
});

describe('financial record amount is in centavos (2026-12-02 review)', async () => {
  const { financialRecord } = await import('../routes/schemas.js');
  const rec = (amount) => financialRecord.safeParse({ record_type: 'disbursement', amount, record_date: '2026-11-01' });
  it('rounds to centavos before the checks, so the cap sees what the database stores', () => {
    assert.equal(rec(1000.005).data.amount, 1000.01);
    assert.equal(rec('250.4'.concat('9')).data.amount, 250.49);
  });
  it('an amount that rounds to 0.00 is refused with a clear message', () => {
    const r = rec(0.004);
    assert.equal(r.success, false);
    assert.match(r.error.issues[0].message, /zero/);
  });
});

describe('"today" is the Manila day everywhere (2026-12-02 review)', async () => {
  const { toDate, computePlannedProgress } = await import('../services/completion.js');
  const { evaluateProject } = await import('../services/flagDetection.js');
  it('a timestamp maps to its calendar day in Asia/Manila', () => {
    assert.equal(toDate(new Date('2026-11-30T22:30:00Z')).toISOString().slice(0, 10), '2026-12-01');
    assert.equal(toDate('2026-11-30T22:30:00Z').toISOString().slice(0, 10), '2026-12-01');
    assert.equal(toDate('2026-12-01').toISOString().slice(0, 10), '2026-12-01');
  });
  it('the 01:15 Manila daily check sees a target of yesterday as passed', () => {
    const project = { notice_to_proceed: '2026-01-01', target_completion_date: '2026-12-01', status: 'ongoing', overall_progress: 97, contract_amount: 0, approved_budget: 0 };
    const res = evaluateProject({ project, phases: [], today: new Date('2026-12-01T17:15:00Z') });
    assert.ok(res.reasons.some((r) => r.code === 'TARGET_DATE_PASSED'), JSON.stringify(res.reasons.map((r) => r.code)));
  });
  it('planned progress: undated phases follow the project line instead of inflating the dated ones', () => {
    const project = { notice_to_proceed: '2026-01-01', target_completion_date: '2026-12-31' };
    const phases = [
      { weight: 10, planned_start: '2026-01-01', planned_end: '2026-01-31' },
      { weight: 70 },
      { weight: 20 },
    ];
    // 2026-02-15: dated phase 100% of 10 pts; the other 90 pts follow NTP→target (45 / 364 days ≈ 12.4%) → ≈ 21
    const planned = computePlannedProgress(project, phases, '2026-02-15');
    assert.ok(planned >= 20 && planned <= 22, String(planned));
  });
});

describe('money rules also hold after deletes and contract edits (2026-12-02 review)', async () => {
  const { checkContractAmountChange, checkRecordDelete } = await import('../services/validationRules.js');
  const records = [
    { id: 'vo', record_type: 'variation_order', amount: 100000 },
    { id: 'd1', record_type: 'disbursement', amount: 1050000 },
  ];
  it('deleting a variation order cannot leave the disbursements above the revised contract', () => {
    const p = checkRecordDelete({ project: { contract_amount: 1000000 }, record: records[0], records });
    assert.equal(p.length, 1);
    assert.match(p[0].message, /disbursed/);
    assert.deepEqual(checkRecordDelete({ project: { contract_amount: 1000000 }, record: records[1], records }), []);
  });
  it('lowering the contract re-checks the 10% variation-order cap', () => {
    const vo = [{ record_type: 'variation_order', amount: 100000 }];
    assert.equal(checkContractAmountChange({ contractAmount: 950000, records: vo }).length, 1);
    assert.deepEqual(checkContractAmountChange({ contractAmount: 1000000, records: vo }), []);
  });
  it('the approved budget (ABC) cannot go below the contract when only one of them is edited', () => {
    assert.equal(checkContractAmountChange({ approvedBudget: 900000, current: { contract_amount: 950000 }, records: [] }).length, 1);
    assert.equal(checkContractAmountChange({ contractAmount: 1200000, current: { approved_budget: 1000000 }, records: [] }).length, 1);
    assert.deepEqual(checkContractAmountChange({ approvedBudget: 1000000, current: { contract_amount: 950000 }, records: [] }), []);
  });
});

describe('photo reuse: the later upload is the copy (2026-12-02 review)', async () => {
  const { findReusedHashes } = await import('../services/projectEvaluation.js');
  const { findNearDuplicates } = await import('../services/perceptualHash.js');
  // project A uploaded on Nov 10; B copied it on Nov 12 but typed an earlier inspection date (Nov 9)
  const a = { id: 'a', project_id: 'A', file_hash: 'h', phash: 'ffff0000ffff0000', inspection_date: '2026-11-10', created_at: '2026-11-10T02:00:00Z' };
  const b = { id: 'b', project_id: 'B', file_hash: 'h', phash: 'ffff0000ffff0000', inspection_date: '2026-11-09', created_at: '2026-11-12T02:00:00Z' };
  it('the copier is flagged, not the original, whatever inspection date is typed', () => {
    assert.deepEqual([...findReusedHashes([b], [a])], ['h']);
    assert.deepEqual([...findReusedHashes([a], [b])], []);
    assert.deepEqual([...findNearDuplicates([b], [a])], ['b']);
    assert.deepEqual([...findNearDuplicates([a], [b])], []);
  });
});

describe('activity log areas cover every staff action (2026-12-02 review)', async () => {
  const { ACTIVITY_AREAS } = await import('../controllers/systemController.js');
  it('signed reports / MOA, checklist ticks, completion and materials can be filtered', () => {
    for (const area of ['report', 'checklist', 'completion', 'phase_material']) assert.ok(ACTIVITY_AREAS.includes(area), area);
  });
});

describe('supporting documents: the bytes must match the type (2026-12-02 review)', async () => {
  const { documentBytesMatch } = await import('../services/imageFormat.js');
  const PDF = Buffer.from('%PDF-1.7 x');
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]);
  const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0]);
  const OLE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
  it('accepts real PDF, image, Word and Excel files', () => {
    assert.equal(documentBytesMatch(PDF, 'application/pdf'), true);
    assert.equal(documentBytesMatch(PNG, 'image/png'), true);
    assert.equal(documentBytesMatch(ZIP, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), true);
    assert.equal(documentBytesMatch(OLE, 'application/vnd.ms-excel'), true);
  });
  it('refuses a file whose bytes are not what it claims (e.g. a script renamed .pdf)', () => {
    assert.equal(documentBytesMatch(Buffer.from('<script>alert(1)</script>'), 'application/pdf'), false);
    assert.equal(documentBytesMatch(PDF, 'image/png'), false);
  });
});

describe('owner decisions (2026-12-02): additive VOs only count toward the 10% cap', async () => {
  const { checkFinancialRecord, checkContractAmountChange } = await import('../services/validationRules.js');
  const project = { id: 'p', notice_to_proceed: '2026-03-01', target_completion_date: '2026-12-31', contract_amount: 1000000, approved_budget: 1100000 };
  const records = [{ record_type: 'variation_order', amount: 100000 }];
  const vo = (amount) => checkFinancialRecord({ project, records, record: { record_type: 'variation_order', amount, record_date: '2026-11-01' }, now: '2026-11-18' });
  it('a deductive VO is allowed when the additive VOs are already at 10%', () => assert.deepEqual(vo(-20000), []));
  it('another additive VO is still refused', () => assert.match(vo(1).map((p) => p.message).join(' '), /10%/));
  it('deductive VOs do not count when the contract is lowered', () => {
    assert.deepEqual(checkContractAmountChange({ contractAmount: 1000000, records: [...records, { record_type: 'variation_order', amount: -50000 }] }), []);
  });
});

describe('owner decision 2026-12-02: the actual completion date comes from the final tick', async () => {
  const { assertCompletionDateEditable } = await import('../services/completionVerification.js');
  it('cannot be typed on an unverified project either; resending the same value is fine', () => {
    const project = { completion_verified_at: null, actual_completion_date: null };
    assert.throws(() => assertCompletionDateEditable(project, { actual_completion_date: '2026-06-01' }), (e) => e.status === 400 && /final checklist/.test(e.message));
    assert.doesNotThrow(() => assertCompletionDateEditable(project, { actual_completion_date: null, name: 'x' }));
    assert.doesNotThrow(() => assertCompletionDateEditable({ actual_completion_date: '2026-11-15' }, { actual_completion_date: '2026-11-15' }));
  });
});

describe('owner decision 2026-12-02: NTP / target edits cannot conflict with finished work', async () => {
  const { checkScheduleChange } = await import('../services/validationRules.js');
  const phases = [
    { name: 'Site Preparation', weight: 10, points: 10, planned_start: '2026-06-14', planned_end: '2026-07-31' },
    { name: 'Earthworks', weight: 20, points: 5, planned_start: '2026-08-01', planned_end: '2026-12-31' },
  ];
  it('the target cannot move before the planned end of a completed phase', () => {
    const p = checkScheduleChange({ ntp: '2026-06-14', target: '2026-06-30', phases, firstReportDate: '2026-07-01' });
    assert.ok(p.some((x) => /Site Preparation/.test(x.message)));
  });
  it('the NTP cannot move after a completed phase starts, or after the first progress report', () => {
    assert.ok(checkScheduleChange({ ntp: '2026-07-01', target: '2027-04-10', phases, firstReportDate: null }).some((x) => x.field === 'notice_to_proceed'));
    assert.ok(checkScheduleChange({ ntp: '2026-07-05', target: '2027-04-10', phases: [], firstReportDate: '2026-07-01' }).some((x) => /progress report/.test(x.message)));
  });
  it('an unfinished phase does not block (it can still be re-planned)', () => {
    assert.deepEqual(checkScheduleChange({ ntp: '2026-06-14', target: '2026-10-31', phases, firstReportDate: '2026-07-01' }), []);
  });
});

describe('no silent 1000-row / 100-project caps (2026-12-02)', async () => {
  const { statsFromRows } = await import('../controllers/projectsController.js');
  const { pickLatest, chunks } = await import('../controllers/mapController.js');
  it('project stats count and total every project per office', () => {
    const rows = Array.from({ length: 1500 }, (_, i) => ({ agency_id: i % 3, contract_amount: 100, status: 'ongoing', approved_budget: 0, overall_progress: 0, phase_count: 1 }));
    const s = statsFromRows(rows);
    assert.equal(s.total_projects, 1500);
    assert.deepEqual(s.by_agency['0'], { count: 500, contract_total: 50000 });
  });
  it('the latest photo per project wins whatever order the rows come in', () => {
    const rows = [
      { project_id: 'a', inspection_date: '2026-01-01', created_at: '2026-01-01T00:00:00Z', storage_path: 'old' },
      { project_id: 'a', inspection_date: '2026-03-01', created_at: '2026-03-01T00:00:00Z', storage_path: 'new' },
      { project_id: 'a', inspection_date: '2026-03-01', created_at: '2026-02-28T00:00:00Z', storage_path: 'same-day-earlier' },
    ];
    assert.equal(pickLatest(rows).a.storage_path, 'new');
  });
  it('long id lists are split for the query string', () => {
    assert.deepEqual(chunks([1, 2, 3, 4, 5], 2), [[1, 2], [3, 4], [5]]);
  });
});

describe('obligated can never be more than the revised contract amount', async () => {
  const { checkFinancialRecord, checkRecordDelete, checkContractAmountChange } = await import('../services/validationRules.js');
  const project = { id: 'p', notice_to_proceed: '2026-03-01', target_completion_date: '2026-12-31', contract_amount: 1000000, approved_budget: 1100000 };
  const records = [{ id: 'o', record_type: 'obligation', amount: 1000000 }];
  const vo = (amount) => checkFinancialRecord({ project, records, record: { record_type: 'variation_order', amount, record_date: '2026-11-01' }, now: '2026-11-18' });
  it('a deductive VO that would drop the revised amount below the obligated amount is refused', () => {
    assert.match(vo(-50000).map((p) => p.message).join(' '), /obligated/);
  });
  it('a deductive VO that keeps the revised amount at or above the obligated amount is allowed', () => {
    assert.deepEqual(checkFinancialRecord({ project, records: [{ id: 'o', record_type: 'obligation', amount: 900000 }], record: { record_type: 'variation_order', amount: -50000, record_date: '2026-11-01' }, now: '2026-11-18' }), []);
  });
  it('deleting an additive VO that the obligations depend on is refused', () => {
    const recs = [{ id: 'vo', record_type: 'variation_order', amount: 100000 }, { id: 'o', record_type: 'obligation', amount: 1100000 }];
    assert.equal(checkRecordDelete({ project: { contract_amount: 1000000 }, record: recs[0], records: recs }).length, 1);
  });
  it('lowering the contract below the obligated amount is refused', () => {
    assert.equal(checkContractAmountChange({ contractAmount: 900000, records }).length, 1);
    assert.deepEqual(checkContractAmountChange({ contractAmount: 1000000, records }), []);
  });
});
