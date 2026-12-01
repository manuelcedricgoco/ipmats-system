import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import ProjectPicker from './ProjectPicker.jsx';
import ProgressPage from '../../pages/dpwh/ProgressPage.jsx';
import { useApi } from '../../hooks/useApi.js';

vi.mock('../../hooks/useApi.js', () => ({ useApi: vi.fn() }));
vi.mock('react-router-dom', async (o) => ({ ...(await o()), Link: ({ children, to, ...p }) => <a href={to} {...p}>{children}</a> }));

describe('no 100-project limit (2026-12-02)', () => {
  it('the project picker searches the server as you type (no capped list)', () => {
    useApi.mockReturnValue({ data: [{ id: 'p1', project_code: '26OM0115', name: 'Road Widening' }], loading: false, error: null });
    const html = renderToStaticMarkup(<ProjectPicker value="" onChange={() => {}} />);
    expect(html).toContain('Search by Project ID or name');
    expect(useApi).toHaveBeenLastCalledWith('/projects', expect.objectContaining({ pageSize: 20 }), expect.anything());
  });

  it('Progress Monitoring is paginated', () => {
    const rows = Array.from({ length: 25 }, (_, i) => ({ id: `p${i}`, name: `P${i}`, project_code: `26OM${i}`, overall_progress: 10, planned_progress: 20, status: 'ongoing' }));
    useApi.mockReturnValue({ data: { data: rows, page: 1, pageSize: 25, total: 140 }, loading: false, error: null, reload: vi.fn() });
    const html = renderToStaticMarkup(<ProgressPage />);
    expect(html).toContain('Next page');
    expect(useApi).toHaveBeenLastCalledWith('/projects', expect.objectContaining({ page: 1, pageSize: 25 }));
  });
});
