import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { STAFF_ROLES, WORKSPACE_ROLES } from '../lib/constants.js';
import ProtectedRoute from './ProtectedRoute.jsx';

let auth = {};
vi.mock('../context/AuthContext.jsx', () => ({ useAuth: () => auth }));

// Server rendering warns that <Navigate>'s layout effect does nothing; that is expected here.
const realError = console.error;
beforeAll(() => {
  vi.spyOn(console, 'error').mockImplementation((msg, ...rest) => {
    if (!String(msg).includes('useLayoutEffect does nothing on the server')) realError(msg, ...rest);
  });
});
afterAll(() => vi.restoreAllMocks());

/** The /app tree as App.jsx nests it: the dashboard, a project tab and an Admin-only page. */
function render(role, path) {
  auth = { loading: false, isAuthenticated: true, role };
  return renderToStaticMarkup(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/app" element={<ProtectedRoute roles={WORKSPACE_ROLES} />}>
          <Route index element={<p>DASHBOARD</p>} />
          <Route path="projects/:id/progress" element={<p>PROGRESS</p>} />
          <Route element={<ProtectedRoute roles={['admin']} />}>
            <Route path="users" element={<p>USERS</p>} />
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>,
  );
}

describe('ProtectedRoute in /app', () => {
  it('opens the workspace to staff', () => {
    for (const role of STAFF_ROLES) {
      expect(render(role, '/app')).toContain('DASHBOARD');
      expect(render(role, '/app/projects/p1/progress')).toContain('PROGRESS');
    }
  });
  it('keeps an Admin-only page to the Admin', () => {
    expect(render('admin', '/app/users')).toContain('USERS');
    expect(render('auditor', '/app/users')).not.toContain('USERS');
  });
  it('keeps PACC, the old contractor role and accounts without a role out of /app', () => {
    for (const role of ['pacc', 'contractor', null]) expect(render(role, '/app')).not.toContain('DASHBOARD');
  });
});
