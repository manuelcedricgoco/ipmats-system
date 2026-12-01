import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import RouteSkeleton from '../components/common/RouteSkeleton.jsx';
import WorkspaceShell from '../components/layout/WorkspaceShell.jsx';
import { homePathForRole } from '../lib/pacc.js';

/** Guards a route subtree by authentication and (optionally) role. */
export default function ProtectedRoute({ roles }) {
  const { loading, isAuthenticated, role } = useAuth();
  const location = useLocation();
  // While the sign-in is restored (a refresh or a deep link), the real frame is already shown (logo, sidebar, top
  // bar) with the page's own skeleton in the content area; the menu items appear once the role is known (2026-12-02).
  if (loading) {
    const pacc = location.pathname.startsWith('/pacc');
    return <WorkspaceShell homeTo={pacc ? '/pacc' : '/app'} tag={pacc ? 'PACC' : 'Staff'} sections={[]} content={<RouteSkeleton pathname={location.pathname} />} />;
  }
  if (!isAuthenticated) return <Navigate to="/login" replace state={{ from: location }} />;
  // Accounts without a role (waiting for approval or declined) → the public portal, where a banner shows
  // their status; PACC → the PACC portal; staff → their dashboard. The API and RLS refuse these as well.
  if (roles && !roles.includes(role)) {
    return <Navigate to={homePathForRole(role)} replace />;
  }
  return <Outlet />;
}
