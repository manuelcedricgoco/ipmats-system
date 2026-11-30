import { FolderOpen, Images, RefreshCw } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Pill } from '../../components/common/Badges.jsx';
import Button from '../../components/common/Button.jsx';
import { Card, PageHeader } from '../../components/common/Card.jsx';
import { EmptyState, ErrorState, PageLoader } from '../../components/common/Feedback.jsx';
import { Select } from '../../components/common/Form.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api } from '../../lib/api.js';
import { date, number } from '../../lib/format.js';
import { REPORT_CATEGORY_LABELS, REPORT_OUTCOME_LABELS, REPORT_STATUS_LABELS } from '../../lib/pacc.js';

const STATUS_CLS = { received: 'bg-amber-50 text-amber-800', under_review: 'bg-brand-50 text-brand-800', closed: 'bg-slate-100 text-slate-700' };

/**
 * PACC: every citizen report ("sumbong", GET /pacc/reports), newest first. Reports are anonymous: nothing identifies
 * the sender. A report is reviewed and closed on its project's page, where its proof photos open.
 */
export default function PaccReportsPage() {
  const toast = useToast();
  const [reviewingLocation, setReviewingLocation] = useState(null);
  const [params, setParams] = useSearchParams();
  const status = params.get('status') ?? 'open';
  const category = params.get('category') || '';
  const page = Number(params.get('page') || 1);
  const setQuery = (next) => {
    const p = new URLSearchParams();
    Object.entries({ status, category, ...next }).forEach(([k, v]) => v && p.set(k, v));
    if (!next.page) p.delete('page');
    setParams(p, { replace: true });
  };
  const { data, loading, error, reload } = useApi('/pacc/reports', { status: status === 'all' ? '' : status, category, page, pageSize: 25 });
  const newReports = useApi('/pacc/reports', { status: 'received', pageSize: 1 });
  useEffect(() => {
    const refreshVisiblePage = () => {
      if (document.visibilityState !== 'visible') return;
      reload();
      newReports.reload();
    };
    const timer = window.setInterval(refreshVisiblePage, 15_000);
    document.addEventListener('visibilitychange', refreshVisiblePage);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refreshVisiblePage);
    };
  }, [reload, newReports.reload]);
  const refreshReports = () => {
    reload();
    newReports.reload();
  };
  const reviewLocation = async (reportId, nextStatus) => {
    setReviewingLocation(reportId);
    try {
      await api.post(`/pacc/reports/${reportId}/location-review`, { status: nextStatus });
      toast.success(nextStatus === 'verified' ? 'Report location marked as verified.' : 'Report location marked as a mismatch.');
      reload();
    } catch (e) {
      toast.error(e.message || 'Could not update the location review.');
    } finally {
      setReviewingLocation(null);
    }
  };
  const receivedCount = newReports.data?.total || 0;

  return (
    <>
      <PageHeader eyebrow="PACC" title="Citizen reports" description="Every report sent from the public portal. When a reporter shares device location, review it here against the project before marking it verified or a mismatch. Open the project to review proof photos, close or attach reports to a case." />
      {receivedCount > 0 && (
        <Card className="mb-4 overflow-hidden border-amber-200">
          <div className="flex flex-wrap items-center gap-3 bg-amber-50 px-5 py-3" role="status" aria-live="polite">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-amber-900">
                {number(receivedCount)} new citizen report{receivedCount === 1 ? '' : 's'}
              </p>
              <p className="mt-0.5 text-xs text-amber-800">Not yet opened by PACC. This count refreshes automatically every 15 seconds.</p>
            </div>
            <Button size="sm" variant="secondary" icon={RefreshCw} loading={newReports.loading || loading} onClick={refreshReports}>Refresh reports</Button>
          </div>
        </Card>
      )}
      <Card className="mb-4 grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:w-2/3">
        <Select aria-label="Report status" value={status} onChange={(e) => setQuery({ status: e.target.value })}>
          <option value="open">Open (not closed)</option>
          {Object.entries(REPORT_STATUS_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          <option value="all">All reports</option>
        </Select>
        <Select aria-label="Category" value={category} onChange={(e) => setQuery({ category: e.target.value })}>
          <option value="">All categories</option>
          {Object.entries(REPORT_CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </Select>
      </Card>

      {loading && !data && <PageLoader label="Loading reports…" withHeader={false} />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.data.length === 0 && <EmptyState title="No reports found" description={status === 'open' ? 'No citizen report is waiting for PACC.' : 'Try other filters.'} />}
      {data && data.data.length > 0 && (
        <Card className={`overflow-hidden ${loading ? 'opacity-60' : ''}`}>
          <ul className="divide-y divide-slate-100">
            {data.data.map((r) => (
              <li key={r.id} className="px-5 py-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold text-slate-900">{date(r.submitted_on)}</span>
                  <Pill className={STATUS_CLS[r.status]}>{REPORT_STATUS_LABELS[r.status] || r.status}</Pill>
                  {r.outcome && <Pill>{REPORT_OUTCOME_LABELS[r.outcome] || r.outcome}</Pill>}
                  <Pill className="bg-white ring-1 ring-inset ring-slate-200">{REPORT_CATEGORY_LABELS[r.category] || r.category}</Pill>
                  {r.photo_count > 0 && <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Images className="h-3.5 w-3.5" aria-hidden />{r.photo_count} photo{r.photo_count === 1 ? '' : 's'}</span>}
                </div>
                <p className="mt-1.5 line-clamp-3 whitespace-pre-line break-words text-slate-700">{r.description}</p>
                {r.latitude != null && r.longitude != null && (
                  <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    <span>Reporter’s device location:</span>
                    <a
                      href={`https://www.google.com/maps?q=${encodeURIComponent(`${r.latitude},${r.longitude}`)}`}
                      target="_blank"
                      rel="noreferrer"
                      className="font-medium text-brand-700 underline underline-offset-2"
                    >
                      {Number(r.latitude).toFixed(5)}, {Number(r.longitude).toFixed(5)} (open map)
                    </a>
                    <Pill className={r.location_review === 'verified' ? 'bg-emerald-50 text-emerald-800' : r.location_review === 'mismatch' ? 'bg-red-50 text-red-800' : 'bg-amber-50 text-amber-800'}>
                      Location {r.location_review === 'verified' ? 'verified' : r.location_review === 'mismatch' ? 'mismatch' : 'pending review'}
                    </Pill>
                    <Button size="sm" variant="secondary" loading={reviewingLocation === r.id} disabled={Boolean(reviewingLocation)} onClick={() => reviewLocation(r.id, 'verified')}>Verify location</Button>
                    <Button size="sm" variant="ghost" loading={reviewingLocation === r.id} disabled={Boolean(reviewingLocation)} onClick={() => reviewLocation(r.id, 'mismatch')}>Mark mismatch</Button>
                  </div>
                )}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
                  {r.project_id ? (
                    <Link to={`/pacc/projects/${r.project_id}`} className="font-semibold text-brand-700 hover:underline">
                      <span className="font-mono">{r.project_code}</span> {r.project_name}
                    </Link>
                  ) : (
                    <span className="text-slate-500"><span className="font-mono">{r.project_code}</span> {r.project_name}</span>
                  )}
                  {r.case_id && (
                    <Link to={`/pacc/cases/${r.case_id}`} className="inline-flex items-center gap-1 font-semibold text-brand-700 hover:underline">
                      <FolderOpen className="h-3.5 w-3.5" aria-hidden /> Attached to a case
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(n) => setQuery({ page: n })} />
        </Card>
      )}
    </>
  );
}
