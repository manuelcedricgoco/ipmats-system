import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';

vi.mock('react-dom', async (importOriginal) => ({ ...(await importOriginal()), createPortal: (node) => node }));

const outlet = { current: {} };
const materialsData = { current: {} };
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  useOutletContext: () => outlet.current,
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock('../../../hooks/useApi.js', () => ({ useApi: () => ({ data: materialsData.current, loading: false, error: null, reload: () => {} }) }));
vi.mock('../../../context/ToastContext.jsx', () => ({ useToast: () => ({ success: () => {}, error: () => {} }) }));
vi.mock('../../../lib/supabaseClient.js', () => ({ supabase: { auth: { getSession: async () => ({ data: {} }) } } }));

const { default: MaterialsTab } = await import('./MaterialsTab.jsx');
vi.stubGlobal('document', { body: {} });
afterAll(() => vi.unstubAllGlobals());

const project = { id: 'pr1' };
const material = {
  id: 'm1',
  name: 'Concrete block',
  specification: '6-inch hollow block',
  unit: 'pcs',
  planned_quantity: 1200,
  purchased_quantity: 600,
  installed_quantity: 250,
  remaining_quantity: 950,
  entries: [{
    id: 'e1',
    entry_date: '2026-11-30',
    entry_type: 'usage',
    quantity_delta: 250,
    note: 'Installed on site',
    created_by_name: 'Ana Cruz',
    photos: [{ id: 'photo1', url: 'https://storage.example/site.jpg' }],
  }],
};

function setup({ canEdit = false, locked = false } = {}) {
  outlet.current = { project, canEdit, locked };
  materialsData.current = { phases: [{ id: 'ph1', sequence_no: 1, name: 'Foundation', materials: [material] }] };
}

describe('phase material quantities', () => {
  it('shows phase-level targets, used totals, remaining quantity and dated audit history', () => {
    setup();
    const html = renderToStaticMarkup(<MaterialsTab />);

    for (const text of ['Phase materials &amp; quantities', '1. Foundation', '6-inch hollow block', '1,200 pcs', '600 pcs', '250 pcs', '950 pcs', 'Quantity history (1)', 'Installed on site', 'Ana Cruz', 'Site photos']) {
      expect(html).toContain(text);
    }
    expect(html).toContain('src="https://storage.example/site.jpg"');
    expect(html).not.toContain('Add material');
  });

  it('shows add and log controls only for editable, unlocked projects', () => {
    setup({ canEdit: true });
    const editable = renderToStaticMarkup(<MaterialsTab />);
    expect(editable).toContain('Add material');
    expect(editable).toContain('Log quantity');

    setup({ canEdit: true, locked: true });
    const locked = renderToStaticMarkup(<MaterialsTab />);
    expect(locked).not.toContain('Add material');
    expect(locked).not.toContain('Log quantity');
    expect(locked).toContain('material quantities are read-only');
  });

  it('directs staff to create phases before setting phase quantities', () => {
    outlet.current = { project, canEdit: true, locked: false };
    materialsData.current = { phases: [] };
    const html = renderToStaticMarkup(<MaterialsTab />);
    expect(html).toContain('Set up phases before planning materials');
    expect(html).toContain('Open phases &amp; progress');
  });
});
