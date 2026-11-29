import { ArrowRight, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import FlagReasons from '../audit/FlagReasons.jsx';
import { FlagBadge, Pill } from '../common/Badges.jsx';
import { dateTime } from '../../lib/format.js';
import { CASE_STATUS_META } from '../../lib/pacc.js';

/**
 * Flag alerts (GET /pacc/alerts, the dashboard): each time a project's system flag became Yellow or Red, with the flag
 * before, the reasons of that evaluation, and the project's open PACC case. A row opens the PACC project page.
 */
export default function FlagAlertList({ alerts = [], compact = false }) {
  if (!alerts.length) return <p className="px-5 py-6 text-sm text-slate-500">No flag alerts yet.</p>;
  return (
    <ul className="divide-y divide-slate-100" aria-label="Flag alerts">
      {alerts.map((a) => (
        <li key={a.id}>
          <Link to={`/pacc/projects/${a.project_id}`} className="group flex items-start gap-3 px-5 py-3 transition-colors hover:bg-slate-50">
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm">
                <span className="font-mono text-xs font-semibold text-brand-700">{a.project_code}</span>
                <span className="font-semibold text-slate-900 group-hover:text-brand-700">{a.name}</span>
              </p>
              <p className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
                <FlagBadge flag={a.from_flag} size="sm" emptyLabel="First check" />
                <ArrowRight className="h-3.5 w-3.5 text-slate-400" aria-label="became" />
                <FlagBadge flag={a.to_flag} size="sm" />
                <span className="ml-1">{dateTime(a.created_at)}</span>
                {a.municipality_name && <span>· {a.municipality_name}</span>}
                {a.pacc_case_status && <Pill className={CASE_STATUS_META[a.pacc_case_status]?.cls}>{CASE_STATUS_META[a.pacc_case_status]?.label}</Pill>}
              </p>
              {!compact && a.reasons?.length > 0 && (
                <div className="mt-2">
                  <FlagReasons reasons={a.reasons} compact />
                </div>
              )}
            </div>
            <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
