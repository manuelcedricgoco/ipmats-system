import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import PaccLayout from './PaccLayout.jsx';
import { useApi } from '../../hooks/useApi.js';

vi.mock('../../context/AuthContext.jsx', () => ({ useAuth: () => ({ role: 'pacc', profile: {} }) }));
vi.mock('../../hooks/useApi.js', () => ({ useApi: vi.fn() }));
vi.mock('react-router-dom', () => ({ useLocation: () => ({ pathname: '/pacc' }) }));
vi.mock('./WorkspaceShell.jsx', () => ({
  default: ({ sections }) => (
    <nav>
      {sections.flatMap((section) => section.items).map((item) => (
        <div key={item.to}>
          <span>{item.label}</span>
          {item.badge > 0 && <span aria-label={`${item.badge} pending`}>{item.badge}</span>}
        </div>
      ))}
    </nav>
  ),
}));

describe('PACC sidebar report notification', () => {
  beforeEach(() => {
    useApi.mockReturnValue({ data: 4, reload: vi.fn() });
  });

  it('shows the received-report count on Citizen reports and polls the received status', () => {
    const html = renderToStaticMarkup(<PaccLayout />);

    expect(useApi).toHaveBeenCalledWith('/pacc/reports', {
      status: 'received',
      pageSize: 1,
      _: '/pacc',
    }, {
      enabled: true,
      select: expect.any(Function),
    });
    expect(html).toContain('<span>Citizen reports</span><span aria-label="4 pending">4</span>');
  });

  it('does not show a badge when there are no new reports', () => {
    useApi.mockReturnValue({ data: 0, reload: vi.fn() });
    const html = renderToStaticMarkup(<PaccLayout />);
    expect(html).toContain('<span>Citizen reports</span>');
    expect(html).not.toContain('aria-label="0 pending"');
  });
});
