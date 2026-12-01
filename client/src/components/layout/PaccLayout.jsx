import { Bell, BookOpen, FolderKanban, FolderSearch, History, Inbox, Info, LayoutDashboard, Map, MessageSquareWarning, UserRound, Users } from 'lucide-react';
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { ROLE_LABELS } from '../../lib/constants.js';
import WorkspaceShell from './WorkspaceShell.jsx';

const SECTIONS = [
  {
    title: 'Overview',
    items: [
      { to: '/pacc', label: 'Dashboard', icon: LayoutDashboard, end: true },
      { to: '/pacc/alerts', label: 'Flag alerts', icon: Bell },
      { to: '/pacc/inbox', label: 'Inbox', icon: Inbox },
    ],
  },
  {
    title: 'Investigation',
    items: [
      { to: '/pacc/projects', label: 'Projects', icon: FolderKanban },
      { to: '/pacc/reports', label: 'Citizen reports', icon: MessageSquareWarning },
      { to: '/pacc/map', label: 'Project map', icon: Map },
      { to: '/pacc/cases', label: 'Cases', icon: FolderSearch },
    ],
  },
  {
    title: 'PACC',
    items: [
      { to: '/pacc/members', label: 'Members', icon: Users },
      { to: '/pacc/activity', label: 'Activity log', icon: History },
      { to: '/pacc/guide', label: 'User guide', icon: BookOpen },
      { to: '/pacc/account', label: 'My account', icon: UserRound },
    ],
  },
];

const FOOTER_LINKS = [{ to: '/about', label: 'About the system', icon: Info }];

/** PACC portal (Presidential Anti-Corruption Commission): the same frame as the staff workspace. */
export default function PaccLayout() {
  const { role, profile } = useAuth();
  const { pathname } = useLocation();
  const newReports = useApi(
    '/pacc/reports',
    { status: 'received', pageSize: 1, _: pathname },
    { enabled: role === 'pacc', select: (response) => response.total },
  );
  useEffect(() => {
    if (role !== 'pacc') return undefined;
    const refreshVisiblePage = () => {
      if (document.visibilityState === 'visible') newReports.reload();
    };
    const timer = window.setInterval(refreshVisiblePage, 15_000);
    document.addEventListener('visibilitychange', refreshVisiblePage);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisiblePage);
    };
  }, [role, newReports.reload]);
  const badges = { '/pacc/reports': newReports.data || 0 };
  const sections = SECTIONS.map((section) => ({
    ...section,
    items: section.items.map((item) => ({ ...item, badge: badges[item.to] })),
  }));

  return (
    <WorkspaceShell
      homeTo="/pacc"
      tag="PACC"
      logoSet="pacc"
      sections={sections}
      footerLinks={FOOTER_LINKS}
      headerLeft={
        <p className="truncate">
          <span className="font-semibold text-slate-900">{ROLE_LABELS[role]}</span>
          {profile?.position && <span className="hidden text-slate-500 sm:inline"> · {profile.position}</span>}
        </p>
      }
    />
  );
}
