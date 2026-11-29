// Progress rules (migrations 030, 035): phase progress in whole points with 1–3 photos and a note per
// changed phase, a Completed project at 99% until the Auditor and PACC verified it, then 100% and locked.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import {
  COMPLETED_AWAITING_LABEL,
  COMPLETED_VERIFIED_LABEL,
  behindSchedule,
  completionLabel,
  computeOverallProgress,
  computeSlippage,
  officialProgress,
  percentFromPoints,
  phaseDone,
  phasePoints,
  pointsFromPercent,
} from '../services/completion.js';
import {
  NOT_COMPLETED_MESSAGE,
  PACC_OPEN_CASE_MESSAGE,
  VERIFIED_LOCK_MESSAGE,
  assertCanVerify,
  assertCompletionDateEditable,
  assertNotLocked,
  currentVerifications,
  isFullyVerified,
  PACC_VERIFIER_NAME,
  verificationState,
  verifierIdentity,
} from '../services/completionVerification.js';
import { evaluateProject } from '../services/flagDetection.js';
import { completionTimestamps } from '../services/projectEvaluation.js';
import {
  MAX_PHOTOS_PER_PHASE,
  NO_CHANGE_MESSAGE,
  applyProgressUpdate,
  changedPhases,
  checkPhasePlan,
  checkProgressUpdate,
  phaseNoteMessage,
  phasePhotosMessage,
} from '../services/validationRules.js';
import { MAX_REPORT_PHOTOS, REPORT_PHOTOS_LIMIT_MESSAGE, parseJsonPayload, photosByPhase, uploadProgressPhotos } from '../middleware/upload.js';
import { completionVerification, phasesReplace, progressSubmit } from '../routes/schemas.js';
import { errorHandler } from '../middleware/errorHandler.js';

const ID = '9f343767-8d98-5863-903c-3bc97288d015';
const P1 = 'aaaaaaaa-0000-4000-8000-000000000001';
const P2 = 'aaaaaaaa-0000-4000-8000-000000000002';
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
const PDF = Buffer.from('%PDF-1.4 not a photo');
const messages = (problems) => problems.map((p) => p.message).join(' | ');
const user = (role, over = {}) => ({ id: `${role}-id`, role, profile: { approval_status: 'approved', full_name: 'Ana Cruz', ...over } });

let role;
let routers;
let phasesController;
before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // unreachable on purpose
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  role = await import('../middleware/role.js');
  phasesController = await import('../controllers/phasesController.js');
  routers = {
    progress: (await import('../routes/progress.js')).default,
    images: (await import('../routes/images.js')).default,
    audit: (await import('../routes/audit.js')).default,
    pacc: (await import('../routes/pacc.js')).default,
    finance: (await import('../routes/finance.js')).default,
    documents: (await import('../routes/documents.js')).default,
  };
});

// ---------------------------------------------------------------------------
// The exact messages and labels
// ---------------------------------------------------------------------------
describe('messages and labels', () => {
  it('are exact', () => {
    assert.equal(VERIFIED_LOCK_MESSAGE, "This project's completion was verified; its progress and photos can no longer change.");
    assert.equal(PACC_OPEN_CASE_MESSAGE, 'Close the PACC case before verifying completion.');
    assert.equal(REPORT_PHOTOS_LIMIT_MESSAGE, 'At most 15 photos per report: report fewer phases at a time.');
    assert.equal(NO_CHANGE_MESSAGE, 'Change the points of at least one phase.');
    assert.equal(phasePhotosMessage('Site Preparation'), 'Attach 1 to 3 photos that show the work done in "Site Preparation".');
    assert.equal(phaseNoteMessage('Site Preparation'), 'Say what was finished in "Site Preparation" (at least 5 characters).');
    assert.equal(MAX_PHOTOS_PER_PHASE, 3);
    assert.equal(MAX_REPORT_PHOTOS, 15);
    assert.equal(NOT_COMPLETED_MESSAGE, 'Only a completed project can be verified.');
    assert.equal(COMPLETED_AWAITING_LABEL, 'Completed – awaiting verification');
    assert.equal(COMPLETED_VERIFIED_LABEL, 'Completed – verified');
  });
  it('completionLabel: only for a Completed project', () => {
    assert.equal(completionLabel({ status: 'completed', completion_verified_at: null }), COMPLETED_AWAITING_LABEL);
    assert.equal(completionLabel({ status: 'completed', completion_verified_at: '2026-11-28T00:00:00Z' }), COMPLETED_VERIFIED_LABEL);
    assert.equal(completionLabel({ status: 'ongoing', completion_verified_at: null }), null);
    assert.equal(completionLabel(null), null);
  });
});

// ---------------------------------------------------------------------------
// The 99% cap (one helper, used wherever overall progress is stored)
// ---------------------------------------------------------------------------
describe('officialProgress', () => {
  it('caps at 99 until verified', () => {
    assert.equal(officialProgress(100, null), 99);
    assert.equal(officialProgress(99.5, undefined), 99);
    assert.equal(officialProgress(42.4, null), 42); // whole numbers (035)
    assert.equal(officialProgress(0, null), 0);
  });
  it('is the computed value once verified', () => {
    assert.equal(officialProgress(100, '2026-11-28T00:00:00Z'), 100);
    assert.equal(officialProgress(64, '2026-11-28T00:00:00Z'), 64);
  });
  it('is used by every writer of overall_progress', () => {
    const phases = readFileSync(new URL('../controllers/phasesController.js', import.meta.url), 'utf8');
    assert.match(phases, /const overall = officialProgress\(computeOverallProgress\(phases\), project\.completion_verified_at\);\s+unwrap\(await adminClient\.from\('projects'\)\.update\(\{ overall_progress: overall/);
    // the report row stores the same capped value
    assert.match(phases, /overall_progress: overall,\s+phase_snapshot:/);
    const evaluation = readFileSync(new URL('../services/projectEvaluation.js', import.meta.url), 'utf8');
    assert.match(evaluation, /overall_progress: result\.metrics\.overallProgress/);
    // The only other writer sets 100 once both verified (completionController).
    const writers = ['controllers', 'services'].flatMap((dir) =>
      ['phasesController.js', 'completionController.js', 'projectEvaluation.js', 'projectsController.js', 'financeController.js', 'imagesController.js'].map((f) => [dir, f]),
    );
    for (const [dir, f] of writers) {
      let src;
      try {
        src = readFileSync(new URL(`../${dir}/${f}`, import.meta.url), 'utf8');
      } catch {
        continue;
      }
      const writes = (src.match(/overall_progress: [^,}\n]+/g) ?? []).map((w) => w.trim());
      for (const w of writes) assert.match(w, /overall_progress: (overall|result\.metrics\.overallProgress|100)$/, `${f}: ${w}`);
    }
    assert.match(readFileSync(new URL('../controllers/completionController.js', import.meta.url), 'utf8'), /\.update\(\{ completion_verified_at: now, overall_progress: 100 \}\)/);
  });
  it('the PDF reports show the stored value (they never compute it)', () => {
    for (const f of ['../controllers/reportsController.js', '../services/report.js']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8');
      assert.doesNotMatch(src, /computeOverallProgress|detectCompletion/, f);
    }
  });
});

describe('slippage of a Completed project is 0', () => {
  it('computeSlippage (actual − planned) is 0 when Completed', () => {
    assert.equal(computeSlippage(99, 100, 'completed'), 0);
    assert.equal(computeSlippage(40, 50, 'ongoing'), -10);
    assert.equal(computeSlippage(40, 50), -10);
  });
  it('behindSchedule (planned − overall from a stored row) is 0 when Completed', () => {
    assert.equal(behindSchedule({ status: 'completed', overall_progress: 99, planned_progress: 100 }), 0);
    assert.equal(behindSchedule({ status: 'delayed', overall_progress: 40, planned_progress: 60 }), 20);
    assert.equal(behindSchedule({ status: 'ongoing', overall_progress: 80, planned_progress: 70 }), -10);
    assert.equal(behindSchedule(null), 0);
  });
  it('is used by the phases view, the dashboard and the audit PDF', () => {
    const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(read('../controllers/phasesController.js'), /slippage: computeSlippage\(overall, planned, project\.status\)/);
    assert.match(read('../controllers/dashboardController.js'), /slippage: behindSchedule\(r\)/);
    assert.match(read('../services/report.js'), /const slip = behindSchedule\(p\);/);
    // no other planned − overall computation is left on the server
    for (const f of ['../controllers/dashboardController.js', '../services/report.js', '../controllers/reportsController.js', '../controllers/mapController.js', '../controllers/flagsController.js']) {
      assert.doesNotMatch(read(f), /planned_progress\) - Number\(r\.overall_progress|planned - actual/, f);
    }
  });
});

describe('evaluateProject with the cap', () => {
  const project = {
    latitude: 13.4, longitude: 120.7, approved_budget: 1100000, contract_amount: 1000000, status: 'ongoing',
    notice_to_proceed: '2026-01-01', target_completion_date: '2026-12-31', actual_completion_date: '2026-11-15',
  };
  const done = [{ weight: 100, accomplishment: 100 }];
  const final = [{ id: 'i', file_hash: 'h', gps_source: 'exif', latitude: 13.4, longitude: 120.7, captured_at: '2026-11-15T09:00:00+08:00', inspection_date: '2026-11-15', is_final: true }];
  const run = (p, phases = done, images = final) => evaluateProject({ project: { ...project, ...p }, phases, images, today: '2026-11-20' });

  it('a Completed project that is not verified shows 99%', () => {
    const r = run({});
    assert.equal(r.status, 'completed');
    assert.equal(r.metrics.overallProgress, 99);
  });
  it('a verified Completed project shows 100%', () => {
    const r = run({ status: 'completed', completion_verified_at: '2026-11-19T00:00:00Z' });
    assert.equal(r.metrics.overallProgress, 100);
  });
  it('a verification no longer counts once the project is not Completed (no final photo)', () => {
    const r = run({ completion_verified_at: '2026-11-19T00:00:00Z' }, done, []);
    assert.notEqual(r.status, 'completed');
    assert.equal(r.metrics.overallProgress, 99);
  });
  it('all phases at 100% without the other requirements: 99% and the missing items are still reported', () => {
    const r = run({ actual_completion_date: null }, done, []);
    assert.equal(r.metrics.overallProgress, 99);
    assert.ok(r.reasons.some((x) => x.code === 'COMPLETION_INCOMPLETE_REQUIREMENTS'));
  });
});

describe('completionTimestamps', () => {
  const NOW = new Date('2026-11-28T03:00:00Z');
  it('sets completed_at when the project becomes Completed, keeps it while Completed', () => {
    assert.deepEqual(completionTimestamps({ completed_at: null }, 'completed', NOW), { completed_at: NOW.toISOString() });
    assert.deepEqual(completionTimestamps({ completed_at: '2026-11-01T00:00:00Z' }, 'completed', NOW), {});
  });
  it('clears completed_at and the verification when it leaves Completed', () => {
    assert.deepEqual(completionTimestamps({ completed_at: '2026-11-01T00:00:00Z', completion_verified_at: '2026-11-02T00:00:00Z' }, 'ongoing', NOW), {
      completed_at: null,
      completion_verified_at: null,
    });
    assert.deepEqual(completionTimestamps({ completed_at: null, completion_verified_at: null }, 'delayed', NOW), {});
  });
  it('is saved with the evaluation', () => {
    const src = readFileSync(new URL('../services/projectEvaluation.js', import.meta.url), 'utf8');
    assert.match(src, /const update = \{\s+\.\.\.completionTimestamps\(project, result\.status\),/);
  });
});

// ---------------------------------------------------------------------------
// Verification (either order, both required, after completed_at)
// ---------------------------------------------------------------------------
describe('currentVerifications', () => {
  const completedAt = '2026-11-20T00:00:00Z';
  const row = (verifier_role, decision, created_at, id = `${verifier_role}-${created_at}`) => ({ id, verifier_role, decision, created_at, note: decision === 'not_yet' ? 'Punch list open' : null });

  it('takes the latest decision of each side made after completed_at', () => {
    const rows = [
      row('auditor', 'verified', '2026-11-19T00:00:00Z'), // before completion: does not count
      row('auditor', 'not_yet', '2026-11-21T00:00:00Z'),
      row('auditor', 'verified', '2026-11-22T00:00:00Z'),
      row('pacc', 'verified', '2026-11-21T12:00:00Z'),
    ];
    const c = currentVerifications(rows, completedAt);
    assert.equal(c.auditor.created_at, '2026-11-22T00:00:00Z');
    assert.equal(c.pacc.decision, 'verified');
    assert.equal(isFullyVerified(c), true);
  });
  it('needs both sides, in either order; a later "Not yet" undoes a side', () => {
    assert.equal(isFullyVerified(currentVerifications([row('pacc', 'verified', '2026-11-21T00:00:00Z')], completedAt)), false);
    assert.equal(
      isFullyVerified(currentVerifications([row('pacc', 'verified', '2026-11-21T00:00:00Z'), row('auditor', 'verified', '2026-11-22T00:00:00Z')], completedAt)),
      true,
    );
    assert.equal(
      isFullyVerified(
        currentVerifications(
          [row('pacc', 'verified', '2026-11-21T00:00:00Z'), row('auditor', 'verified', '2026-11-22T00:00:00Z'), row('pacc', 'not_yet', '2026-11-23T00:00:00Z')],
          completedAt,
        ),
      ),
      false,
    );
  });
  it('verifications from before the project last became Completed never count', () => {
    const rows = [row('auditor', 'verified', '2026-11-19T00:00:00Z'), row('pacc', 'verified', '2026-11-19T01:00:00Z')];
    assert.equal(isFullyVerified(currentVerifications(rows, completedAt)), false);
  });
});

describe('assertCanVerify', () => {
  const completed = { status: 'completed', completion_verified_at: null };
  const err = (fn) => {
    try {
      fn();
    } catch (e) {
      return e;
    }
    return null;
  };
  it('only a Completed project (409)', () => {
    const e = err(() => assertCanVerify({ project: { status: 'ongoing' }, role: 'auditor', decision: 'verified' }));
    assert.equal(e.status, 409);
    assert.equal(e.message, NOT_COMPLETED_MESSAGE);
  });
  it('PACC cannot verify with an open PACC case (409); "Not yet" is still recorded', () => {
    const e = err(() => assertCanVerify({ project: completed, role: 'pacc', decision: 'verified', hasOpenPaccCase: true }));
    assert.equal(e.status, 409);
    assert.equal(e.message, PACC_OPEN_CASE_MESSAGE);
    assert.equal(err(() => assertCanVerify({ project: completed, role: 'pacc', decision: 'not_yet', hasOpenPaccCase: true })), null);
    assert.equal(err(() => assertCanVerify({ project: completed, role: 'auditor', decision: 'verified', hasOpenPaccCase: true })), null);
  });
  it('nothing more once verified', () => {
    const e = err(() => assertCanVerify({ project: { ...completed, completion_verified_at: '2026-11-28T00:00:00Z' }, role: 'auditor', decision: 'not_yet' }));
    assert.equal(e.status, 409);
    assert.equal(e.message, VERIFIED_LOCK_MESSAGE);
  });
});

describe('verificationState', () => {
  const project = { id: ID, status: 'completed', completed_at: '2026-11-20T00:00:00Z', completion_verified_at: null };
  const rows = [
    { id: 'v1', verifier_role: 'pacc', decision: 'not_yet', note: 'Site visit pending', verified_by: null, verifier_name: 'PACC', created_at: '2026-11-21T00:00:00Z' },
    { id: 'v0', verifier_role: 'auditor', decision: 'verified', note: null, verified_by: 'a1', verifier_name: 'Auditor A', created_at: '2026-11-19T00:00:00Z' },
  ];
  it('current decisions, the label and the history (newest first, with whether each counts)', () => {
    const s = verificationState(project, rows);
    assert.equal(s.label, COMPLETED_AWAITING_LABEL);
    assert.equal(s.is_verified, false);
    assert.equal(s.auditor, null); // made before completed_at
    assert.equal(s.pacc.decision, 'not_yet');
    assert.deepEqual(s.history.map((h) => [h.id, h.counts]), [['v1', true], ['v0', false]]);
    assert.equal(s.history[0].verifier_name, 'PACC');
    assert.equal(s.history[1].verifier_name, 'Auditor A');
    assert.equal(s.history[1].verified_by, 'a1');
    assert.equal('pacc_case_open' in s, false);
  });
  it('a PACC decision never names the PACC member, for anyone (the decision and reason stay)', () => {
    // even a row written before the rule (or by hand) is answered without the member
    const s = verificationState(project, [{ ...rows[0], verified_by: 'p1', verifier_name: 'PACC Member' }, rows[1]]);
    assert.equal(s.pacc.verifier_name, 'PACC');
    assert.equal(s.pacc.verified_by, null);
    assert.equal(s.pacc.note, 'Site visit pending');
  });
  it('not Completed: no label and nothing counts', () => {
    const s = verificationState({ ...project, status: 'ongoing', completed_at: null }, rows);
    assert.equal(s.label, null);
    assert.equal(s.pacc, null);
    assert.ok(s.history.every((h) => h.counts === false));
  });
  it('verified', () => {
    const s = verificationState({ ...project, completion_verified_at: '2026-11-22T00:00:00Z' }, [], { pacc_case_open: false });
    assert.equal(s.label, COMPLETED_VERIFIED_LABEL);
    assert.equal(s.is_verified, true);
    assert.equal(s.pacc_case_open, false);
  });
});

describe('verifierIdentity', () => {
  it('an Auditor row names the auditor', () => {
    assert.deepEqual(verifierIdentity('auditor', user('auditor')), { verified_by: 'auditor-id', verifier_name: 'Ana Cruz' });
  });
  it("a PACC row names no member: verified_by NULL, verifier_name 'PACC' (the member goes to pacc_activity only)", () => {
    assert.equal(PACC_VERIFIER_NAME, 'PACC');
    assert.deepEqual(verifierIdentity('pacc', user('pacc')), { verified_by: null, verifier_name: 'PACC' });
    const src = readFileSync(new URL('../controllers/completionController.js', import.meta.url), 'utf8');
    assert.match(src, /\.\.\.verifierIdentity\(role, req\.user\),/);
    assert.doesNotMatch(src, /verified_by: req\.user\.id/);
  });
});

describe('completionVerification schema', () => {
  it('verified needs no note; not yet needs a reason of 5–500 characters', () => {
    assert.equal(completionVerification.safeParse({ decision: 'verified' }).success, true);
    assert.equal(completionVerification.safeParse({ decision: 'not_yet' }).success, false);
    assert.equal(completionVerification.safeParse({ decision: 'not_yet', note: 'abc' }).success, false);
    assert.equal(completionVerification.safeParse({ decision: 'not_yet', note: 'Punch list still open' }).success, true);
    assert.equal(completionVerification.safeParse({ decision: 'not_yet', note: 'x'.repeat(501) }).success, false);
    assert.equal(completionVerification.safeParse({ decision: 'approve' }).success, false);
  });
});

// ---------------------------------------------------------------------------
// The lock at 100% (verified)
// ---------------------------------------------------------------------------
describe('the lock', () => {
  const run = (mw, req) => new Promise((resolve) => mw(req, {}, (err) => resolve(err ?? null)));
  it('assertNotLocked: 409 with the exact message once verified', () => {
    assert.throws(() => assertNotLocked({ completion_verified_at: '2026-11-28T00:00:00Z' }), (e) => e.status === 409 && e.message === VERIFIED_LOCK_MESSAGE);
    assert.doesNotThrow(() => assertNotLocked({ completion_verified_at: null }));
    assert.doesNotThrow(() => assertNotLocked(null));
  });
  it('requireUnlockedProject refuses a verified project and passes the others', async () => {
    const mw = (p) => role.makeRequireUnlockedProject(async (id) => (assert.equal(id, ID), p));
    const err = await run(mw({ id: ID, completion_verified_at: '2026-11-28T00:00:00Z' }), { params: { id: ID } });
    assert.equal(err.status, 409);
    assert.equal(err.message, VERIFIED_LOCK_MESSAGE);
    assert.equal(await run(mw({ id: ID, completion_verified_at: null }), { params: { id: ID } }), null);
    assert.equal(await run(mw(null), { params: { id: ID } }), null);
  });
  it('guards progress, the phase plan and every 360° photo write; not finance or documents', () => {
    const has = (router, method, path) => router.stack.find((l) => l.route?.path === path && l.route.methods[method]).route.stack.some((s) => s.handle === role.requireUnlockedProject);
    assert.equal(has(routers.progress, 'post', '/projects/:id/progress'), true);
    assert.equal(has(routers.progress, 'put', '/projects/:id/phases'), true);
    assert.equal(has(routers.images, 'post', '/projects/:id/images'), true);
    assert.equal(has(routers.images, 'patch', '/projects/:id/images/:imageId'), true);
    assert.equal(has(routers.images, 'delete', '/projects/:id/images/:imageId'), true);
    for (const router of [routers.finance, routers.documents]) {
      for (const layer of router.stack.filter((l) => l.route)) {
        assert.equal(layer.route.stack.some((s) => s.handle === role.requireUnlockedProject), false, layer.route.path);
      }
    }
  });
  it('the controllers check it again, and a verified completion date cannot be changed', () => {
    const src = readFileSync(new URL('../controllers/phasesController.js', import.meta.url), 'utf8');
    assert.equal(src.match(/assertNotLocked\(project\);/g).length, 2); // replacePhases, submitProgress
    const locked = { completion_verified_at: '2026-11-28T00:00:00Z', actual_completion_date: '2026-11-15' };
    assert.throws(() => assertCompletionDateEditable(locked, { actual_completion_date: null }), (e) => e.status === 409 && e.message === VERIFIED_LOCK_MESSAGE);
    assert.throws(() => assertCompletionDateEditable(locked, { actual_completion_date: '2026-11-16' }), (e) => e.status === 409);
    assert.doesNotThrow(() => assertCompletionDateEditable(locked, { actual_completion_date: '2026-11-15', name: 'New name' }));
    assert.doesNotThrow(() => assertCompletionDateEditable(locked, { name: 'New name' }));
    assert.doesNotThrow(() => assertCompletionDateEditable({ ...locked, completion_verified_at: null }, { actual_completion_date: null }));
    assert.match(readFileSync(new URL('../controllers/projectsController.js', import.meta.url), 'utf8'), /assertCompletionDateEditable\(current, req\.body\);/);
  });
});

// ---------------------------------------------------------------------------
// Who verifies
// ---------------------------------------------------------------------------
describe('verification routes', () => {
  const guardOf = (router, method, path) => router.stack.find((l) => l.route?.path === path && l.route.methods[method]).route.stack.map((s) => s.handle);
  const refusedAs = (handlers, r) => {
    let out;
    handlers[1]({ user: user(r) }, {}, (e) => { out = e ?? null; });
    return out?.status === 403;
  };
  it('the Auditor verifies a project; nobody else on that route (Personnel, Admin, PACC)', () => {
    const h = guardOf(routers.audit, 'post', '/projects/:id/completion-verification');
    assert.equal(refusedAs(h, 'auditor'), false);
    for (const r of ['dpwh_personnel', 'admin', 'pacc']) assert.equal(refusedAs(h, r), true, r);
  });
  it('staff read the state', () => {
    const h = guardOf(routers.audit, 'get', '/projects/:id/completion-verification');
    for (const r of ['auditor', 'dpwh_personnel', 'admin']) assert.equal(refusedAs(h, r), false, r);
    assert.equal(refusedAs(h, 'pacc'), true);
  });
  it('PACC verifies under /pacc (every /pacc route needs the PACC role)', () => {
    assert.ok(routers.pacc.stack.some((l) => l.route?.path === '/projects/:id/completion-verification' && l.route.methods.post));
    const src = readFileSync(new URL('../routes/pacc.js', import.meta.url), 'utf8');
    assert.match(src, /r\.use\(requireAuth, requireRole\(ROLES\.PACC\)\);/);
  });
  it('logs: Auditor → activity_logs, PACC → pacc_activity, and a neutral "Completion verified" line', () => {
    const src = readFileSync(new URL('../controllers/completionController.js', import.meta.url), 'utf8');
    assert.match(src, /if \(role === 'pacc'\) await logPacc\(req, entry\);\s+else await logActivity\(req, entry\);/);
    assert.match(src, /await log\(null, \{\s+action: 'completion\.verified',/);
    assert.match(src, /log = logActivity/);
    assert.match(src, /summary: `Completion verified: /);
    assert.match(src, /\.is\('completion_verified_at', null\)/);
  });
});

// ---------------------------------------------------------------------------
// Sub-activities
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// 035: phase progress in whole points
// ---------------------------------------------------------------------------
describe('points', () => {
  it('overall progress is the sum of the points (a whole number)', () => {
    const phases = [
      { weight: 15, points: 8 },
      { weight: 20, points: 20 },
      { weight: 65, points: 0 },
    ];
    assert.equal(computeOverallProgress(phases), 28);
    assert.equal(computeOverallProgress([]), 0);
    assert.equal(computeOverallProgress([{ weight: 60, points: 60 }, { weight: 40, points: 40 }]), 100);
  });
  it('a row without points takes them from its % (as the database did in 035)', () => {
    assert.equal(pointsFromPercent(15, 53.33), 8);
    assert.equal(pointsFromPercent(20, 100), 20);
    assert.equal(pointsFromPercent(65, 99.9), 64); // below 100% stays below the weight
    assert.equal(pointsFromPercent(1, 60), 0);
    assert.equal(pointsFromPercent(10, 0), 0);
    assert.equal(phasePoints({ weight: 15, accomplishment: 53.33 }), 8);
    assert.equal(phasePoints({ weight: 15, points: 3, accomplishment: 99 }), 3);
  });
  it('the % follows the points, and a phase is done when all its points are', () => {
    assert.equal(percentFromPoints(8, 15), 53.33);
    assert.equal(percentFromPoints(15, 15), 100);
    assert.equal(percentFromPoints(0, 0), 0);
    assert.equal(phaseDone({ weight: 15, points: 15 }), true);
    assert.equal(phaseDone({ weight: 15, points: 14 }), false);
  });
});

describe('checkPhasePlan (points)', () => {
  const project = { notice_to_proceed: '2026-03-01', target_completion_date: '2026-12-31' };
  const plan = (over = []) => [
    { sequence_no: 1, name: 'Site Preparation', weight: 15, ...over[0] },
    { sequence_no: 2, name: 'Main Works', weight: 85, ...over[1] },
  ];
  it('whole weights totalling 100', () => {
    assert.deepEqual(checkPhasePlan({ project, phases: plan() }), []);
    assert.deepEqual(messages(checkPhasePlan({ project, phases: plan([{ weight: 10 }]) })), 'Phase weights must total 100 points (currently 95).');
  });
  it('a weight cannot go below the points already done; a phase with points cannot be removed', () => {
    const existing = [{ id: P1, name: 'Site Preparation', weight: 15, points: 12 }, { id: P2, name: 'Old', weight: 85, points: 5 }];
    const low = checkPhasePlan({ project, phases: plan([{ id: P1, weight: 10 }, { weight: 90 }]), existing });
    assert.match(messages(low), /"Site Preparation" already has 12 points done, so its weight cannot be lower than 12\./);
    assert.match(messages(low), /"Old" already has 5 points done and cannot be removed\./);
    assert.deepEqual(checkPhasePlan({ project, phases: plan([{ id: P1, weight: 12 }, { id: P2, weight: 88 }]), existing }), []);
  });
  it('the schema: whole weights 1–100, no sub-activities', () => {
    const one = (weight) => ({ phases: [{ sequence_no: 1, name: 'Earthworks', weight }] });
    assert.equal(phasesReplace.safeParse(one(100)).success, true);
    assert.equal(phasesReplace.parse(one('40')).phases[0].weight, 40);
    for (const w of [0, 101, 12.5]) assert.equal(phasesReplace.safeParse(one(w)).success, false, String(w));
    assert.equal(phasesReplace.parse({ phases: [{ sequence_no: 1, name: 'Earthworks', weight: 100, activities: [{ name: 'x', weight: 1 }] }] }).phases[0].activities, undefined);
  });
});

describe('checkProgressUpdate (points, a note and 1–3 photos per changed phase)', () => {
  const project = { notice_to_proceed: '2026-03-01' };
  const NOW = '2026-11-18';
  const phases = [
    { id: P1, name: 'Site Preparation', weight: 15, points: 5, actual_start: '2026-03-02' },
    { id: P2, name: 'Main Works', weight: 85, points: 0 },
  ];
  const photos = (entries) => new Map(entries);
  const check = (u, counts = photos([[P1, 1]])) => checkProgressUpdate({ project, phases, update: { report_date: '2026-11-15', ...u }, photoCounts: counts, now: NOW });
  const up = (over = {}) => ({ phase_id: P1, points: 8, note: 'Cleared and grubbed the site.', ...over });

  it('accepts a changed phase with its note and 1–3 photos', () => {
    assert.deepEqual(check({ phases: [up()] }), []);
    assert.deepEqual(check({ phases: [up()] }, photos([[P1, 3]])), []);
  });
  it('the points after an update, and what changed', () => {
    const update = { phases: [up(), { phase_id: P2, points: 0 }] };
    assert.equal(applyProgressUpdate({ phases, update }).get(P1), 8);
    assert.equal(applyProgressUpdate({ phases, update }).get(P2), 0);
    assert.deepEqual(changedPhases({ phases, update }).map((c) => [c.phase.id, c.from, c.to, c.note]), [[P1, 5, 8, 'Cleared and grubbed the site.']]);
  });
  it('a changed phase needs a note and 1–3 photos', () => {
    assert.match(messages(check({ phases: [up({ note: 'ok' })] })), /Say what was finished in "Site Preparation"/);
    assert.match(messages(check({ phases: [up()] }, photos([]))), /Attach 1 to 3 photos that show the work done in "Site Preparation"/);
    assert.match(messages(check({ phases: [up()] }, photos([[P1, 4]]))), /Attach 1 to 3 photos/);
  });
  it('photos only for changed phases of this project', () => {
    assert.match(messages(check({ phases: [up()] }, photos([[P1, 1], [P2, 1]]))), /"Main Works" did not change: photos are only for phases whose points changed\./);
    assert.match(messages(check({ phases: [up()] }, photos([[P1, 1], [ID, 1]]))), /does not belong to this project/);
  });
  it('points from 0 to the weight; fewer points need remarks', () => {
    assert.match(messages(check({ phases: [up({ points: 16 })] })), /"Site Preparation" has 15 points: enter 0 to 15\./);
    assert.match(messages(check({ phases: [up({ points: 3 })] })), /lower than the last report \(5 \/ 15\)/);
    assert.deepEqual(check({ remarks: 'Corrected after the site survey.', phases: [up({ points: 3 })] }), []);
  });
  it('a report changes at least one phase (or records the completion date)', () => {
    assert.deepEqual(messages(check({ phases: [{ phase_id: P1, points: 5 }] }, photos([]))), NO_CHANGE_MESSAGE);
    assert.deepEqual(messages(check({ phases: [] }, photos([]))), NO_CHANGE_MESSAGE);
  });
  it('an actual end date and the completion date need every point done', () => {
    assert.match(messages(check({ phases: [up({ actual_end: '2026-11-15' })] })), /only have an actual end date when all its points are done/);
    assert.deepEqual(check({ phases: [up({ points: 15, actual_end: '2026-11-15' })] }), []);
    assert.match(messages(check({ actual_completion_date: '2026-11-15', phases: [up({ points: 15 })] })), /every phase has all its points done/);
  });
  it('the schema: whole points, an optional note, no description', () => {
    const base = { report_date: '2026-11-15', phases: [{ phase_id: ID, points: 8, note: 'Cleared the site.' }] };
    assert.equal(progressSubmit.safeParse(base).success, true);
    assert.equal(progressSubmit.parse({ ...base, phases: [{ phase_id: ID, points: '8' }] }).phases[0].points, 8);
    for (const points of [-1, 8.5, 101]) assert.equal(progressSubmit.safeParse({ ...base, phases: [{ phase_id: ID, points }] }).success, false, String(points));
    assert.equal(progressSubmit.safeParse({ ...base, phases: [{ phase_id: ID, points: 8, note: 'x'.repeat(501) }] }).success, false);
    assert.equal(progressSubmit.parse({ ...base, description: 'ignored' }).description, undefined);
  });
});

describe('report photos', () => {
  it('each really a JPEG, PNG or WebP', () => {
    assert.deepEqual(phasesController.photoFormats([{ buffer: JPEG }, { buffer: JPEG }]), ['jpeg', 'jpeg']);
    assert.throws(() => phasesController.photoFormats([{ buffer: JPEG }, { buffer: PDF }]), (e) => e.status === 400 && /not a JPEG, PNG or WebP/.test(e.message));
  });
  it('grouped by their phase field', () => {
    const byPhase = photosByPhase([
      { fieldname: `photos_${P1}` },
      { fieldname: `photos_${P1.toUpperCase()}` },
      { fieldname: `photos_${P2}` },
      { fieldname: 'photos' },
    ]);
    assert.deepEqual([...byPhase].map(([k, v]) => [k, v.length]), [[P1, 2], [P2, 1]]);
  });
  it('are stored as uploaded (no re-encoding) under <project>/<report>/<uuid>.<ext> in progress-photos, with their phase', () => {
    const src = readFileSync(new URL('../controllers/phasesController.js', import.meta.url), 'utf8');
    assert.equal(phasesController.PHOTO_BUCKET, 'progress-photos');
    assert.match(src, /const path = `\$\{projectId\}\/\$\{reportId\}\/\$\{randomUUID\(\)\}\.\$\{EXT\[format\]\}`;/);
    assert.match(src, /upload\(path, file\.buffer, /);
    assert.match(src, /phase_id: s\.phaseId, storage_path: s\.path/);
    assert.doesNotMatch(src, /sharp/);
    // a failure removes the stored files and the report
    assert.match(src, /await adminClient\.storage\.from\(PHOTO_BUCKET\)\.remove\(stored\.map\(\(s\) => s\.path\)\);\s+if \(reportSaved\) await adminClient\.from\('progress_updates'\)\.delete\(\)\.eq\('id', reportId\);/);
  });
});

describe('the multipart contract', () => {
  /** The upload + payload steps of the progress route, then echo what the controller would get. */
  const app = () => {
    const a = express();
    a.post('/r', uploadProgressPhotos, parseJsonPayload, (req, res) => res.json({ body: req.body, files: (req.files || []).map((f) => f.originalname) }));
    a.use(errorHandler);
    return a;
  };
  const payload = JSON.stringify({ report_date: '2026-11-15', remarks: 'Rain in the afternoon.', phases: [] });
  const field = `photos_${P1}`;

  it('fields as JSON in "payload", photos in "photos_<phase id>"', async () => {
    const res = await request(app()).post('/r').field('payload', payload).attach(field, JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' }).attach(`photos_${P2}`, JPEG, { filename: 'b.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 200);
    assert.equal(res.body.body.remarks, 'Rain in the afternoon.');
    assert.deepEqual(res.body.files, ['a.jpg', 'b.jpg']);
  });
  it('a photo outside a phase field is refused', async () => {
    const res = await request(app()).post('/r').field('payload', payload).attach('photos', JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /field of its phase/);
  });
  it('more than 15 photos: 400', async () => {
    let r = request(app()).post('/r').field('payload', payload);
    for (let i = 0; i < 16; i += 1) r = r.attach(field, JPEG, { filename: `${i}.jpg`, contentType: 'image/jpeg' });
    const res = await r;
    assert.equal(res.status, 400);
    assert.equal(res.body.error.message, REPORT_PHOTOS_LIMIT_MESSAGE);
  });
  it('a non-image file type is refused', async () => {
    const res = await request(app()).post('/r').field('payload', payload).attach(field, PDF, { filename: 'a.pdf', contentType: 'application/pdf' });
    assert.equal(res.status, 400);
    assert.match(res.body.error.message, /not a JPEG, PNG or WebP/);
  });
  it('a missing or malformed payload is a 400', async () => {
    assert.equal((await request(app()).post('/r').attach(field, JPEG, { filename: 'a.jpg', contentType: 'image/jpeg' })).status, 400);
    const bad = await request(app()).post('/r').field('payload', '{nope');
    assert.equal(bad.status, 400);
    assert.match(bad.body.error.message, /not valid JSON/);
    assert.equal((await request(app()).post('/r').field('payload', '[1,2]')).status, 400);
  });
  it('the route order: lock, upload, payload, validation, controller', () => {
    const layer = routers.progress.stack.find((l) => l.route?.path === '/projects/:id/progress' && l.route.methods.post);
    const names = layer.route.stack.map((s) => s.handle);
    const at = (fn) => names.indexOf(fn);
    assert.ok(at(role.requireUnlockedProject) < at(uploadProgressPhotos));
    assert.equal(names[at(uploadProgressPhotos) + 1], parseJsonPayload);
  });
});

// ---------------------------------------------------------------------------
// Migration 030
// ---------------------------------------------------------------------------
describe('migration 030', () => {
  const code = readFileSync(new URL('../../../database/migrations/030_progress_rules.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  it('creates the three tables with their keys', () => {
    assert.match(code, /create table if not exists public\.phase_activities \(\s+id\s+uuid primary key default gen_random_uuid\(\),\s+phase_id\s+uuid not null references public\.project_phases \(id\) on delete cascade,\s+project_id\s+uuid not null references public\.projects \(id\) on delete cascade,/);
    assert.match(code, /name\s+text not null check \(char_length\(name\) between 2 and 120\)/);
    assert.match(code, /weight\s+numeric\(5, 2\) not null check \(weight > 0 and weight <= 100\)/);
    assert.match(code, /accomplishment numeric\(5, 2\) not null default 0 check \(accomplishment between 0 and 100\)/);
    assert.match(code, /unique \(phase_id, sequence_no\)/);
    assert.match(code, /progress_update_id uuid not null references public\.progress_updates \(id\) on delete cascade/);
    assert.match(code, /storage_path\s+text not null unique/);
    assert.match(code, /size_bytes\s+integer not null check \(size_bytes > 0\)/);
    assert.match(code, /uploaded_by\s+uuid references public\.profiles \(id\) on delete set null/);
    assert.match(code, /verifier_role text not null check \(verifier_role in \('auditor', 'pacc'\)\)/);
    assert.match(code, /decision\s+text not null check \(decision in \('verified', 'not_yet'\)\)/);
    assert.match(code, /check \(decision <> 'not_yet' or coalesce\(char_length\(note\), 0\) >= 5\)/);
    assert.match(code, /constraint completion_verifications_pacc_anonymous check \(verifier_role <> 'pacc' or \(verified_by is null and verifier_name = 'PACC'\)\)/);
  });
  it('adds the report and project columns', () => {
    assert.match(code, /add column if not exists description text,\s+add column if not exists activity_snapshot jsonb not null default '\[\]'::jsonb;/);
    assert.match(code, /check \(description is null or char_length\(description\) <= 2000\)/);
    assert.match(code, /add column if not exists completed_at timestamptz,\s+add column if not exists completion_verified_at timestamptz;/);
  });
  it('verifications are append-only', () => {
    assert.match(code, /before update or delete on public\.completion_verifications\s+for each row execute function public\.prevent_modification\(\);/);
  });
  it('grants: nothing for anon; select for authenticated; all for the service role', () => {
    assert.match(code, /revoke all on public\.phase_activities, public\.progress_photos, public\.completion_verifications from anon, authenticated;/);
    assert.match(code, /grant select on public\.phase_activities, public\.progress_photos, public\.completion_verifications to authenticated;/);
    assert.match(code, /grant all on public\.phase_activities, public\.progress_photos, public\.completion_verifications to service_role;/);
    assert.doesNotMatch(code, /grant[^;]*(phase_activities|progress_photos|completion_verifications)[^;]*\banon\b/i);
    assert.doesNotMatch(code, /\bto\s+anon\s+using/i);
  });
  it('RLS: staff, PACC and the project\'s contractor read each new table', () => {
    for (const t of ['phase_activities', 'progress_photos', 'completion_verifications']) {
      assert.match(code, new RegExp(`alter table public\\.${t}\\s+enable row level security`));
      const policies = [...code.matchAll(new RegExp(`create policy "[^"]+: (staff|pacc|contractor) read" on public\\.${t}\\s+for select to authenticated using \\(([^;]*)\\);`, 'g'))];
      assert.deepEqual(policies.map((m) => m[1]).sort(), ['contractor', 'pacc', 'staff'], t);
      const by = Object.fromEntries(policies.map((m) => [m[1], m[2]]));
      assert.match(by.staff, /^\(select private\.is_staff\(\)\)$/);
      assert.match(by.pacc, /^\(select private\.is_pacc\(\)\)$/);
      assert.match(by.contractor, new RegExp(`p\\.id = ${t}\\.project_id and p\\.contractor_id = \\(select private\\.contractor_company\\(\\)\\)`));
    }
  });
  it('the public view gets completion_verified_at as its last column, with an anon column grant', () => {
    assert.match(code, /grant select \(completion_verified_at\) on public\.projects to anon;/);
    const view = code.match(/create or replace view public\.v_public_projects with \(security_invoker = true\) as[\s\S]*?;/)[0];
    assert.match(view, /p\.public_flag,\s+p\.pacc_public_status,\s+p\.completion_verified_at\s+from public\.projects p/);
    assert.doesNotMatch(view, /completed_at/);
  });
  it('the staff view appends completed_at and completion_verified_at after pacc_case_status', () => {
    const view = code.match(/create or replace view public\.v_project_summary with \(security_invoker = true\) as[\s\S]*?;/)[0];
    assert.match(view, /ps\.case_status as pacc_case_status,\s+p\.completed_at,\s+p\.completion_verified_at\s+from public\.projects p/);
    assert.doesNotMatch(code, /drop view/);
  });
  it('existing data: completed projects get completed_at; nothing shows 100% before verification', () => {
    assert.match(code, /set completed_at = now\(\)\s+where status = 'completed' and completed_at is null;/);
    assert.match(code, /set overall_progress = 99\s+where completion_verified_at is null and overall_progress > 99;/);
    assert.match(code, /update public\.progress_updates u\s+set overall_progress = 99/);
  });
  it('a private bucket for the reference photos (10 MB, JPEG / PNG / WebP), no storage policies', () => {
    assert.match(code, /values \('progress-photos', 'progress-photos', false, 10485760, array\['image\/jpeg', 'image\/png', 'image\/webp'\]\)\s+on conflict \(id\) do update/);
    assert.doesNotMatch(code, /storage\.objects/);
  });
});

// ---------------------------------------------------------------------------
// Review fixes: final verification waits for an open PACC case; no PACC member in flag history
// ---------------------------------------------------------------------------
/** A stand-in for the service-role client: `handler(table, ops)` answers each query; every call is recorded. */
function fakeDb(handler) {
  const calls = [];
  return {
    calls,
    from(table) {
      const q = { table, ops: [] };
      calls.push(q);
      const run = () => Promise.resolve({ data: handler(table, q.ops), error: null });
      const builder = new Proxy({}, {
        get(_t, prop) {
          if (prop === 'then') return (ok, fail) => run().then(ok, fail);
          if (prop === 'maybeSingle' || prop === 'single') return async () => ({ data: [].concat(handler(table, q.ops) ?? [])[0] ?? null, error: null });
          return (...args) => (q.ops.push([prop, ...args]), builder);
        },
      });
      return builder;
    },
  };
}

describe('finalizeCompletionIfReady', () => {
  const PROJECT = { id: ID, project_code: '26OM0001', status: 'completed', completed_at: '2026-11-20T00:00:00Z', completion_verified_at: null };
  const BOTH = [
    { id: 'a', verifier_role: 'auditor', decision: 'verified', created_at: '2026-11-21T00:00:00Z' },
    { id: 'p', verifier_role: 'pacc', decision: 'verified', created_at: '2026-11-22T00:00:00Z', verified_by: null, verifier_name: 'PACC' },
  ];
  const setup = ({ rows = BOTH, openCases = [], project = PROJECT } = {}) => {
    let verifiedAt = null;
    const db = fakeDb((table, ops) => {
      if (table === 'projects' && ops.some(([op]) => op === 'update')) {
        verifiedAt = ops.find(([op]) => op === 'update')[1].completion_verified_at;
        return [{ ...project, completion_verified_at: verifiedAt }];
      }
      if (table === 'projects') return [{ ...project, completion_verified_at: verifiedAt ?? project.completion_verified_at }];
      if (table === 'completion_verifications') return rows;
      if (table === 'pacc_cases') return openCases;
      return [];
    });
    const evaluations = [];
    const logs = [];
    const deps = { db, reevaluateFn: async (...a) => evaluations.push(a), log: async (req, entry) => logs.push([req, entry]) };
    return { db, deps, evaluations, logs };
  };
  let finalize;
  let pacc;
  before(async () => {
    ({ finalizeCompletionIfReady: finalize } = await import('../controllers/completionController.js'));
    pacc = await import('../controllers/paccController.js');
  });

  it('both verified and no open PACC case: verified, 100%, re-evaluated with the given actor, neutral log', async () => {
    const { db, deps, evaluations, logs } = setup();
    const out = await finalize(ID, { actorId: null, ...deps });
    assert.equal(out.verified, true);
    assert.ok(out.project.completion_verified_at);
    const update = db.calls.find((c) => c.table === 'projects' && c.ops.some(([op]) => op === 'update'));
    assert.equal(update.ops.find(([op]) => op === 'update')[1].overall_progress, 100);
    assert.ok(update.ops.some(([op, col, v]) => op === 'is' && col === 'completion_verified_at' && v === null));
    assert.deepEqual(evaluations, [[ID, 'completion_verified', null]]);
    assert.equal(logs.length, 1);
    assert.equal(logs[0][0], null);
    assert.match(logs[0][1].summary, /^Completion verified: 26OM0001/);
  });

  it('an open PACC case: not verified yet, nothing written, whoever verified last', async () => {
    const { db, deps, evaluations, logs } = setup({ openCases: [{ id: 'c1' }] });
    const out = await finalize(ID, { actorId: 'auditor-id', ...deps });
    assert.deepEqual([out.verified, out.waitingForCase], [false, true]);
    assert.equal(db.calls.some((c) => c.ops.some(([op]) => op === 'update')), false);
    assert.deepEqual([evaluations.length, logs.length], [0, 0]);
    const cases = db.calls.find((c) => c.table === 'pacc_cases');
    assert.ok(cases.ops.some(([op, col, v]) => op === 'in' && col === 'status' && v.join() === 'under_investigation,case_filed'));
  });

  it('not both verified, not Completed, or already verified: nothing happens', async () => {
    for (const opts of [{ rows: [BOTH[0]] }, { project: { ...PROJECT, status: 'ongoing' } }, { project: { ...PROJECT, completion_verified_at: '2026-11-23T00:00:00Z' } }]) {
      const { db, deps, evaluations } = setup(opts);
      const out = await finalize(ID, deps);
      assert.deepEqual([out.verified, out.waitingForCase], [false, false]);
      assert.equal(db.calls.some((c) => c.ops.some(([op]) => op === 'update')), false);
      assert.equal(evaluations.length, 0);
    }
  });

  it('closing the PACC case re-checks, with no actor; a failure never breaks the case change', async () => {
    const seen = [];
    await pacc.completeVerificationAfterCaseClose(ID, async (id, opts) => seen.push([id, opts]));
    assert.deepEqual(seen, [[ID, { actorId: null }]]);
    assert.equal(await pacc.completeVerificationAfterCaseClose(ID, async () => { throw new Error('db down'); }), null);
    const src = readFileSync(new URL('../controllers/paccController.js', import.meta.url), 'utf8');
    assert.match(src, /if \(closing && cs\.project_id\) await completeVerificationAfterCaseClose\(cs\.project_id\);\s+res\.json\(\{ data: rows\[0\] \}\);/);
  });

  it('a PACC decision is never the flag-history actor; the response explains the wait', async () => {
    const { AWAITING_PACC_CASE_MESSAGE } = await import('../controllers/completionController.js');
    assert.equal(AWAITING_PACC_CASE_MESSAGE, 'Recorded. The project becomes verified once its PACC case is closed.');
    const src = readFileSync(new URL('../controllers/completionController.js', import.meta.url), 'utf8');
    assert.match(src, /finalizeCompletionIfReady\(id, \{ actorId: role === 'pacc' \? null : req\.user\.id \}\)/);
    assert.match(src, /outcome\.waitingForCase && \{ awaiting_pacc_case: true, message: AWAITING_PACC_CASE_MESSAGE \}/);
    assert.doesNotMatch(src, /reevaluate\(id, 'completion_verified', req\.user\.id\)/);
  });
});

describe('the 360° photo controller re-checks the lock', () => {
  it('in upload, caption / final and delete', () => {
    const src = readFileSync(new URL('../controllers/imagesController.js', import.meta.url), 'utf8');
    assert.match(src, /const project = await getProject\(id\);\s+assertNotLocked\(project\);/);
    assert.equal(src.match(/await assertPhotosEditable\(img\.project_id\);/g).length, 2);
  });
});

describe('the week 2 seed', () => {
  it('stores no overall progress above 99% (no sample completion is verified)', () => {
    const sql = readFileSync(new URL('../../../database/seed/seed_week2.sql', import.meta.url), 'utf8');
    const updates = sql.match(/update public\.projects p set overall_progress = v\.o from \(values (.*?)\) v\(code, o\)/)[1];
    const values = [...updates.matchAll(/\('(\w+)',([\d.]+)\)/g)].map((m) => [m[1], Number(m[2])]);
    assert.ok(values.length >= 16);
    assert.ok(values.every(([, v]) => v <= 99), JSON.stringify(values.filter(([, v]) => v > 99)));
    for (const code of ['25OM0101', '25OM0214', '25OM0405']) assert.deepEqual(values.find(([c]) => c === code), [code, 99]);
    const reports = [...sql.matchAll(/^\('(\w+)','\d{4}-\d{2}-\d{2}',([\d.]+),'\{/gm)].map((m) => Number(m[2]));
    assert.ok(reports.length > 20 && reports.every((v) => v <= 99));
  });
});

describe('migrations 035 and 036', () => {
  const m035 = readFileSync(new URL('../../../database/migrations/035_phase_points.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  const m036 = readFileSync(new URL('../../../database/migrations/036_drop_phase_activities.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  it('035: points 0 to the weight, whole weights, the % kept by a trigger, report changes and photo phases', () => {
    assert.match(m035, /alter table public\.project_phases add column if not exists points smallint not null default 0;/);
    assert.match(m035, /check \(weight = trunc\(weight\)\)/);
    assert.match(m035, /check \(points >= 0 and points <= weight\)/);
    assert.match(m035, /create trigger project_phases_points\s+before insert or update on public\.project_phases/);
    assert.match(m035, /new\.accomplishment := round\(new\.points \* 100\.0 \/ new\.weight, 2\);/);
    assert.match(m035, /add column if not exists phase_changes jsonb not null default '\[\]'::jsonb;/);
    assert.match(m035, /add column if not exists phase_id uuid references public\.project_phases \(id\) on delete set null;/);
    // existing phases get their points before the trigger exists; overall = Σ points, at most 99 until verified
    assert.ok(m035.indexOf('set points = private.points_from_percent') < m035.indexOf('create trigger project_phases_points'));
    assert.match(m035, /least\(s\.total, 99\)/);
  });
  it('036 drops the sub-activities after the deploy', () => {
    assert.match(m036, /drop table if exists public\.phase_activities;/);
    assert.match(m036, /drop column if exists activity_snapshot;/);
  });
});
