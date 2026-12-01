import { Download, ExternalLink, PenLine, RotateCcw, ShieldCheck, Undo2, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Pill } from '../common/Badges.jsx';
import Button from '../common/Button.jsx';
import { Card, CardBody, CardHeader } from '../common/Card.jsx';
import ConfirmDialog from '../common/ConfirmDialog.jsx';
import { ErrorState, Skeleton } from '../common/Feedback.jsx';
import { Field, Select, Textarea } from '../common/Form.jsx';
import UploadSignedCopyModal from './UploadSignedCopyModal.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { useApi } from '../../hooks/useApi.js';
import { api } from '../../lib/api.js';
import { dateTime } from '../../lib/format.js';
import { SIGNED_TYPE_OPTIONS, SIGNING_STATUS_OPTIONS, signingStatusMeta } from '../../lib/signedReports.js';
import { ViewerLink } from '../../context/ImageViewerContext.jsx';
import { isImageFile } from '../../lib/imageViewer.js';

const linkCls = 'inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-brand-700 ring-1 ring-inset ring-slate-300 hover:bg-slate-50';

function ScanLine({ c, ref_no: refNo }) {
  const meta = signingStatusMeta(c.status);
  return (
    <div className="text-xs text-slate-600">
      <p className="flex flex-wrap items-center gap-2">
        <Pill className={meta.cls}>{meta.label}</Pill>
        <span>Uploaded by {c.uploaded_by_name || '—'} · {dateTime(c.created_at)}</span>
        {c.status === 'accepted' && <span>· Accepted{c.reviewed_by_name ? ` by ${c.reviewed_by_name}` : ''} {dateTime(c.reviewed_at)}</span>}
        {c.url ? (
          <ViewerLink images={[{ url: c.url, alt: `Signed copy of ${refNo}`, caption: `Signed copy of ${refNo}` }]} enabled={isImageFile({ mime: c.mime_type, url: c.url })} className="font-semibold text-brand-700 hover:underline">
            Signed scan<span className="sr-only"> of {refNo}</span>
          </ViewerLink>
        ) : (
          <span className="text-slate-400">File not available</span>
        )}
      </p>
      {c.status === 'returned' && c.review_note && (
        <p className="mt-1 break-words rounded bg-red-50 px-2 py-1 text-red-800">
          <span className="font-semibold">Returned{c.reviewed_by_name ? ` by ${c.reviewed_by_name}` : ''}:</span> {c.review_note}
        </p>
      )}
    </div>
  );
}

/**
 * The signed copies of reports (presentational). `readOnly` (Flags tab) keeps only the links to the original
 * and the scans; otherwise each action follows the API's per-viewer flags (can_upload, can_review, can_withdraw).
 */
export function SignedCopyList({ signings = [], readOnly = false, onUpload, onAccept, onReturn, onWithdraw, onOpenOriginal, busyId, emptyText = 'No signed copies yet.' }) {
  if (!signings.length) return <p className="text-sm text-slate-500">{emptyText}</p>;
  return (
    <ul className="divide-y divide-slate-100 rounded-lg bg-white ring-1 ring-slate-200">
      {signings.map((s) => {
        const meta = signingStatusMeta(s.status);
        const [latest, ...earlier] = s.copies || [];
        const busy = busyId === s.id || busyId === latest?.id;
        return (
          <li key={s.id} className="flex flex-wrap items-start gap-3 px-3 py-3 text-sm">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-900">{s.ref_no}</span>
                <Pill className={meta.cls}>{meta.label}</Pill>
                <span className="font-semibold text-slate-800">{s.report_label}</span>
                {s.project_code && <span className="text-slate-600">· {s.project_code}{s.project_name ? ` – ${s.project_name}` : ''}</span>}
              </p>
              {s.filter_text && <p className="text-xs text-slate-500">Filters: {s.filter_text}</p>}
              <p className="text-[11px] text-slate-400">Prepared by {s.generated_by_name || '—'} · {s.report_type === 'moa' ? 'generated' : 'downloaded for signing'} {dateTime(s.created_at)}</p>
              {latest && <ScanLine c={latest} ref_no={s.ref_no} />}
              {earlier.length > 0 && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-slate-500">Earlier scans ({earlier.length})</summary>
                  <div className="mt-1.5 space-y-1.5 border-l-2 border-slate-200 pl-3">
                    {earlier.map((c) => <ScanLine key={c.id} c={c} ref_no={s.ref_no} />)}
                  </div>
                </details>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button type="button" onClick={() => onOpenOriginal?.(s)} className={linkCls}>
                <Download className="h-3.5 w-3.5" aria-hidden /> Original PDF<span className="sr-only"> of {s.ref_no}</span>
              </button>
              {latest?.url && (
                <ViewerLink images={[{ url: latest.url, alt: `Signed copy of ${s.ref_no}`, caption: `Signed copy of ${s.ref_no}` }]} enabled={isImageFile({ mime: latest.mime_type, url: latest.url })} className={linkCls}>
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open scan<span className="sr-only"> of {s.ref_no}</span>
                </ViewerLink>
              )}
              {!readOnly && s.can_upload && (
                <Button size="sm" icon={Upload} disabled={busy} onClick={() => onUpload?.(s)}>{s.report_type === 'moa' ? 'Upload signed copy' : 'Upload signed scan'}</Button>
              )}
              {!readOnly && latest?.can_review && (
                <>
                  <button type="button" disabled={busy} onClick={() => onAccept?.(s, latest)} className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-700 px-2.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden />Accept
                  </button>
                  <button type="button" disabled={busy} onClick={() => onReturn?.(s, latest)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-red-700 ring-1 ring-inset ring-red-200 hover:bg-red-50 disabled:opacity-50">
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden />Return
                  </button>
                </>
              )}
              {!readOnly && latest?.can_withdraw && (
                <button type="button" disabled={busy} onClick={() => onWithdraw?.(s, latest)} className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-slate-600 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 disabled:opacity-50">
                  <Undo2 className="h-3.5 w-3.5" aria-hidden /> Withdraw
                </button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

const noteProblemOf = (note) => (note.trim().length < 5 || note.trim().length > 500 ? 'Give a reason (5–500 characters).' : null);

const MOA_TEXT = {
  title: 'Memorandum of Agreement',
  description:
    'The MOA between DPWH and the contractor, generated from this project’s data. Print it, have it signed by hand by both parties’ representatives and two witnesses, then upload a scan or photos of the signed pages. The Auditor accepts or returns it.',
  empty: 'No MOA generated yet.',
};

/**
 * Wet-signed copies (050, 052): the signed copies card. On the Reports page (every staff role) DPWH Personnel upload
 * the signed copy of a report they downloaded for signing (or of a MOA) and the Auditor accepts or returns it; a Type
 * filter narrows the list. For one project (`projectId`) it lists that project's `reportType` signings: the audit
 * report copies on the Flags tab (`readOnly`), or the MOA on the Documents tab. `refreshKey` reloads the list (after a
 * new download); `actions` adds header buttons.
 */
export default function SignedCopies({ projectId = null, reportType = null, readOnly = false, refreshKey = 0, actions = null }) {
  const toast = useToast();
  const [status, setStatus] = useState('');
  const [type, setType] = useState('');
  const fixedType = projectId ? reportType || 'project_audit' : null;
  const isMoa = fixedType === 'moa';
  const query = { ...(status ? { status } : {}), ...(projectId ? { project_id: projectId, report_type: fixedType } : type ? { report_type: type } : {}) };
  const list = useApi('/reports/signings', query, { select: (r) => r.data });
  const [uploading, setUploading] = useState(null);
  const [review, setReview] = useState(null); // { signing, copy, decision: 'accept' | 'return' | 'withdraw' }
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState(null);
  const reload = list.reload;
  useEffect(() => {
    if (refreshKey) reload?.();
  }, [refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const openOriginal = async (s) => {
    setBusyId(s.id);
    try {
      await api.download(`/reports/signings/${s.id}/original.pdf`, undefined, `${s.ref_no}.pdf`);
    } catch (e) {
      toast.error(e.message);
    } finally {
      setBusyId(null);
    }
  };
  const start = (decision) => (signing, copy) => {
    setNote('');
    setReview({ signing, copy, decision });
  };
  const decide = async () => {
    const { signing, copy, decision } = review;
    if (decision === 'withdraw') await api.del(`/reports/signed-copies/${copy.id}`);
    else await api.post(`/reports/signed-copies/${copy.id}/${decision}`, decision === 'return' ? { note: note.trim() } : {});
    toast.success(decision === 'accept' ? `Signed copy of ${signing.ref_no} accepted.` : decision === 'return' ? `Signed copy of ${signing.ref_no} returned.` : 'Signed scan withdrawn.');
    setReview(null);
    reload();
  };
  const noteProblem = review?.decision === 'return' ? noteProblemOf(note) : null;

  let body;
  if (list.loading && !list.data) body = <Skeleton className="h-24 w-full" />;
  else if (list.error) body = <ErrorState error={list.error} onRetry={reload} />;
  else
    body = (
      <SignedCopyList
        signings={list.data || []}
        readOnly={readOnly}
        busyId={busyId}
        onOpenOriginal={openOriginal}
        onUpload={setUploading}
        onAccept={start('accept')}
        onReturn={start('return')}
        onWithdraw={start('withdraw')}
        emptyText={isMoa ? MOA_TEXT.empty : projectId ? 'No signed copies of this project’s audit report yet.' : 'No signed copies yet.'}
      />
    );

  return (
    <Card className={projectId ? '' : 'lg:col-span-2'}>
      <CardHeader
        title={isMoa ? MOA_TEXT.title : projectId ? 'Signed audit reports' : 'Signed copies'}
        description={
          isMoa
            ? MOA_TEXT.description
            : projectId
              ? 'Audit reports of this project that were downloaded for signing, signed by hand and uploaded as a scan or photos.'
              : 'Reports downloaded for signing and project MOAs: print them, sign by hand, then upload a scan or photos of the signed pages. The Auditor compares the signed copy with the original and accepts or returns it.'
        }
        actions={
          <div className="flex flex-wrap items-end gap-2">
            {!projectId && (
              <Field label="Type" className="w-52">
                {(a) => (
                  <Select {...a} value={type} onChange={(e) => setType(e.target.value)}>
                    <option value="">All types</option>
                    {SIGNED_TYPE_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </Select>
                )}
              </Field>
            )}
            <Field label="Status" className="w-44">
              {(a) => (
                <Select {...a} value={status} onChange={(e) => setStatus(e.target.value)}>
                  <option value="">All</option>
                  {SIGNING_STATUS_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                </Select>
              )}
            </Field>
            {actions}
          </div>
        }
      />
      <CardBody>{body}</CardBody>
      <UploadSignedCopyModal
        open={Boolean(uploading)}
        signing={uploading}
        onClose={() => setUploading(null)}
        onUploaded={() => {
          setUploading(null);
          toast.success('Signed copy uploaded. It waits for the Auditor.');
          reload();
        }}
      />
      <ConfirmDialog
        open={Boolean(review)}
        onClose={() => setReview(null)}
        title={review?.decision === 'accept' ? 'Accept this signed copy?' : review?.decision === 'return' ? 'Return this signed copy?' : 'Withdraw this signed copy?'}
        description={review ? `${review.signing.report_label} · Ref. ${review.signing.ref_no}` : ''}
        confirmLabel={review?.decision === 'accept' ? 'Accept' : review?.decision === 'return' ? 'Return' : 'Withdraw'}
        confirmVariant={review?.decision === 'accept' ? 'primary' : 'danger'}
        confirmIcon={review?.decision === 'accept' ? ShieldCheck : review?.decision === 'return' ? RotateCcw : PenLine}
        confirmDisabled={Boolean(noteProblem)}
        onConfirm={decide}
      >
        {review?.decision === 'accept' && (
          <p>
            {review.signing.report_type === 'moa'
              ? 'Check that the signed copy matches the original MOA and that DPWH, the Contractor and both witnesses signed it. An accepted copy is final.'
              : 'Check that the signed copy matches the original PDF and that Prepared by, Checked by and Approved by signed it. An accepted copy is final.'}
          </p>
        )}
        {review?.decision === 'withdraw' && <p>The signed copy is removed so you can upload a corrected one.</p>}
        {review?.decision === 'return' && (
          <Field label="Reason for returning" required hint="Tell the uploader what to fix (5–500 characters). They can upload a new scan." error={note.trim() ? noteProblem : null}>
            {(a) => <Textarea {...a} value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} autoFocus />}
          </Field>
        )}
      </ConfirmDialog>
    </Card>
  );
}
