import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';

// Server rendering has no document: render the modal portal's content in place.
vi.mock('react-dom', async (importOriginal) => ({ ...(await importOriginal()), createPortal: (node) => node }));

const outlet = { current: {} };
const apiData = { current: {} };
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useOutletContext: () => outlet.current,
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock('../../../hooks/useApi.js', () => ({ useApi: (path) => ({ data: apiData.current[path], loading: false, error: null, reload: () => {} }) }));
vi.mock('../../../context/ToastContext.jsx', () => ({ useToast: () => ({ success: () => {}, error: () => {} }) }));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: { auth: { getSession: async () => ({ data: {} }) } } }));

const { default: ProgressTab, PhasePlanModal, phasePlannedPoints } = await import('./ProgressTab.jsx');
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
    for (const t of ['8 / 15', '20 / 85', '28 / 100', '28%', '-22 pts', 'Cleared the site', '1 photo', 'Juan (Contractor)', 'Edit phase plan', 'Report progress in Liquidation']) expect(html).toContain(t);
    expect(html).toContain('href="/app/projects/pr1/liquidation"');
    expect(html).not.toContain('Submit progress update');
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
    expect(html).not.toContain('Report progress in Liquidation');
  });
  it('Completed and awaiting: the label is shown', () => {
    setup({ project: { ...project, status: 'completed' } }, { ...phasesData, overall_progress: 99, completion_label: 'Completed – awaiting verification' });
    expect(renderToStaticMarkup(<ProgressTab />)).toContain('Completed – awaiting verification');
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
