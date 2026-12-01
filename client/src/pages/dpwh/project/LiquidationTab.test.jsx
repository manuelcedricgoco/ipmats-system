import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';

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
vi.mock('../../../context/AuthContext.jsx', () => ({ useAuth: () => ({ role: 'dpwh_personnel', hasRole: () => false }) }));

const { default: LiquidationTab } = await import('./LiquidationTab.jsx');
vi.stubGlobal('document', { body: {} });
afterAll(() => vi.unstubAllGlobals());

const project = { id: 'pr1' };
const summary = {
  approved_budget: 1200, contract_amount: 1000, variation_orders: 0, revised_contract_amount: 1000, total_obligated: 0, total_disbursed: 300,
  total_expenses: 0, remaining_balance: 700, utilization_pct: 30, physical_progress: 40,
};
const material = (id) => ({
  id, name: `Material ${id}`, specification: '', unit: 'roll', planned_quantity: 5, purchased_quantity: 0, installed_quantity: 5, remaining_quantity: 0, entries: [],
});
const checklist = {
  locked: false,
  phases: [
    {
      id: 'ph1', sequence_no: 1, name: 'Site Preparation', weight: 10, points: 10, complete: true,
      items: [{ id: 'i1', sequence_no: 1, description: 'Progress reported before the checklist (10 pts)', points: 10, is_legacy: true, checked_at: '2026-11-01', checked_by_name: null, note: null, photos: [] }],
    },
    {
      id: 'ph2', sequence_no: 2, name: 'Earthworks', weight: 20, points: 5, complete: false,
      items: [
        { id: 'i2', sequence_no: 1, description: 'Executed roadway excavation and removal of unsuitable soil', points: 5, is_legacy: false, checked_at: '2026-11-20', checked_by_name: 'Jose Reyes', note: null, photos: [{ id: 'p1', url: 'https://storage.example/excavation.jpg' }] },
        { id: 'i3', sequence_no: 2, description: 'Performed embankment filling using approved borrow', points: 15, is_legacy: false, checked_at: null, checked_by_name: null, note: null, photos: [] },
      ],
    },
  ],
};

function setup({ canEdit = false, canReport = false, locked = false } = {}) {
  outlet.current = { project, reloadProject: () => {}, canEdit, canReport, canDelete: false, locked };
  apiData.current = {
    '/projects/pr1/finance': { records: [], summary, by_phase: [], liquidation: null, permissions: {} },
    '/projects/pr1/checklist': checklist,
    '/projects/pr1/materials': {
      phases: [
        { id: 'ph1', sequence_no: 1, name: 'Site Preparation', materials: [material('m1')] },
        { id: 'ph2', sequence_no: 2, name: 'Earthworks', materials: [material('m2')] },
      ],
    },
  };
  return renderToStaticMarkup(<LiquidationTab />);
}
const count = (html, text) => html.split(text).length - 1;

describe('Liquidation tab', () => {
  it('shows the finance summary, each phase with its points, checklist items and proof photos', () => {
    const html = setup();
    for (const t of ['Approved budget (ABC)', 'Financial records', '1. Site Preparation', '10 / 10 pts', '2. Earthworks', '5 / 20 pts', 'Executed roadway excavation and removal of unsuitable soil', 'Jose Reyes', '15 pts', 'Material m1', 'Material m2']) {
      expect(html).toContain(t);
    }
    expect(html).toContain('src="https://storage.example/excavation.jpg"');
    expect(html).not.toContain('Mark done');
  });

  it('a complete phase is locked: no checklist or material controls on it', () => {
    const html = setup({ canEdit: true, canReport: true });
    expect(html).toContain('Complete · locked');
    expect(count(html, 'Mark done')).toBe(1); // only the open item of Earthworks
    expect(count(html, '>Undo<')).toBe(1); // the ticked item of Earthworks, not the legacy item of the complete phase
    expect(count(html, 'Edit checklist')).toBe(1);
    expect(count(html, 'Add material')).toBe(1);
    expect(count(html, 'Log quantity')).toBe(1);
  });

  it('a verified project is read-only everywhere', () => {
    const html = setup({ canEdit: true, canReport: true, locked: true });
    for (const t of ['Mark done', '>Undo<', 'Edit checklist', 'Add material', 'Log quantity']) expect(html).not.toContain(t);
  });
});

describe('project tabs', () => {
  it('Liquidation replaces Materials and Finance', async () => {
    const { TABS } = await import('./ProjectLayout.jsx');
    const labels = TABS.map((t) => t.label);
    expect(labels).toContain('Liquidation');
    expect(labels).not.toContain('Materials');
    expect(labels).not.toContain('Finance');
    expect(TABS.find((t) => t.label === 'Liquidation').to).toBe('liquidation');
  });
});
