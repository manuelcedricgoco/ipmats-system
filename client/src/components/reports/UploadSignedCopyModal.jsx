import { Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import Button from '../common/Button.jsx';
import { Alert } from '../common/Feedback.jsx';
import CameraOrFile from '../common/CameraOrFile.jsx';
import { Field } from '../common/Form.jsx';
import Modal from '../common/Modal.jsx';
import { api } from '../../lib/api.js';
import { SIGNED_COPY_ACCEPT, SIGNED_PAGES_MAX, checkSignedFile, checkSignedPages } from '../../lib/signedReports.js';

/**
 * Wet-signed copies (050, 052): the DPWH Personnel who downloaded a report for signing, or generated a project's
 * MOA, uploads the printed copy signed by hand — a scanned file, or photos of each signed page taken with the
 * camera (the API combines them into one PDF). It waits for the Auditor (Submitted). The API checks the bytes
 * again; its message is shown as it comes.
 */
export default function UploadSignedCopyModal({ signing, open, onClose, onUploaded }) {
  const [picked, setPicked] = useState(null); // { kind: 'file', file } | { kind: 'photos', pages }
  const [problem, setProblem] = useState(null);
  const [err, setErr] = useState(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) {
      setPicked(null);
      setProblem(null);
      setErr(null);
    }
  }, [open]);

  const isMoa = signing?.report_type === 'moa';
  const submit = async (e) => {
    e.preventDefault();
    const photos = picked?.kind === 'photos';
    const p = photos ? checkSignedPages(picked.pages) : checkSignedFile(picked?.file);
    setProblem(p);
    if (p) return;
    setSaving(true);
    setErr(null);
    try {
      const body = new FormData();
      if (photos) picked.pages.forEach((page) => body.append('pages', page));
      else body.append('file', picked.file);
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
      size="md"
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
          {isMoa
            ? 'Upload the printed MOA after it was signed by hand by the DPWH representative, the Contractor’s representative and two witnesses.'
            : 'Upload the printed report after it was signed by hand by Prepared by, Checked by and Approved by.'}{' '}
          Scan it, or take a clear photo of every signed page. The Auditor compares it with the original and accepts or returns it.
        </p>
        {err && <Alert tone="error">{err}</Alert>}
        <Field
          label="Signed copy"
          required
          hint={picked?.kind === 'photos' ? `JPEG, PNG or WebP photos, up to ${SIGNED_PAGES_MAX} pages; they are combined into one PDF.` : 'PDF, JPEG, PNG or WebP, at most 15 MB.'}
          error={problem}
        >
          {(a) => <CameraOrFile key={open ? signing?.id : 'closed'} id={a.id} invalid={Boolean(problem)} accept={SIGNED_COPY_ACCEPT} maxPages={SIGNED_PAGES_MAX} onChange={(v) => { setPicked(v); setProblem(null); }} disabled={saving} />}
        </Field>
      </form>
    </Modal>
  );
}
