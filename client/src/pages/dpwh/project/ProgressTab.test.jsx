import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';

// Server rendering has no document: render the modal portal's content in place.
vi.mock('react-dom', async (importOriginal) => ({ ...(await importOriginal()), createPortal: (node) => node }));

const outlet = { current: {} };
const apiData = { current: {} };
vi.mock('react-router-dom', async (importOriginal) => ({ ...(await importOriginal()), useOutletContext: () => outlet.current }));
vi.mock('../../../hooks/useApi.js', () => ({ useApi: (path) => ({ data: apiData.current[path], loading: false, error: null, reload: () => {} }) }));
vi.mock('../../../context/ToastContext.jsx', () => ({ useToast: () => ({ success: () => {}, error: () => {} }) }));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: { auth: { getSession: async () => ({ data: {} }) } } }));

const { default: ProgressTab, PhasePlanModal, ProgressModal, phasePlannedPoints } = await import('./ProgressTab.jsx');
// Stubbed after the imports (react-aria sets up listeners on the real global at import time).
vi.stubGlobal('document', { body: {} });
afterAll(() => vi.unstubAllGlobals());

const project = { id: 'pr1', status: 'ongoing', notice_to_proceed: '2026-01-01', target_completion_date: '2026-12-31', completion_verified_at: null };
const phases = [
  { id: 'p1', sequence_no: 1, name: 'Site Preparation', weight: 15, points: 8, planned_start: '2026-01-01', planned_end: '2026-03-01' },
  { id: 'p2', sequence_no: 2, name: 'Paving', weight: 85, points: 20, planned_start: '2026-03-01', planned_end: '2026-12-31' },
];
const phasesData = { phases, overall_progress: 28, planned_progress: 50, slippage: -22, completion_label: null, locked: false };
const report = {
  id: 'u1', report_date: '2026-11-01', overall_progress: 28, remarks: null, submitted_by_name: 'Juan', submitted_by_role: 'contractor',
  phase_changes: [{ phase_id: 'p1', sequence_no: 1, name: 'Site Preparation', weight: 15, from: 5, to: 8, note: 'Cleared the site' }],
  phase_snapshot: [{ phase_id: 'p1', sequence_no: 1, name: 'Site Preparation', weight: 15, points: 8 }],
  photos: [{ id: 'f1', phase_id: 'p1', url: 'https://storage.example/f1.jpg' }],
};
const setup = (ctx, data = phasesData) => {
  outlet.current = { project, reloadProject: () => {}, canEdit: true, canReport: true, canConfirmCompletion: true, locked: false, ...ctx };
  apiData.current = { '/projects/pr1/phases': data, '/projects/pr1/progress': [report] };
};

describe('Phases & progress tab (035)', () => {
  it('shows points done out of each weight, without progress bars or decimals; reports show what changed', () => {
    setup({});
    const html = renderToStaticMarkup(<ProgressTab />);
    for (const t of ['8 / 15', '20 / 85', '28 / 100', '28%', '-22 pts', 'Cleared the site', '1 photo', 'Juan (Contractor)', 'Edit phase plan', 'Submit progress update']) expect(html).toContain(t);
    expect(html).not.toContain('role="progressbar"');
    expect(html).not.toMatch(/\d\.\d+%/);
  });
  it('the planned points of a phase today', () => {
    expect(phasePlannedPoints(phases[0], '2026-01-31')).toBe(8); // 30 of 59 days × 15
    expect(phasePlannedPoints(phases[0], '2025-12-01')).toBe(0);
    expect(phasePlannedPoints(phases[0], '2026-06-01')).toBe(15);
    expect(phasePlannedPoints({ weight: 10 })).toBeNull();
  });
  it('a verified project hides the progress and plan controls and shows the lock message', () => {
    setup({ locked: true, project: { ...project, status: 'completed', completion_verified_at: '2026-11-28T00:00:00Z' } }, { ...phasesData, locked: true, completion_label: 'Completed – verified' });
    const html = renderToStaticMarkup(<ProgressTab />);
    expect(html).toContain('This project&#x27;s completion was verified; its progress and photos can no longer change.');
    expect(html).not.toContain('Edit phase plan');
    expect(html).not.toContain('Submit progress update');
  });
  it('Completed and awaiting: the label is shown', () => {
    setup({ project: { ...project, status: 'completed' } }, { ...phasesData, overall_progress: 99, completion_label: 'Completed – awaiting verification' });
    expect(renderToStaticMarkup(<ProgressTab />)).toContain('Completed – awaiting verification');
  });
});

describe('progress form (035)', () => {
  const render = (props) => renderToStaticMarkup(<ProgressModal open onClose={() => {}} project={project} phases={phases} onSaved={() => {}} {...props} />);
  it('a whole-number points input per phase, out of its weight; no description or sub-activities', () => {
    const html = render();
    expect(html).toContain('id="pts-p1"');
    expect(html).toContain('id="pts-p2"');
    expect(html).toMatch(/id="pts-p1"[^>]*max="15"|max="15"[^>]*id="pts-p1"/);
    expect(html).toContain('step="1"');
    expect(html).toContain('Weight 15 points · last report 8 / 15');
    expect(html).not.toContain('Description of the work done');
    expect(html).not.toContain('sub-activit');
    // nothing changed yet: no note or photo fields
    expect(html).not.toContain('What was finished');
  });
});

describe('progress form when every point is done (035)', () => {
  const done = phases.map((ph) => ({ ...ph, points: ph.weight }));
  it('without the completion right: no date; the form says the project shows 99% until verified', () => {
    const html = renderToStaticMarkup(<ProgressModal open onClose={() => {}} project={project} phases={done} onSaved={() => {}} canConfirmCompletion={false} />);
    expect(html).toContain('DPWH Personnel confirm the actual completion date');
    expect(html).not.toContain('Actual completion date');
    expect(html).toContain('Computed 100%; shown as 99% until the Auditor and PACC verify the completion.');
    expect(html).toMatch(/text-xl font-bold tabular-nums text-brand-900">99%/);
  });
  it('DPWH Personnel get the completion date', () => {
    const html = renderToStaticMarkup(<ProgressModal open onClose={() => {}} project={project} phases={done} onSaved={() => {}} canConfirmCompletion />);
    expect(html).toContain('Actual completion date');
  });
});

describe('phase plan editor (035)', () => {
  it('whole-number weights, the running total in points, and the points already done', () => {
    const html = renderToStaticMarkup(<PhasePlanModal open onClose={() => {}} project={project} phases={phases} onSaved={() => {}} />);
    expect(html).toContain('Total weight: 100 / 100 points');
    expect(html).toContain('8 / 15 points done');
    expect(html).toContain('min="8"');
    expect(html).not.toContain('Sub-activities');
  });
});
