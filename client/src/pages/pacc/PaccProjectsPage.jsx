import { ChevronRight, Search } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { FlagBadge, Pill, StatusBadge } from '../../components/common/Badges.jsx';
import { Card, PageHeader } from '../../components/common/Card.jsx';
import { EmptyState, ErrorState, PageLoader } from '../../components/common/Feedback.jsx';
import { Input, Select } from '../../components/common/Form.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useReference } from '../../hooks/useReference.js';
import { FLAG_META, STATUS_META } from '../../lib/constants.js';
import { number, pct } from '../../lib/format.js';
import { CASE_STATUS_META } from '../../lib/pacc.js';

const KEYS = ['municipality_id', 'status', 'flag', 'case'];

/**
 * PACC: every project (GET /pacc/projects) with its system (automatic) flag beside the reviewed flag, progress, open
 * citizen reports and PACC case. Filters live in the address, so a dashboard link (?flag=red) opens the list filtered.
 */
export default function PaccProjectsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const { ref } = useReference();
  const [search, setSearch] = useState(params.get('search') || '');
  const debounced = useDebounce(search, 350);
  const filters = Object.fromEntries(KEYS.map((k) => [k, params.get(k) || '']).filter(([, v]) => v));
  const page = Number(params.get('page') || 1);
  const setQuery = (next) => {
    const p = new URLSearchParams();
    Object.entries(next).forEach(([k, v]) => v && p.set(k, v));
    setParams(p, { replace: true });
  };
  useEffect(() => {
    if ((params.get('search') || '') !== debounced) setQuery({ ...filters, search: debounced });
  }, [debounced]); // eslint-disable-line react-hooks/exhaustive-deps
  const set = (k) => (e) => setQuery({ ...filters, search: debounced, [k]: e.target.value });
  const { data, loading, error, reload } = useApi('/pacc/projects', { ...filters, search: debounced, page, pageSize: 25 });

  return (
    <>
      <PageHeader eyebrow="PACC" title="Projects" description="Every registered project with the flag the system computed, the Auditor's reviewed flag, citizen reports and PACC cases." />
      <Card className="mb-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input type="search" aria-label="Search projects" placeholder="Name, ID or contractor" className="pl-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <Select aria-label="System flag" value={filters.flag || ''} onChange={set('flag')}>
          <option value="">Any system flag</option>
          {Object.entries(FLAG_META).map(([k, m]) => <option key={k} value={k}>{m.label} – {m.long}</option>)}
        </Select>
        <Select aria-label="Municipality" value={filters.municipality_id || ''} onChange={set('municipality_id')}>
          <option value="">All municipalities</option>
          {ref?.municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </Select>
        <Select aria-label="Status" value={filters.status || ''} onChange={set('status')}>
          <option value="">Any status</option>
          {Object.entries(STATUS_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
        </Select>
        <Select aria-label="PACC case" value={filters.case || ''} onChange={set('case')}>
          <option value="">With or without a case</option>
          <option value="open">With an open case</option>
        </Select>
      </Card>

      {loading && !data && <PageLoader label="Loading projects…" withHeader={false} />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.data.length === 0 && <EmptyState title="No projects found" description="Try a different search or clear the filters." />}
      {data && data.data.length > 0 && (
        <Card className={`overflow-hidden ${loading ? 'opacity-60' : ''}`}>
          <p className="px-4 pt-3 text-xs text-slate-500 md:hidden" aria-hidden>Swipe sideways to see all columns →</p>
          <div className="relative overflow-x-auto">
            <table className="table-sticky-first min-w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-4 py-3">Project</th>
                  <th scope="col" className="px-4 py-3">System flag</th>
                  <th scope="col" className="px-4 py-3">Reviewed flag</th>
                  <th scope="col" className="px-4 py-3">Status</th>
                  <th scope="col" className="px-4 py-3 text-right">Done / plan</th>
                  <th scope="col" className="px-4 py-3 text-right">Paid</th>
                  <th scope="col" className="px-4 py-3 text-right">Open reports</th>
                  <th scope="col" className="px-4 py-3">Case</th>
                  <th scope="col" className="px-4 py-3"><span className="sr-only">Open</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.data.map((p) => (
                  <tr key={p.id} onClick={() => navigate(`/pacc/projects/${p.id}`)} className="cursor-pointer align-top hover:bg-slate-50">
                    <td className="min-w-[16rem] max-w-sm px-4 py-3">
                      <Link to={`/pacc/projects/${p.id}`} onClick={(e) => e.stopPropagation()} className="font-semibold text-slate-900 hover:text-brand-700 hover:underline">
                        <span className="font-mono text-xs text-brand-700">{p.project_code}</span> {p.name}
                      </Link>
                      <span className="block text-xs text-slate-500">{p.municipality_name || '—'} · {p.contractor_name || 'No contractor'}</span>
                    </td>
                    <td className="px-4 py-3"><FlagBadge flag={p.system_flag} size="sm" /></td>
                    <td className="px-4 py-3"><FlagBadge flag={p.current_flag} size="sm" emptyLabel="Not reviewed" /></td>
                    <td className="px-4 py-3"><StatusBadge status={p.status} verifiedAt={p.completion_verified_at} /></td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{pct(p.overall_progress)} / {pct(p.planned_progress)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{pct(p.financial_progress)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums">{number(p.open_reports)}</td>
                    <td className="px-4 py-3">
                      {p.pacc_case_status ? <Pill className={CASE_STATUS_META[p.pacc_case_status]?.cls}>{CASE_STATUS_META[p.pacc_case_status]?.label}</Pill> : <span className="text-xs text-slate-400">No case</span>}
                    </td>
                    <td className="px-4 py-3 text-right"><ChevronRight className="inline h-4 w-4 text-slate-400" aria-hidden /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(n) => setQuery({ ...filters, search: debounced, page: n })} />
        </Card>
      )}
    </>
  );
}
