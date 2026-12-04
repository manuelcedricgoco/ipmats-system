// WEEK 3 — automatic status and flag detection (services/flagDetection.js)
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { evaluateProject } from '../services/flagDetection.js';

const TODAY = '2026-11-20';
const project = {
  latitude: 13.4, longitude: 120.7, approved_budget: 1100000, contract_amount: 1000000,
  notice_to_proceed: '2026-01-01', target_completion_date: '2026-12-31', status: 'ongoing', actual_completion_date: null,
};
// Planned on TODAY ≈ 88.5% (straight line); weights total 100
const phases = (acc) => [{ weight: 40, accomplishment: Math.min(100, acc * 2.5) }, { weight: 60, accomplishment: Math.max(0, (acc - 40) / 0.6) }];
const image = (o = {}) => ({ id: 'img1', file_hash: 'h1', gps_source: 'exif', latitude: 13.4001, longitude: 120.7001, captured_at: '2026-11-10T09:00:00+08:00', inspection_date: '2026-11-10', is_final: false, ...o });
const codes = (r) => r.reasons.map((x) => x.code);
const run = (o = {}) => evaluateProject({ project, phases: phases(88), images: [image()], financials: [], today: TODAY, ...o });

describe('evaluateProject', () => {
  it('manual coordinates make the project YELLOW', () => {
    const r = run({ images: [image({ gps_source: 'manual' })] });
    assert.equal(r.flag, 'yellow');
    assert.ok(codes(r).includes('GPS_MANUAL'));
  });
  it('a typed capture time is YELLOW', () => {
    const r = run({ images: [image({ validation: { timestamp_source: 'manual' } })] });
    assert.equal(r.flag, 'yellow');
    assert.ok(codes(r).includes('IMAGE_DATE_MANUAL'));
  });
  it('a near-duplicate photo is YELLOW', () => {
    const r = run({ images: [image({ id: 'a' })], nearDuplicateIds: new Set(['a']) });
    assert.equal(r.flag, 'yellow');
    assert.ok(codes(r).includes('IMAGE_NEAR_DUPLICATE'));
  });
  it('a photo from the in-app camera (its GPS and time read at the shot) stays GREEN', () => {
    const r = run({ images: [image({ gps_source: 'manual', validation: { location_method: 'camera', timestamp_source: 'camera' } })] });
    assert.equal(r.flag, 'green');
    assert.ok(!codes(r).some((c) => ['GPS_MANUAL', 'IMAGE_DATE_MANUAL'].includes(c)));
    // the phone's location found at upload time is still manual
    assert.ok(codes(run({ images: [image({ gps_source: 'manual', validation: { location_method: 'device' } })] })).includes('GPS_MANUAL'));
  });
  it('photos with EXIF GPS stay GREEN', () => {
    const r = run({ images: [image({ validation: { timestamp_source: 'exif' } })] });
    assert.equal(r.flag, 'green');
    assert.ok(!codes(r).some((c) => ['GPS_MANUAL', 'IMAGE_DATE_MANUAL', 'IMAGE_NEAR_DUPLICATE'].includes(c)));
  });
  it('is Green / Ongoing when on schedule with a recent photo at the site', () => {
    const r = run();
    assert.equal(r.flag, 'green');
    assert.equal(r.status, 'ongoing');
  });
  it('marks minor slippage Yellow and severe slippage Red, both Delayed', () => {
    const minor = run({ phases: phases(78) });
    assert.equal(minor.flag, 'yellow');
    assert.equal(minor.status, 'delayed');
    assert.ok(codes(minor).includes('SLIPPAGE_MINOR'));
    const severe = run({ phases: phases(50) });
    assert.equal(severe.flag, 'red');
    assert.ok(codes(severe).includes('SLIPPAGE_SEVERE'));
  });
  it('is Red when the target date has passed without completion', () => {
    const r = run({ project: { ...project, target_completion_date: '2026-10-01' } });
    assert.equal(r.flag, 'red');
    assert.equal(r.status, 'delayed');
    assert.ok(codes(r).includes('TARGET_DATE_PASSED'));
  });
  it('needs all phases 100%, a completion date AND a final 360° image to be Completed', () => {
    const done = { project: { ...project, actual_completion_date: '2026-11-15' }, phases: [{ weight: 100, accomplishment: 100 }] };
    const noFinal = run(done);
    assert.notEqual(noFinal.status, 'completed');
    assert.ok(codes(noFinal).includes('COMPLETION_INCOMPLETE_REQUIREMENTS'));
    const withFinal = run({ ...done, images: [image({ is_final: true, inspection_date: '2026-11-15', captured_at: '2026-11-15T10:00:00+08:00' })] });
    assert.equal(withFinal.status, 'completed');
    assert.equal(withFinal.completionStatus, 'completed');
  });
  it('flags missing, outdated, far-away and reused photos', () => {
    assert.ok(codes(run({ images: [] })).includes('NO_360_IMAGE'));
    assert.ok(codes(run({ images: [image({ inspection_date: '2026-09-01', captured_at: '2026-09-01T09:00:00+08:00' })] })).includes('IMAGE_OUTDATED'));
    assert.equal(run({ images: [image({ latitude: 13.405, longitude: 120.7 })] }).flag, 'yellow'); // ~550 m
    assert.equal(run({ images: [image({ latitude: 13.45, longitude: 120.7 })] }).flag, 'red'); // ~5.5 km
    const reused = run({ hashesUsedElsewhere: new Set(['h1']) });
    assert.equal(reused.flag, 'red');
    assert.ok(codes(reused).includes('IMAGE_REUSED'));
  });
  it('checks photo timestamps: undated, far from the inspection date, before NTP', () => {
    assert.ok(codes(run({ images: [image({ captured_at: null })] })).includes('IMAGE_UNDATED'));
    assert.ok(codes(run({ images: [image({ captured_at: '2026-10-20T09:00:00+08:00' })] })).includes('IMAGE_DATE_MISMATCH'));
    const early = run({ images: [image({ captured_at: '2025-12-20T09:00:00+08:00' })] });
    assert.equal(early.flag, 'red');
    assert.ok(codes(early).includes('IMAGE_BEFORE_NTP'));
  });
  it('flags payments running ahead of the work', () => {
    const r = run({ phases: phases(88), financials: [{ record_type: 'disbursement', amount: 999000 }] }); // ~100% paid vs 88% done
    assert.ok(codes(r).includes('FINANCIAL_AHEAD_MINOR'));
  });
  it('keeps manual Suspended / Terminated status', () => {
    assert.equal(run({ project: { ...project, status: 'suspended' } }).status, 'suspended');
    assert.equal(run({ project: { ...project, status: 'terminated' } }).flag, 'red');
  });
  it('a suspended project past its target date stays RED', () => {
    const r = run({ project: { ...project, status: 'suspended', target_completion_date: '2026-10-01' } });
    assert.equal(r.flag, 'red');
    assert.equal(r.status, 'suspended');
    assert.ok(codes(r).includes('SUSPENDED'));
    assert.ok(codes(r).includes('TARGET_DATE_PASSED'));
  });
  it('a suspended project with severe slippage stays RED', () => {
    const r = run({ project: { ...project, status: 'suspended' }, phases: phases(50) });
    assert.equal(r.flag, 'red');
    assert.equal(r.status, 'suspended');
    assert.ok(codes(r).includes('SLIPPAGE_SEVERE'));
  });
  it('a suspended project on schedule is YELLOW (suspension only)', () => {
    const r = run({ project: { ...project, status: 'suspended' } });
    assert.equal(r.flag, 'yellow');
    assert.equal(r.status, 'suspended');
  });
  it('is Not started before the Notice to Proceed', () => {
    const r = run({ project: { ...project, notice_to_proceed: '2026-12-15', target_completion_date: '2027-06-01' }, phases: phases(0), images: [] });
    assert.equal(r.status, 'not_started');
  });
});

// Flag reasons are read by engineers, auditors and the public: plain English, correct singular/plural (2026-12-02)
describe('flag reasons in plain English', () => {
  const JARGON = /slippage|accomplishment|disburse|\bABC\b|exceed|\(s\)/i;
  const messagesOf = (r) => r.reasons.map((x) => x.message);
  const everyReason = [
    run({ phases: phases(80) }), // a little behind
    run({ phases: phases(40) }), // far behind
    run({ today: '2027-01-10' }), // deadline passed
    run({ project: { ...project, status: 'suspended' } }),
    run({ project: { ...project, status: 'terminated' } }),
    run({ project: { ...project, contract_amount: 1200000 } }),
    run({ financials: [{ record_type: 'disbursement', amount: 2000000 }] }),
    run({ financials: [{ record_type: 'disbursement', amount: 1000000 }] }),
    run({ images: [] }),
    run({ images: [image({ inspection_date: '2026-09-01', captured_at: '2026-09-01T09:00:00+08:00' })] }),
    run({ images: [image(), image({ id: 'img2', inspection_date: '2026-11-12', captured_at: '2026-11-12T09:00:00+08:00' })] }),
    run({ images: [image({ captured_at: '2025-12-01T09:00:00+08:00' })] }),
    run({ images: [image({ captured_at: null, latitude: null, longitude: null })] }),
    run({ images: [image({ gps_source: 'manual', latitude: 13.45, validation: { timestamp_source: 'manual' } })] }),
    run({ phases: [] }),
  ];

  it('uses no "slippage", "accomplishment", "disbursement", "ABC" or "(s)"', () => {
    const all = everyReason.flatMap(messagesOf);
    assert.ok(all.length > 15);
    for (const m of all) assert.doesNotMatch(m, JARGON, m);
  });
  it('says how far behind in planned vs done terms', () => {
    const [msg] = messagesOf(run({ phases: phases(40) })).filter((m) => m.includes('behind schedule'));
    assert.match(msg, /^The project is far behind schedule: it should be [\d.]+% done by now but is only [\d.]+% done \([\d.]+ points behind\)\.$/);
    assert.match(messagesOf(run({ phases: phases(80) })).join(' '), /a little behind schedule/);
  });
  it('says what was paid against the work done', () => {
    assert.match(messagesOf(run({ phases: phases(60), financials: [{ record_type: 'disbursement', amount: 1000000 }] })).join(' '), /Paid far more than the work done: 100% of the money is paid but only [\d.]+% of the work is finished\./);
  });
  it('one photo is singular, several are plural', () => {
    assert.ok(messagesOf(run({ images: [image({ captured_at: null })] })).includes('1 photo has no date saved in the file.'));
    const two = run({ images: [image({ captured_at: null }), image({ id: 'img2', file_hash: 'h2', captured_at: null })] });
    assert.ok(messagesOf(two).includes('2 photos have no date saved in the file.'));
    assert.ok(messagesOf(run({ today: '2027-01-01' })).some((m) => /passed 1 day ago/.test(m)));
  });
});
