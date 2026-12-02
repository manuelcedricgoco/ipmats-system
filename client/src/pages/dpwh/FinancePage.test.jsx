import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

const apiData = { current: null };
vi.mock('react-router-dom', async (importOriginal) => ({
  ...(await importOriginal()),
  Link: ({ to, children, ...props }) => <a href={to} {...props}>{children}</a>,
}));
vi.mock('../../hooks/useApi.js', () => ({ useApi: () => ({ data: apiData.current, loading: false, error: null, reload: () => {} }) }));
vi.mock('../../hooks/useReference.js', () => ({ useReference: () => ({ ref: { municipalities: [], agencies: [] } }) }));

const { default: FinancePage } = await import('./FinancePage.jsx');

const row = (i) => ({
  id: `p${i}`, name: `Project ${i}`, project_code: `25OM${String(i).padStart(4, '0')}`, municipality_name: 'Mamburao', status: 'ongoing',
  approved_budget: 100, revised_contract_amount: 100, variation_orders: 0, total_disbursed: 50, remaining_balance: 50,
  utilization_pct: 50, overall_progress: 50, liquidated_pct: 0, liquidated_amount: 0, unliquidated_amount: 50,
});
const totals = (n) => ({
  projects: n, approved_budget: 100 * n, revised_contract_amount: 100 * n, total_disbursed: 50 * n, remaining_balance: 50 * n,
  utilization_pct: 50, liquidated_pct: 0, liquidated_amount: 0, unliquidated_amount: 50 * n,
});
const render = (n) => {
  apiData.current = { data: Array.from({ length: n }, (_, i) => row(i + 1)), totals: totals(n) };
  return renderToStaticMarkup(<FinancePage />);
};

describe('FinancePage pagination', () => {
  it('shows the first 20 projects and a pager when there are more', () => {
    const html = render(25);
    expect(html).toContain('Project 20<');
    expect(html).not.toContain('Project 21<');
    expect(html).toContain('aria-label="Pagination"');
    expect(html).toMatch(/1<\/span>–<span[^>]*>20<\/span> of\s*<span[^>]*>25</);
    expect(html).toContain('Total (25)'); // totals cover every project, not only the page
  });

  it('shows no pager when every project fits on one page', () => {
    const html = render(5);
    expect(html).toContain('Project 5<');
    expect(html).not.toContain('aria-label="Pagination"');
  });
});
