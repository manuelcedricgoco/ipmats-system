import { FileSignature } from 'lucide-react';
import { useState } from 'react';
import Button from '../common/Button.jsx';
import SignedCopies from './SignedCopies.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { api } from '../../lib/api.js';

/**
 * Memorandum of Agreement (052) on a project's Documents tab. DPWH Personnel who can edit the project generate the
 * MOA between DPWH and the contractor (filled from the project; blank lines for the handwritten signatures of both
 * representatives and two witnesses) and download it to print. The signed copy is uploaded below (a scan or photos)
 * and the Auditor accepts or returns it. A project needs a contractor first.
 */
export default function MoaCard({ project, canEdit }) {
  const { hasRole } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const canGenerate = canEdit && hasRole('dpwh_personnel');
  const noContractor = !project?.contractor_id;

  const generate = async () => {
    setBusy(true);
    try {
      const { data } = await api.post('/reports/signings', { report_type: 'moa', project_id: project.id });
      toast.success(`MOA ${data.ref_no} generated. Print it and have it signed by hand.`);
      setRefreshKey((k) => k + 1);
      await api.download(`/reports/signings/${data.id}/original.pdf`, undefined, `${data.ref_no}.pdf`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusy(false);
    }
  };

  const actions = canGenerate ? (
    <div className="flex flex-col items-end gap-1">
      <Button size="sm" icon={FileSignature} loading={busy} disabled={noContractor} onClick={generate}>Generate MOA</Button>
      {noContractor && <span className="text-[11px] text-slate-500">Assign a contractor first.</span>}
    </div>
  ) : null;

  return <SignedCopies projectId={project.id} reportType="moa" refreshKey={refreshKey} actions={actions} />;
}
