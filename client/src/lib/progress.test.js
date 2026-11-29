import { describe, expect, it } from 'vitest';
import {
  COMPLETED_AWAITING_LABEL,
  COMPLETED_VERIFIED_LABEL,
  FINALIZING_TEXT,
  MAX_PHOTOS_PER_PHASE,
  NO_CHANGE_MESSAGE,
  REPORT_PHOTOS_LIMIT_MESSAGE,
  VERIFIED_LOCK_MESSAGE,
  addReferencePhotos,
  completionLabel,
  isLocked,
  officialProgress,
  overallPoints,
  phaseNoteMessage,
  phasePhotosMessage,
  phasePlanPayload,
  phasePlanReady,
  planWeightProblem,
  planWeightTotal,
  pointsProblem,
  pointsText,
  progressDecreased,
  progressFormData,
  progressFormProblem,
  progressFormRows,
  progressPayloadPhases,
  referencePhotoProblem,
  rowChanged,
  statusLabel,
  verificationCard,
  pointsBehind,
  rowPointsBehind,
} from './progress.js';

describe('pointsBehind (030)', () => {
  it('planned − actual for a project that is not Completed', () => {
    expect(pointsBehind(40, 50)).toBe(10);
    expect(pointsBehind(80, 70, 'ongoing')).toBe(-10);
    expect(pointsBehind(33.4, 50, 'delayed')).toBe(17); // whole numbers (035)
  });
  it('0 for a Completed project (99% awaiting verification vs a plan of 100%)', () => {
    expect(pointsBehind(99, 100, 'completed')).toBe(0);
    expect(rowPointsBehind({ overall_progress: 99, planned_progress: 100, status: 'completed' })).toBe(0);
  });
  it('0 without a plan', () => {
    expect(pointsBehind(20, null)).toBe(0);
    expect(rowPointsBehind(null)).toBe(0);
  });
});

describe('points (035)', () => {
  it('"8 / 15" and the overall as the sum of the points', () => {
    expect(pointsText(8, 15)).toBe('8 / 15');
    expect(overallPoints([{ weight: 15, points: 8 }, { weight: 85, points: 20 }])).toBe(28);
    expect(overallPoints([{ weight: 60, points: 60 }, { weight: 40, points: 40 }])).toBe(100);
    expect(overallPoints([])).toBe(0);
  });
});

describe('phase plan (035)', () => {
  const rows = [
    { id: 'p1', name: 'Site Preparation', weight: 15, points: 8, planned_start: '2026-03-01', planned_end: '' },
    { name: 'Main Works', weight: '85', points: 0, planned_start: '', planned_end: '' },
  ];
  it('sends every phase in order (no id for new ones, no sub-activities)', () => {
    expect(phasePlanPayload(rows)).toEqual({
      phases: [
        { id: 'p1', sequence_no: 1, name: 'Site Preparation', weight: 15, planned_start: '2026-03-01', planned_end: null },
        { sequence_no: 2, name: 'Main Works', weight: 85, planned_start: null, planned_end: null },
      ],
    });
  });
  it('is ready with whole weights totalling 100, none below its points done', () => {
    expect(planWeightTotal(rows)).toBe(100);
    expect(phasePlanReady(rows)).toBe(true);
    expect(phasePlanReady([{ ...rows[0], weight: 14.5 }, { ...rows[1], weight: 85.5 }])).toBe(false);
    expect(planWeightProblem({ weight: 14.5, points: 0 })).toBe('A whole number from 1 to 100.');
    expect(planWeightProblem({ weight: 5, points: 8 })).toBe('Already 8 points done: at least 8.');
    expect(phasePlanReady([{ ...rows[0], weight: 5 }, { ...rows[1], weight: 95 }])).toBe(false);
  });
});

describe('progress form (035)', () => {
  const phases = [
    { id: 'p1', name: 'Site Preparation', weight: 15, points: 5 },
    { id: 'p2', name: 'Main Works', weight: 85, points: 0 },
  ];
  const jpg = { name: 'a.jpg', type: 'image/jpeg', size: 1000 };
  const rows = progressFormRows(phases);
  const changed = [{ ...rows[0], points: '8', note: 'Cleared the site.', files: [jpg] }, rows[1]];

  it('rows keep the last points', () => {
    expect(rows[0]).toEqual({ phase_id: 'p1', name: 'Site Preparation', weight: 15, previous: 5, points: 5, note: '', files: [] });
  });
  it('sends only the changed phases with their points and note', () => {
    expect(rowChanged(changed[0])).toBe(true);
    expect(rowChanged(changed[1])).toBe(false);
    expect(progressPayloadPhases(changed)).toEqual([{ phase_id: 'p1', points: 8, note: 'Cleared the site.' }]);
  });
  it('the multipart body: payload plus each changed phase\'s photos in photos_<id>', () => {
    const fd = progressFormData({ report_date: '2026-11-15' }, changed);
    expect(JSON.parse(fd.get('payload'))).toEqual({ report_date: '2026-11-15', phases: [{ phase_id: 'p1', points: 8, note: 'Cleared the site.' }] });
    expect(fd.getAll('photos_p1')).toHaveLength(1);
    expect(fd.getAll('photos_p2')).toHaveLength(0);
  });
  it('the first thing still missing', () => {
    expect(progressFormProblem({ rows })).toBe(NO_CHANGE_MESSAGE);
    expect(progressFormProblem({ rows, completionDate: '2026-11-15' })).toBeNull();
    expect(progressFormProblem({ rows: changed })).toBeNull();
    expect(progressFormProblem({ rows: [{ ...changed[0], note: 'ok' }, rows[1]] })).toBe(phaseNoteMessage('Site Preparation'));
    expect(progressFormProblem({ rows: [{ ...changed[0], files: [] }, rows[1]] })).toBe(phasePhotosMessage('Site Preparation'));
    expect(progressFormProblem({ rows: [{ ...changed[0], points: '16' }, rows[1]] })).toBe('"Site Preparation" has 15 points: enter 0 to 15.');
    expect(pointsProblem({ ...rows[0], points: '7.5' })).toMatch(/enter 0 to 15/);
    expect(pointsProblem({ ...rows[0], points: '' })).toMatch(/enter 0 to 15/);
    const many = Array.from({ length: 6 }, (_, i) => ({ phase_id: `p${i}`, name: `P${i}`, weight: 10, previous: 0, points: 5, note: 'Done work.', files: [jpg, jpg, jpg] }));
    expect(progressFormProblem({ rows: many })).toBe(REPORT_PHOTOS_LIMIT_MESSAGE);
  });
  it('spots fewer points than the last report', () => {
    expect(progressDecreased(changed)).toBe(false);
    expect(progressDecreased([{ ...rows[0], points: 3 }])).toBe(true);
  });
});

describe('photos (035)', () => {
  const jpg = (size = 1000) => ({ name: 'a.jpg', type: 'image/jpeg', size });
  it('JPEG, PNG or WebP up to 10 MB', () => {
    expect(referencePhotoProblem(jpg())).toBeNull();
    expect(referencePhotoProblem({ type: 'image/webp', size: 10 * 1024 * 1024 })).toBeNull();
    expect(referencePhotoProblem({ type: 'image/gif', size: 10 })).toBe('The file is not a JPEG, PNG or WebP image.');
    expect(referencePhotoProblem(jpg(10 * 1024 * 1024 + 1))).toBe('Each photo can be at most 10 MB.');
  });
  it('adds good files up to 3 per phase and says why others were left out', () => {
    expect(MAX_PHOTOS_PER_PHASE).toBe(3);
    expect(addReferencePhotos([], [jpg(), { type: 'text/plain', size: 1 }])).toEqual({ files: [jpg()], error: 'The file is not a JPEG, PNG or WebP image.' });
    const out = addReferencePhotos([jpg(), jpg()], [jpg(), jpg()]);
    expect(out.files).toHaveLength(3);
    expect(out.error).toBe('At most 3 photos.');
    expect(addReferencePhotos([jpg()], [jpg()]).error).toBeNull();
  });
});

describe('completion labels and lock (030)', () => {
  it('labels a Completed project by its verification', () => {
    expect(COMPLETED_AWAITING_LABEL).toBe('Completed – awaiting verification');
    expect(COMPLETED_VERIFIED_LABEL).toBe('Completed – verified');
    expect(completionLabel({ status: 'completed', completion_verified_at: null })).toBe(COMPLETED_AWAITING_LABEL);
    expect(completionLabel({ status: 'completed', completion_verified_at: '2026-11-28T00:00:00Z' })).toBe(COMPLETED_VERIFIED_LABEL);
    expect(completionLabel({ status: 'ongoing', completion_verified_at: null })).toBeNull();
    expect(completionLabel(null)).toBeNull();
  });
  it('status label: the completion label for Completed, else the status label', () => {
    expect(statusLabel('completed', null)).toBe(COMPLETED_AWAITING_LABEL);
    expect(statusLabel('completed', '2026-11-28')).toBe(COMPLETED_VERIFIED_LABEL);
    expect(statusLabel('ongoing', null)).toBe('On-going');
  });
  it('the overall shown is at most 99 until verified', () => {
    expect(officialProgress(100, null)).toBe(99);
    expect(officialProgress(99.5, null)).toBe(99);
    expect(officialProgress(64.4, null)).toBe(64);
    expect(officialProgress(100, '2026-11-28T00:00:00Z')).toBe(100);
  });
  it('a verified project is locked', () => {
    expect(isLocked({ completion_verified_at: '2026-11-28T00:00:00Z' })).toBe(true);
    expect(isLocked({ completion_verified_at: null })).toBe(false);
    expect(VERIFIED_LOCK_MESSAGE).toBe("This project's completion was verified; its progress and photos can no longer change.");
  });
});

describe('completion verification card (030)', () => {
  const row = (role, decision, extra = {}) => ({ id: `${role}-${decision}`, verifier_role: role, decision, note: null, verifier_name: role === 'pacc' ? 'PACC' : 'Ana Auditor', created_at: '2026-11-28T01:00:00Z', counts: true, ...extra });
  const base = { status: 'completed', is_completed: true, is_verified: false, completed_at: '2026-11-27T00:00:00Z', completion_verified_at: null, label: COMPLETED_AWAITING_LABEL, auditor: null, pacc: null, history: [] };

  it('read only for everyone but the Auditor (staff page) and PACC (PACC page)', () => {
    for (const actor of [null, undefined, 'dpwh_personnel', 'admin', 'contractor']) {
      const c = verificationCard(base, actor);
      expect(c.canAct).toBe(false);
      expect(c.canVerify).toBe(false);
      expect(c.canNotYet).toBe(false);
    }
    expect(verificationCard(base, 'auditor')).toMatchObject({ canAct: true, canVerify: true, canNotYet: true, verifyBlockedReason: null });
    expect(verificationCard(base, 'pacc')).toMatchObject({ canAct: true, canVerify: true, canNotYet: true });
  });
  it('both sides with their current decision', () => {
    const c = verificationCard({ ...base, auditor: row('auditor', 'verified'), pacc: row('pacc', 'not_yet', { note: 'Drainage unfinished' }) }, null);
    expect(c.sides).toEqual([
      expect.objectContaining({ role: 'auditor', title: 'Auditor', decision: 'verified', text: 'Verified', note: null, by: 'Ana Auditor' }),
      expect.objectContaining({ role: 'pacc', title: 'PACC', decision: 'not_yet', text: 'Not yet', note: 'Drainage unfinished', by: 'PACC' }),
    ]);
    expect(c.waitingFor).toEqual(['PACC']);
    expect(verificationCard(base, null).sides.map((s) => s.text)).toEqual(['No decision yet', 'No decision yet']);
  });
  it('PACC cannot verify while a PACC case is open; "Not yet" stays allowed', () => {
    const c = verificationCard({ ...base, pacc_case_open: true }, 'pacc', { showPacc: true });
    expect(c).toMatchObject({ canAct: true, canVerify: false, canNotYet: true, verifyBlockedReason: 'Close the PACC case before verifying completion.' });
    expect(verificationCard({ ...base, pacc_case_open: true }, 'auditor', { showPacc: true }).canVerify).toBe(true);
  });
  it('no repeated Verify by the side that already verified', () => {
    const c = verificationCard({ ...base, auditor: row('auditor', 'verified') }, 'auditor');
    expect(c.canVerify).toBe(false);
    expect(c.canNotYet).toBe(true);
    expect(c.verifyBlockedReason).toMatch(/already verified/i);
  });
  it('nothing to do before Completed or after verification', () => {
    const open = verificationCard({ ...base, status: 'ongoing', is_completed: false, label: null }, 'auditor');
    expect(open).toMatchObject({ canAct: false, canVerify: false, canNotYet: false, phase: 'not_completed' });
    const done = verificationCard({ ...base, is_verified: true, completion_verified_at: '2026-11-28T02:00:00Z', label: COMPLETED_VERIFIED_LABEL }, 'pacc');
    expect(done).toMatchObject({ canAct: false, phase: 'verified' });
  });
  it('both verified but not yet 100%: staff and PACC see it waits for the PACC case', () => {
    const c = verificationCard({ ...base, auditor: row('auditor', 'verified'), pacc: row('pacc', 'verified') }, null, { showPacc: true });
    expect(c.phase).toBe('awaiting_case');
    expect(c.waitingFor).toEqual([]);
  });
  it('a contractor (no showPacc) never learns of a PACC case: neutral "finalizing"', () => {
    const c = verificationCard({ ...base, auditor: row('auditor', 'verified'), pacc: row('pacc', 'verified'), pacc_case_open: true }, null);
    expect(c.phase).toBe('finalizing');
    expect(c.verifyBlockedReason).toBeNull();
    expect(FINALIZING_TEXT).toBe('Both sides verified; the verification is being finalised.');
  });
  it('copes with no state yet', () => {
    expect(verificationCard(null, 'auditor')).toMatchObject({ canAct: false, phase: 'not_completed', history: [] });
  });
});
