import { Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import Button from '../common/Button.jsx';
import { Alert } from '../common/Feedback.jsx';
import { Field, Input } from '../common/Form.jsx';
import Modal from '../common/Modal.jsx';
import { api } from '../../lib/api.js';
import { SIGNED_COPY_ACCEPT, checkSignedFile } from '../../lib/signedReports.js';

/**
 * Wet-signed reports (050): the DPWH Personnel who downloaded a report for signing uploads the scan of the
 * printed copy signed by hand (Prepared, Checked and Approved by). It waits for the Auditor (Submitted).
 * The API checks the file's bytes again; its message is shown as it comes.
 */
export default function UploadSignedCopyModal({ signing, open, onClose, onUploaded }) {
  const [file, setFile] = useState(null);
  const [problem, setProblem] = useState(null);
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setFile(null);
      setProblem(null);
      setErr(null);
    }
  }, [open]);

  const submit = async (e) => {
    e.preventDefault();
    const p = checkSignedFile(file);
    setProblem(p);
    if (p) return;
    setSaving(true);
    setErr(null);
    try {
      const body = new FormData();
      body.append('file', file);
      await api.post(`/reports/signings/${signing.id}/copies`, body);
      onUploaded?.();
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title="Upload the signed copy"
      description={signing ? `${signing.report_label} · Ref. ${signing.ref_no}` : ''}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>Cancel</Button>
          <Button type="submit" form="upload-signed-copy" icon={Upload} loading={saving}>Upload</Button>
        </>
      }
    >
      <form id="upload-signed-copy" onSubmit={submit} className="space-y-4">
        <p className="text-sm text-slate-600">
          Upload the scan of the printed report after it was signed by hand by Prepared by, Checked by and Approved by. The Auditor compares it with the original
          and accepts or returns it.
        </p>
        {err && <Alert tone="error">{err}</Alert>}
        <Field label="Scanned signed copy" required hint="PDF, JPEG, PNG or WebP, at most 15 MB." error={problem}>
          {(a) => <Input {...a} type="file" accept={SIGNED_COPY_ACCEPT} onChange={(e) => setFile(e.target.files?.[0] ?? null)} />}
        </Field>
      </form>
    </Modal>
  );
}
