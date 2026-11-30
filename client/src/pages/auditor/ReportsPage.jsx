import { Download, FileText, PenLine } from 'lucide-react';
import { useState } from 'react';
import Button from '../../components/common/Button.jsx';
import { Card, CardBody, CardHeader, PageHeader } from '../../components/common/Card.jsx';
import { Field, Select } from '../../components/common/Form.jsx';
import SignedCopies from '../../components/reports/SignedCopies.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { useReference } from '../../hooks/useReference.js';
import { api } from '../../lib/api.js';
import { STATUS_META } from '../../lib/constants.js';
import { todayIso } from '../../lib/format.js';

/**
 * WEEK 3 — Reports page (Tracy Ann Milaflores, front-end): PDF-only downloads of the flagged projects report,
 * the financial report and one project's audit report. Every PDF ends with a Prepared / Checked / Approved by block.
 * Wet-signed reports (050): DPWH Personnel also "Download for signing" (a copy with a ref no.), sign it by hand and
 * upload the scan in the Signed copies card, where the Auditor accepts or returns it.
 */
export default function ReportsPage() {
  const toast = useToast();
  const { hasRole } = useAuth();
  const canSign = hasRole('dpwh_personnel');
  const [signedKey, setSignedKey] = useState(0);
  const { ref } = useReference();
  const projects = useApi('/projects', { pageSize: 100, sort: 'project_code', order: 'asc' }, { select: (r) => r.data });
  const [f, setF] = useState({ flag: 'flagged', municipality_id: '', contractor_id: '', status: '' });
  const [fin, setFin] = useState({ municipality_id: '', agency_id: '', contractor_id: '', status: '' });
  const [projectId, setProjectId] = useState('');
  const [busy, setBusy] = useState('');
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setFi = (k) => (e) => setFin((x) => ({ ...x, [k]: e.target.value }));
  const finFilters = Object.fromEntries(Object.entries(fin).filter(([, v]) => v));
  const filters = Object.fromEntries(Object.entries(f).filter(([, v]) => v));

  const download = async (key, path, query, name) => {
    setBusy(key);
    try {
      await api.download(path, query, name);
      toast.success('Download started.');
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };

  /** Download for signing: the API saves the report with a ref no.; the stored original is then downloaded. */
  const downloadForSigning = async (key, body) => {
    setBusy(key);
    try {
      const { data } = await api.post('/reports/signings', body);
      await api.download(`/reports/signings/${data.id}/original.pdf`, undefined, `${data.ref_no}.pdf`);
      toast.success(`Ref. ${data.ref_no} downloaded. Print it, sign it by hand, scan it and upload it under Signed copies.`);
      setSignedKey((k) => k + 1);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <PageHeader eyebrow="Reports" title="Downloadable reports" description="PDF reports with charts: flagged projects, the financial report and the audit report of one project. Every report ends with a Prepared by / Checked by / Approved by signature block (the names under Checked by and Approved by are set by the Administrator in System Settings)." />
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <Card className="lg:col-span-2">
          <CardHeader title="Flagged projects report (PDF)" description="Every matching project with its flag, the reasons, the auditor's decision and the audit findings." />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Flags">
                {(a) => (
                  <Select {...a} value={f.flag} onChange={set('flag')}>
                    <option value="flagged">Yellow and Red</option>
                    <option value="red">Red only</option>
                    <option value="yellow">Yellow only</option>
                    <option value="all">All projects</option>
                  </Select>
                )}
              </Field>
              <Field label="Municipality">
                {(a) => (
                  <Select {...a} value={f.municipality_id} onChange={set('municipality_id')}>
                    <option value="">All</option>
                    {ref?.municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Contractor">
                {(a) => (
                  <Select {...a} value={f.contractor_id} onChange={set('contractor_id')}>
                    <option value="">All</option>
                    {ref?.contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Status">
                {(a) => (
                  <Select {...a} value={f.status} onChange={set('status')}>
                    <option value="">Any</option>
                    {Object.entries(STATUS_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
                  </Select>
                )}
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button icon={FileText} loading={busy === 'pdf'} onClick={() => download('pdf', '/reports/flagged.pdf', filters, `ipmats-flagged-projects-${todayIso()}.pdf`)}>Download flagged projects PDF</Button>
              {canSign && <Button variant="secondary" icon={PenLine} loading={busy === 'sign-flagged'} onClick={() => downloadForSigning('sign-flagged', { report_type: 'flagged', filters })}>Download for signing</Button>}
            </div>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="Project audit report (PDF)" description="Profile, progress, finances, flag reasons, auditor decisions, findings and flag history." />
          <CardBody className="space-y-4">
            <Field label="Project">
              {(a) => (
                <Select {...a} value={projectId} onChange={(e) => setProjectId(e.target.value)}>
                  <option value="">Choose a project</option>
                  {projects.data?.map((p) => <option key={p.id} value={p.id}>{p.project_code} – {p.name}</option>)}
                </Select>
              )}
            </Field>
            <div className="flex flex-wrap gap-2">
              <Button icon={Download} disabled={!projectId} loading={busy === 'one'} onClick={() => download('one', `/reports/projects/${projectId}/audit.pdf`, undefined, 'audit-report.pdf')}>Download project audit PDF</Button>
              {canSign && <Button variant="secondary" icon={PenLine} disabled={!projectId} loading={busy === 'sign-one'} onClick={() => downloadForSigning('sign-one', { report_type: 'project_audit', project_id: projectId })}>Download for signing</Button>}
            </div>
          </CardBody>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Financial report (PDF)" description="Contract, revised contract, disbursed, expenses and liquidation of every project with a chart of the top projects and a totals row. Same figures as Financial Monitoring." />
          <CardBody className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <Field label="Municipality">
                {(a) => (
                  <Select {...a} value={fin.municipality_id} onChange={setFi('municipality_id')}>
                    <option value="">All</option>
                    {ref?.municipalities.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Implementing office">
                {(a) => (
                  <Select {...a} value={fin.agency_id} onChange={setFi('agency_id')}>
                    <option value="">All</option>
                    {ref?.agencies?.map((x) => <option key={x.id} value={x.id}>{x.name.replace(/^DPWH /, '')}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Contractor">
                {(a) => (
                  <Select {...a} value={fin.contractor_id} onChange={setFi('contractor_id')}>
                    <option value="">All</option>
                    {ref?.contractors.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                  </Select>
                )}
              </Field>
              <Field label="Status">
                {(a) => (
                  <Select {...a} value={fin.status} onChange={setFi('status')}>
                    <option value="">Any</option>
                    {Object.entries(STATUS_META).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}
                  </Select>
                )}
              </Field>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button icon={FileText} loading={busy === 'fin'} onClick={() => download('fin', '/reports/financial.pdf', finFilters, `ipmats-financial-report-${todayIso()}.pdf`)}>Download financial report PDF</Button>
              {canSign && <Button variant="secondary" icon={PenLine} loading={busy === 'sign-fin'} onClick={() => downloadForSigning('sign-fin', { report_type: 'financial', filters: finFilters })}>Download for signing</Button>}
            </div>
          </CardBody>
        </Card>
        <SignedCopies refreshKey={signedKey} />
      </div>
    </>
  );
}
