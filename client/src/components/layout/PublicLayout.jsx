import { Clock3, FolderKanban, Home, Info, LogIn, Map, SearchCheck, XCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import WorkspaceShell from './WorkspaceShell.jsx';

const SECTIONS = [
  {
    title: 'Public portal',
    items: [
      { to: '/', label: 'Dashboard', icon: Home, end: true },
      { to: '/projects', label: 'Projects', icon: FolderKanban },
      { to: '/map', label: 'Project Map', icon: Map },
      { to: '/report-status', label: 'Check a report', icon: SearchCheck },
      { to: '/about', label: 'About this system', icon: Info },
    ],
  },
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
  const { isAuthenticated } = useAuth();
  return (
    <WorkspaceShell
      homeTo="/"
      tag="Public"
      sections={SECTIONS}
      headerLeft={<p className="truncate font-semibold text-slate-800">Public project information</p>}
      headerExtra={!isAuthenticated && (
        <Link to="/login" className="inline-flex items-center gap-1.5 rounded-lg bg-brand-800 px-3 py-2 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-brand-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700">
          <LogIn className="h-4 w-4" aria-hidden /> <span className="hidden sm:inline">Sign in</span>
        </Link>
      )}
      contentBefore={<ApprovalBanner />}
      pageFooter={
        <div className="flex flex-col gap-1 border-t border-slate-200 pt-4 text-xs text-slate-500 sm:flex-row sm:justify-between">
          <p>InfraWatch PH · Infrastructure Project Monitoring and Transparency System (IPMATS) · Occidental Mindoro (Region IV-B MIMAROPA)</p>
          <p>Figures are reported by DPWH personnel. They are for transparency and do not replace an official audit.</p>
        </div>
      }
    />
  );
}
