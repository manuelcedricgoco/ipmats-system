import { useSearchParams } from 'react-router-dom';
import { Card, PageHeader } from '../../components/common/Card.jsx';
import { EmptyState, ErrorState, PageLoader } from '../../components/common/Feedback.jsx';
import { Select } from '../../components/common/Form.jsx';
import Pagination from '../../components/common/Pagination.jsx';
import FlagAlertList from '../../components/pacc/FlagAlertList.jsx';
import { useApi } from '../../hooks/useApi.js';

/**
 * PACC flag alerts (GET /pacc/alerts): each time the system flag of a project became Yellow or Red, newest first,
 * with the reasons the system gave. A Red project is also in the inbox at once, without waiting for the Auditor.
 */
export default function PaccAlertsPage() {
  const [params, setParams] = useSearchParams();
  const flag = params.get('flag') || '';
  const page = Number(params.get('page') || 1);
  const { data, loading, error, reload } = useApi('/pacc/alerts', { flag, page, pageSize: 25 });
  const setQuery = (next) => {
    const p = new URLSearchParams();
    Object.entries({ flag, ...next }).forEach(([k, v]) => v && p.set(k, v));
    if (!next.page) p.delete('page');
    setParams(p, { replace: true });
  };

  return (
    <>
      <PageHeader eyebrow="PACC" title="Flag alerts" description="Projects whose system flag became Yellow (needs attention) or Red (for investigation), newest first, with the reasons the system found." />
      <Card className="mb-4 p-4">
        <Select aria-label="Alert flag" value={flag} onChange={(e) => setQuery({ flag: e.target.value })} className="w-60">
          <option value="">Yellow and Red</option>
          <option value="red">Red only</option>
          <option value="yellow">Yellow only</option>
        </Select>
      </Card>
      {loading && !data && <PageLoader label="Loading alerts…" withHeader={false} />}
      {error && <ErrorState error={error} onRetry={reload} />}
      {data && data.data.length === 0 && <EmptyState title="No flag alerts" description="No project's system flag has become Yellow or Red." />}
      {data && data.data.length > 0 && (
        <Card className={`overflow-hidden ${loading ? 'opacity-60' : ''}`}>
          <FlagAlertList alerts={data.data} />
          <Pagination page={data.page} pageSize={data.pageSize} total={data.total} onChange={(n) => setQuery({ page: n })} />
        </Card>
      )}
    </>
  );
}
