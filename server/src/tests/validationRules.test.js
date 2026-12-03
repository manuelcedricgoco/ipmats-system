// WEEK 2 — server-side checks for phase progress and financial records (services/validationRules.js)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { checkContractAmountChange, checkFinancialRecord, checkPhasePlan, checkProgressUpdate, isLocationChange } from '../services/validationRules.js';

const project = { id: 'p', notice_to_proceed: '2026-03-01', target_completion_date: '2026-12-31', contract_amount: 1000000, approved_budget: 1100000 };
const NOW = '2026-11-18';
const messages = (problems) => problems.map((p) => p.message).join(' | ');

const PHASE = '11111111-1111-4111-8111-111111111111';

describe('checkPhasePlan', () => {
  const plan = [
    { sequence_no: 1, name: 'Site Preparation', weight: 40, planned_start: '2026-03-01', planned_end: '2026-05-01' },
    { sequence_no: 2, name: 'Concreting', weight: 60, planned_start: '2026-05-02', planned_end: '2026-12-31' },
  ];
  it('accepts a valid plan', () => assert.deepEqual(checkPhasePlan({ project, phases: plan }), []));
  it('rejects weights that do not total 100 points', () => {
    assert.match(messages(checkPhasePlan({ project, phases: [{ ...plan[0], weight: 30 }, plan[1]] })), /total 100 points/);
  });
  it('rejects dates outside NTP → target completion', () => {
    assert.match(messages(checkPhasePlan({ project, phases: [{ ...plan[0], planned_start: '2026-02-01' }, plan[1]] })), /Notice to Proceed/);
    assert.match(messages(checkPhasePlan({ project, phases: [plan[0], { ...plan[1], planned_end: '2027-02-01' }] })), /target completion/);
  });
  it('rejects removing a phase that already has progress', () => {
    const existing = [{ id: 'a', name: 'Old phase', weight: 40, points: 12 }];
    assert.match(messages(checkPhasePlan({ project, phases: plan, existing })), /"Old phase" already has 12 points done and cannot be removed/);
  });
});

describe('checkProgressUpdate', () => {
  const phases = [
    { id: 'a', name: 'Site Preparation', weight: 40, points: 40, actual_start: '2026-03-02' },
    { id: 'b', name: 'Concreting', weight: 60, points: 30, actual_start: '2026-05-02' },
  ];
  const photoCounts = new Map([['b', 2]]);
  const note = 'Poured the slab of the second span.';
  const base = { report_date: '2026-11-15', phases: [{ phase_id: 'b', points: 36, note }] };
  const check = (update, extra = {}) => checkProgressUpdate({ project, phases, update, photoCounts, now: NOW, ...extra });
  it('accepts a normal update', () => assert.deepEqual(check(base), []));
  it('rejects a future report date and one earlier than the last report', () => {
    assert.match(messages(check({ ...base, report_date: '2026-12-01' })), /future/);
    assert.match(messages(check(base, { lastReportDate: '2026-11-16' })), /date order/);
  });
  it('requires remarks when the points go down', () => {
    const lower = { ...base, phases: [{ phase_id: 'b', points: 24, note }] };
    assert.match(messages(check(lower)), /lower than the last report \(30 \/ 60\)/);
    assert.deepEqual(check({ ...lower, remarks: 'Corrected after site measurement' }), []);
  });
  it('only allows an actual end date when all the points are done', () => {
    const early = { ...base, phases: [{ phase_id: 'b', points: 54, note, actual_end: '2026-11-10' }] };
    assert.match(messages(check(early)), /when all its points are done/);
  });
  it('only allows the project completion date when every phase is done', () => {
    const done = { ...base, actual_completion_date: '2026-11-15' };
    assert.match(messages(check(done)), /every phase has all its points done/);
    const all = { ...done, phases: [{ phase_id: 'b', points: 60, note }] };
    assert.deepEqual(check(all), []);
  });
  it('rejects a phase from another project', () => {
    assert.match(messages(check({ ...base, phases: [{ phase_id: 'x', points: 10 }] })), /does not belong/);
  });
});

describe('checkFinancialRecord', () => {
  const records = [{ record_type: 'disbursement', amount: 900000, reference_no: 'DV-001' }];
  const rec = (r) => checkFinancialRecord({ project, records, record: { record_date: '2026-11-01', ...r }, now: NOW });
  it('accepts a disbursement within the remaining balance', () => assert.deepEqual(rec({ record_type: 'disbursement', amount: 100000, phase_id: PHASE }), []));
  it('rejects disbursements above the contract amount', () => {
    assert.match(messages(rec({ record_type: 'disbursement', amount: 100001 })), /above the contract amount/);
  });
  it('every obligation, disbursement and expense needs a phase (whole-project amounts are refused)', () => {
    for (const type of ['obligation', 'disbursement', 'expense']) {
      assert.match(messages(rec({ record_type: type, amount: 1000 })), /construction phase/, type);
      assert.deepEqual(rec({ record_type: type, amount: 1000, phase_id: PHASE }), [], type);
    }
  });
  it('a variation order does not need a phase', () => {
    assert.deepEqual(rec({ record_type: 'variation_order', amount: -1000 }), []);
  });
  it('today is the Manila day: a record dated today at 06:30 in Manila is accepted', () => {
    const early = new Date('2026-11-30T22:30:00Z');
    assert.deepEqual(checkFinancialRecord({ project, records, record: { record_type: 'disbursement', amount: 1000, record_date: '2026-12-01', phase_id: PHASE }, now: early }), []);
  });
  it('rejects payments before the Notice to Proceed and future dates', () => {
    assert.match(messages(rec({ record_type: 'disbursement', amount: 1, record_date: '2026-02-01' })), /Notice to Proceed/);
    assert.match(messages(rec({ record_type: 'expense', amount: 1, record_date: '2026-12-01' })), /future/);
  });
  it('limits variation orders to 10% of the original contract', () => {
    assert.deepEqual(rec({ record_type: 'variation_order', amount: 100000 }), []);
    assert.match(messages(rec({ record_type: 'variation_order', amount: 100001 })), /10%/);
  });
  it('does not let a negative variation order drop below what is already paid', () => {
    assert.match(messages(rec({ record_type: 'variation_order', amount: -100001 })), /already disbursed/);
  });
  it('rejects a duplicate reference number', () => {
    assert.match(messages(rec({ record_type: 'disbursement', amount: 1, reference_no: 'dv-001' })), /already recorded/);
  });
  it('needs an awarded contract for disbursements', () => {
    const r = checkFinancialRecord({ project: { ...project, contract_amount: null }, records: [], record: { record_type: 'disbursement', amount: 1, record_date: '2026-11-01' }, now: NOW });
    assert.match(messages(r), /contract must be awarded/);
  });
  // PATCH /projects/:id/finance/:recordId passes the OTHER records, so an edit is checked against the same ceilings
  it('an edited record is checked against the other records only', () => {
    const edited = { id: 'r1', record_type: 'disbursement', amount: 900000, reference_no: 'DV-001', phase_id: PHASE };
    const others = [edited, { id: 'r2', record_type: 'disbursement', amount: 50000, reference_no: 'DV-002' }].filter((r) => r.id !== 'r1');
    const check = (amount) => checkFinancialRecord({ project, records: others, record: { ...edited, amount, record_date: '2026-11-01' }, now: NOW });
    // raising it to the full remaining room is fine; its own old amount is not counted twice
    assert.deepEqual(check(950000), []);
    assert.match(messages(check(950001)), /above the contract amount/);
  });
});

describe('checkContractAmountChange', () => {
  it('blocks lowering the contract below what is already disbursed', () => {
    const records = [{ record_type: 'disbursement', amount: 500 }];
    assert.match(messages(checkContractAmountChange({ contractAmount: 400, records })), /already disbursed/);
    assert.deepEqual(checkContractAmountChange({ contractAmount: 600, records }), []);
  });
});

describe('isLocationChange', () => {
  const current = { latitude: 13.4, longitude: 120.7 };
  it('re-sending the same coordinates is not a change', () => {
    assert.equal(isLocationChange(current, { latitude: '13.400000', longitude: 120.7 }), false);
  });
  it('a moved site is a change', () => {
    assert.equal(isLocationChange(current, { latitude: 13.41 }), true);
  });
  it('omitting the coordinates is not a change', () => assert.equal(isLocationChange(current, {}), false));
});
