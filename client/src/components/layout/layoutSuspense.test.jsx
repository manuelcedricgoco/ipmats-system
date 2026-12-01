import { Building2, LayoutDashboard } from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import PublicLayout from './PublicLayout.jsx';
import WorkspaceShell from './WorkspaceShell.jsx';

vi.mock('../../context/AuthContext.jsx', () => ({
  useAuth: () => ({ loading: false, isAuthenticated: true, isStaff: true, isPending: false, role: 'admin', profile: { full_name: 'Al Admin' }, signOut: () => {} }),
}));

// A page whose code is still loading: it suspends forever.
const never = new Promise(() => {});
function LoadingPage() {
  throw never;
}

const realError = console.error;
beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation((msg, ...rest) => {
    if (!/useLayoutEffect does nothing on the server|suspended/i.test(String(msg))) realError(msg, ...rest);
  });
});
afterAll(() => vi.restoreAllMocks());

const sections = [{ title: 'Main', items: [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true }, { to: '/app/contractors', label: 'Contractors', icon: Building2 }] }];

function renderWorkspace(path) {
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app" element={<WorkspaceShell homeTo="/app" sections={sections} headerLeft={<span>TOPBAR</span>} />}>
          <Route path="*" element={<LoadingPage />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('a page switch keeps the frame (checklist #22)', () => {
  it('workspace: the sidebar and top bar stay; the content area shows the skeleton of the page that opens', () => {
    const html = renderWorkspace('/app/contractors');
    expect(html).toContain('Contractors'); // sidebar link
    expect(html).toContain('TOPBAR');
    expect(html).toContain('aria-label="Main"');
    expect(html).toContain('data-skeleton="contractors"');
    expect(html).toMatch(/<main[^>]*>[\s\S]*data-skeleton="contractors"[\s\S]*<\/main>/);
  });
  it('the skeleton is the page own one (2026-12-02: one per page)', () => {
    expect(renderWorkspace('/app/map')).toContain('data-skeleton="staff-map"');
    expect(renderWorkspace('/app/projects/abc/liquidation')).toContain('data-skeleton="project-liquidation"');
    expect(renderWorkspace('/app/projects/abc/finance')).toContain('data-skeleton="project-overview"');
    expect(renderWorkspace('/app/account')).toContain('data-skeleton="account"');
  });
  it('public portal: the top navigation stays while the page loads', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/map']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="*" element={<LoadingPage />} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain('<header');
    expect(html).toMatch(/<main[^>]*>[\s\S]*data-skeleton="public-map"[\s\S]*<\/main>/);
  });
  it('admin: public links are hidden on About, while the user menu remains', () => {
    const html = renderToStaticMarkup(
      <MemoryRouter initialEntries={['/about']}>
        <Routes>
          <Route element={<PublicLayout />}>
            <Route path="/about" element={<div>About content</div>} />
          </Route>
        </Routes>
      </MemoryRouter>,
    );
    expect(html).toContain('<header');
    expect(html).not.toContain('aria-label="Public portal"');
    expect(html).toContain('About content');
  });
});
