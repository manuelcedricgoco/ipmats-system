import { Bell, FolderKanban, FolderSearch, Inbox, MessageSquareWarning, ShieldAlert, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { FlagBadge, Pill } from '../../components/common/Badges.jsx';
import { Card, CardHeader, PageHeader, StatCard } from '../../components/common/Card.jsx';
import { ErrorState, PageLoader } from '../../components/common/Feedback.jsx';
import FlagAlertList from '../../components/pacc/FlagAlertList.jsx';
import { useApi } from '../../hooks/useApi.js';
import { FLAG_META } from '../../lib/constants.js';
import { number } from '../../lib/format.js';
import { REFERRAL_CLS, REFERRAL_LABELS } from '../../lib/pacc.js';

const SeeAll = ({ to, children }) => (
  <Link to={to} className="text-sm font-semibold text-brand-700 hover:underline">
    {children}
  </Link>
);

/**
 * PACC dashboard: every project by its system (automatic) flag, the inbox, open cases and citizen reports, the latest
 * flag alerts and the projects that need attention first (GET /pacc/dashboard).
 */
export default function PaccDashboardPage() {
  const { data: d, loading, error, reload } = useApi('/pacc/dashboard', undefined, { select: (r) => r.data });
  const header = (
    <PageHeader
      eyebrow="PACC"
      title="Dashboard"
      description="Every project as the system flags it, without waiting for the Auditor. A system Red goes to the inbox at once."
    />
  );
  if (loading && !d) return <>{header}<PageLoader label="Loading the dashboard…" withHeader={false} /></>;
  if (error) return <>{header}<ErrorState error={error} onRetry={reload} /></>;

  const flags = d.system_flags;
  const total = d.projects || 0;
  return (
    <>
      {header}
      <div className="space-y-6">
        <div className="stagger grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard label="System Red" value={number(flags.red)} hint={d.awaiting_auditor ? `${number(d.awaiting_auditor)} not yet confirmed by the Auditor` : 'All confirmed by the Auditor'} icon={ShieldAlert} tone="red" />
          <StatCard label="Inbox" value={number(d.inbox)} hint={`${number(d.inbox_system_red)} with a system Red`} icon={Inbox} />
          <StatCard label="Open cases" value={number(d.open_cases)} hint="Under investigation or filed" icon={FolderSearch} tone="slate" />
          <StatCard label="Open citizen reports" value={number(d.open_reports)} hint={`${number(d.reports_this_week)} sent in the last 7 days`} icon={MessageSquareWarning} tone="yellow" />
        </div>

        <Card>
          <CardHeader title="Projects by system flag" description={`${number(total)} project${total === 1 ? '' : 's'} · the flag the system computed, before any Auditor review`} actions={<SeeAll to="/pacc/projects">All projects</SeeAll>} />
          <div className="px-5 py-4">
            {total > 0 && (
              <div className="flex h-3 overflow-hidden rounded-full bg-slate-200" role="img" aria-label={`Green ${flags.green}, Yellow ${flags.yellow}, Red ${flags.red}, not evaluated ${flags.none}`}>
                {['green', 'yellow', 'red'].map((k) => flags[k] > 0 && <div key={k} style={{ width: `${(flags[k] / total) * 100}%`, background: FLAG_META[k].color }} />)}
              </div>
            )}
            <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              {['red', 'yellow', 'green'].map((k) => (
                <li key={k}>
                  <Link to={`/pacc/projects?flag=${k}`} className="inline-flex items-center gap-2 hover:underline">
                    <FlagBadge flag={k} size="sm" /> <span className="font-semibold tabular-nums text-slate-900">{number(flags[k])}</span>
                  </Link>
                </li>
              ))}
              {flags.none > 0 && <li className="text-slate-500">Not evaluated: {number(flags.none)}</li>}
            </ul>
          </div>
        </Card>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <Card className="overflow-hidden">
            <CardHeader
              title={<span className="inline-flex items-center gap-2"><Bell className="h-4 w-4 text-amber-600" aria-hidden />Flag alerts</span>}
              description="Projects whose system flag recently became Yellow or Red"
              actions={d.alerts_total > 0 && <SeeAll to="/pacc/alerts">{d.alerts_total === 1 ? 'See the alert' : `All ${number(d.alerts_total)} alerts`}</SeeAll>}
            />
            <FlagAlertList alerts={d.alerts} compact />
          </Card>
          <Card className="overflow-hidden">
            <CardHeader
              title={<span className="inline-flex items-center gap-2"><TriangleAlert className="h-4 w-4 text-red-600" aria-hidden />Needs attention</span>}
              description="The inbox, most reasons first"
              actions={<SeeAll to="/pacc/inbox">Open the inbox</SeeAll>}
            />
            {d.inbox_top.length === 0 ? (
              <p className="px-5 py-6 text-sm text-slate-500">The inbox is empty.</p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {d.inbox_top.map((p) => (
                  <li key={p.project_id}>
                    <Link to={`/pacc/projects/${p.project_id}`} className="block px-5 py-3 transition-colors hover:bg-slate-50">
                      <p className="text-sm">
                        <span className="font-mono text-xs font-semibold text-brand-700">{p.project_code}</span> <span className="font-semibold text-slate-900">{p.name}</span>
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1">
                        <FlagBadge flag={p.system_flag} size="sm" />
                        {p.reasons.map((k) => <Pill key={k} className={REFERRAL_CLS[k]}>{REFERRAL_LABELS[k] || k}</Pill>)}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <p className="flex items-center gap-1.5 text-xs text-slate-500">
          <FolderKanban className="h-3.5 w-3.5" aria-hidden /> {number(d.reports_total)} citizen report{d.reports_total === 1 ? '' : 's'} received in all.{' '}
          <SeeAll to="/pacc/reports">See every report</SeeAll>
        </p>
      </div>
    </>
  );
}
