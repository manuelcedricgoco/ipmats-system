import { Clock3, FolderKanban, Home, Info, LogIn, Map, SearchCheck, BookOpen, XCircle } from 'lucide-react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import Logo from './Logo.jsx';
import UserMenu from './UserMenu.jsx';
import WorkspaceShell from './WorkspaceShell.jsx';
import { Suspense } from 'react';
import RouteSkeleton from '../common/RouteSkeleton.jsx';

const SECTIONS = [
  {
    title: 'Public portal',
    items: [
      { to: '/', label: 'Dashboard', icon: Home, end: true },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/map', label: 'Project Map', icon: Map },
      { to: '/report-status', label: 'Check a report', icon: SearchCheck },
      { to: '/about', label: 'About this system', icon: Info },
      { to: '/guide', label: 'User guide', icon: BookOpen },
    ],
  },
];

const DESKTOP_LINKS = [
  { to: '/', label: 'Dashboard', end: true },
  { to: '/projects', label: 'Projects' },
  { to: '/map', label: 'Project Map' },
  { to: '/report-status', label: 'Check a report' },
  { to: '/about', label: 'About' },
  { to: '/guide', label: 'User guide' },
];

/** Accounts waiting for approval (or declined) see the portal like any visitor, with this notice. */
function ApprovalBanner() {
  const { isAuthenticated, isPending, profile } = useAuth();
  if (!isAuthenticated || !isPending) return null;
  const declined = profile?.approval_status === 'rejected';
  const Icon = declined ? XCircle : Clock3;
  return (
    <div role="status" className={`mb-5 flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${declined ? 'border-red-200 bg-red-50 text-red-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${declined ? 'text-red-600' : 'text-amber-600'}`} aria-hidden />
      <p>
        {declined
          ? 'Your staff access request was declined. You can browse the public portal like any visitor.'
          : 'Your account is pending approval by the System Administrator. Until then you can browse the public portal only.'}{' '}
        <Link to="/account-pending" className="font-semibold underline underline-offset-2">Request status</Link>
      </p>
    </div>
  );
}

export default function PublicLayout() {
  const { isAuthenticated, role } = useAuth();
  const { pathname } = useLocation();
  const normalizedPathname = pathname.replace(/\/+$/, '') || '/';
  const hideNavigation = normalizedPathname === '/about' && ['admin', 'dpwh_personnel', 'auditor', 'pacc'].includes(role);

  if (hideNavigation) {
    return (
      <div className="min-h-screen bg-slate-100/70">
        <header className="sticky top-0 z-[900] border-b border-slate-200 bg-white shadow-sm">
          <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
            <Logo to="/" />
            <UserMenu />
          </div>
        </header>
        <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          {/* the page loads inside the frame: this header stays while About's code loads */}
          <Suspense fallback={<RouteSkeleton />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
    );
  }

  return (
    <WorkspaceShell
      homeTo="/"
      tag="Public"
      sections={SECTIONS}
      topNavigation={DESKTOP_LINKS}
      headerExtra={!isAuthenticated && (
        <Link to="/login" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-800 px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
          <LogIn className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Sign in</span>
        </Link>
      )}
      contentBefore={<ApprovalBanner />}
      pageFooter={
        <div className="grid gap-7 sm:grid-cols-[1.2fr_1fr_1.3fr]">
          <div>
            <img src="/infrawatch-logo.png" alt="InfraWatch PH" width="40" height="40" className="mb-3 h-10 w-10 rounded-full bg-white object-contain p-0.5 shadow-sm ring-2 ring-white/70" />
            <h2 className="text-base font-bold text-white">InfraWatch PH</h2>
            <p className="mt-2 text-sm leading-relaxed text-brand-200">Public Infrastructure Project Monitoring and Transparency System for Occidental Mindoro, MIMAROPA.</p>
          </div>
          <nav aria-label="Footer" className="text-sm">
            <h2 className="font-semibold text-white">Explore</h2>
            <ul className="mt-2 space-y-1.5">
              <li><Link to="/projects" className="text-brand-200 hover:text-accent-300">Projects</Link></li>
              <li><Link to="/map" className="text-brand-200 hover:text-accent-300">Project map</Link></li>
              <li><Link to="/about" className="text-brand-200 hover:text-accent-300">About this system</Link></li>
              <li><Link to="/report-status" className="text-brand-200 hover:text-accent-300">Check a report</Link></li>
            </ul>
          </nav>
          <div>
            <h2 className="font-semibold text-white">Transparency notice</h2>
            <p className="mt-2 text-sm leading-relaxed text-brand-200">Figures are reported by DPWH personnel. The information is provided for transparency and does not replace an official audit.</p>
          </div>
        </div>
      }
    />
  );
}
