import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PaccReportsPage from './PaccReportsPage.jsx';
import { useApi } from '../../hooks/useApi.js';

vi.mock('../../hooks/useApi.js', () => ({ useApi: vi.fn() }));
vi.mock('react-router-dom', () => ({
  Link: ({ to, children }) => <a href={to}>{children}</a>,
  useSearchParams: () => [new URLSearchParams(), vi.fn()],
}));

describe('PACC reports notifications', () => {
  beforeEach(() => {
    useApi.mockImplementation((_path, query) => ({
      data: query.status === 'received'
        ? { data: [], page: 1, pageSize: 1, total: 3 }
        : { data: [], page: 1, pageSize: 25, total: 0 },
      loading: false,
      error: null,
      reload: vi.fn(),
    }));
  });

  it('shows the new-report count and a manual refresh action', () => {
    const html = renderToStaticMarkup(<PaccReportsPage />);
    expect(html).toContain('3 new citizen reports');
    expect(html).toContain('Not yet opened by PACC.');
    expect(html).toContain('Refresh reports');
  });

  it('hides the notification when there are no new reports', () => {
    useApi.mockImplementation((_path, query) => ({
      data: query.status === 'received'
        ? { data: [], page: 1, pageSize: 1, total: 0 }
        : { data: [], page: 1, pageSize: 25, total: 0 },
      loading: false,
      error: null,
      reload: vi.fn(),
    }));
    const html = renderToStaticMarkup(<PaccReportsPage />);
    expect(html).not.toContain('new citizen report');
    expect(html).not.toContain('Refresh reports');
  });
});
