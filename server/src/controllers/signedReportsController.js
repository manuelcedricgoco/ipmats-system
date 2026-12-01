/**
 * Wet-signed reports (migration 050). Signatures are handwritten, not digital:
 *   POST   /reports/signings                          DPWH Personnel: "Download for signing" { report_type, project_id?, filters? }
 *                                                     (report_type 'moa': generate the project's Memorandum of Agreement, 052)
 *                                                     → the report with a ref no. (RPT-2026-000123), stored as the original
 *   GET    /reports/signings                          staff: every signing with its scans (?status, report_type, project_id)
 *   GET    /reports/signings/:id/original.pdf         staff: the stored original PDF
 *   POST   /reports/signings/:id/copies               the Personnel who made it: upload the signed copy (multipart "file",
 *                                                     or 1–10 "pages" photos combined into one PDF, 052)
 *   DELETE /reports/signed-copies/:copyId             the uploader: withdraw a scan that is still submitted
 *   POST   /reports/signed-copies/:copyId/accept      the Auditor
 *   POST   /reports/signed-copies/:copyId/return      the Auditor, { note } (5–500 characters)
 * Rules: services/signedReports.js. Reads go through req.db (staff RLS); writes through the service role.
 * Signed copies do not change liquidation, flags or completion.
 */
import { randomUUID } from 'node:crypto';
import { adminClient } from '../config/supabase.js';
import { logActivity } from '../services/activityLog.js';
import { detectDocumentFormat } from '../services/imageFormat.js';
import { photosToPdf } from '../services/photosToPdf.js';
import { fillMissingNames } from '../services/profileNames.js';
import {
  REPORT_LABELS,
  SIGNED_BUCKET,
  SIGNED_FILE_MESSAGE,
  assertCanCreateMoa,
  assertCanCreateSigning,
  assertCanReviewCopy,
  assertNotOwnCopy,
  assertCanUploadCopy,
  assertCanWithdrawCopy,
  canReviewCopy,
  canUploadCopy,
  canWithdrawCopy,
  nextCopyStatus,
  signingStatus,
} from '../services/signedReports.js';
import { signedUrls } from '../services/storage.js';
import { badRequest, conflict, notFound, unwrap } from '../utils/httpError.js';
import { loadReport } from './reportsController.js';

const SIGNING_COLS = 'id, ref_no, report_type, project_id, filters, filter_text, original_path, generated_by, created_at';
const COPY_COLS = 'id, signing_id, storage_path, file_name, mime_type, size_bytes, status, review_note, reviewed_by, reviewed_at, uploaded_by, created_at';
const CHANGED_MESSAGE = 'This signed copy was changed by someone else. Reload and try again.';
const newestFirst = (a, b) => String(b.created_at).localeCompare(String(a.created_at));

/** Collect a pdfkit document into one Buffer. */
export function pdfToBuffer(doc) {
  return new Promise((resolve, reject) => {
    const parts = [];
    doc.on('data', (c) => parts.push(c));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
  });
}

async function loadSigning(db, id) {
  const row = unwrap(await db.from('report_signings').select(SIGNING_COLS).eq('id', id).maybeSingle());
  if (!row) throw notFound('Signed report not found');
  return row;
}

async function loadCopies(db, signingIds) {
  if (!signingIds.length) return [];
  return unwrap(await db.from('report_signed_copies').select(COPY_COLS).in('signing_id', signingIds)).sort(newestFirst);
}

async function loadCopy(copyId) {
  const row = unwrap(await adminClient.from('report_signed_copies').select(COPY_COLS).eq('id', copyId).maybeSingle());
  if (!row) throw notFound('Signed copy not found');
  return row;
}

/**
 * Signings as the viewer gets them: status, report label, project, names, short-lived links (never the
 * storage path) and what this viewer may do.
 */
async function signingsForViewer(db, signings, user) {
  const copies = await loadCopies(db, signings.map((s) => s.id));
  const projectIds = [...new Set(signings.map((s) => s.project_id).filter(Boolean))];
  const projects = projectIds.length ? unwrap(await db.from('projects').select('id, project_code, name').in('id', projectIds)) : [];
  const projectById = new Map(projects.map((p) => [p.id, p]));
  const urls = await signedUrls(SIGNED_BUCKET, [...signings.map((s) => s.original_path), ...copies.map((c) => c.storage_path)]);
  const named = await fillMissingNames(signings.map((s) => ({ ...s, generated_by_name: null })), [{ id: 'generated_by', name: 'generated_by_name' }]);
  const namedCopies = await fillMissingNames(
    copies.map((c) => ({ ...c, uploaded_by_name: null, reviewed_by_name: null })),
    [
      { id: 'uploaded_by', name: 'uploaded_by_name' },
      { id: 'reviewed_by', name: 'reviewed_by_name' },
    ],
  );
  return named.map(({ original_path: originalPath, ...s }) => {
    const own = namedCopies.filter((c) => c.signing_id === s.id);
    const project = projectById.get(s.project_id);
    return {
      ...s,
      report_label: REPORT_LABELS[s.report_type] ?? s.report_type,
      project_code: project?.project_code ?? null,
      project_name: project?.name ?? null,
      status: signingStatus(own),
      original_url: urls[originalPath] ?? null,
      can_upload: canUploadCopy({ user, signing: s, copies: own }),
      copies: own.map(({ storage_path: path, ...c }) => ({
        ...c,
        url: urls[path] ?? null,
        can_review: canReviewCopy({ user, copy: c, signing: s }),
        can_withdraw: canWithdrawCopy({ user, copy: c }),
      })),
    };
  });
}

async function signingView(id, user) {
  const [view] = await signingsForViewer(adminClient, [await loadSigning(adminClient, id)], user);
  return view;
}

/** The status of each MOA of a project (all but `exceptId`), for the one-MOA-at-a-time rule (052). */
async function moaStatuses(projectId, exceptId = null) {
  const moas = unwrap(await adminClient.from('report_signings').select(SIGNING_COLS).eq('project_id', projectId).eq('report_type', 'moa')).filter((m) => m.id !== exceptId);
  const copies = await loadCopies(adminClient, moas.map((m) => m.id));
  return moas.map((m) => ({ status: signingStatus(copies.filter((c) => c.signing_id === m.id)) }));
}

export async function createSigning(req, res) {
  assertCanCreateSigning(req.user);
  const { report_type: type, project_id: projectId = null, filters = {} } = req.body;
  // read as the caller first: an unknown project is 404 before anything is saved
  const report = await loadReport(req, type, { query: filters, projectId });
  // a new MOA only while none of the project's MOAs is waiting for the Auditor or accepted
  if (type === 'moa') assertCanCreateMoa(await moaStatuses(projectId));
  const id = randomUUID();
  const originalPath = `${id}/original.pdf`;
  const row = unwrap(
    await adminClient
      .from('report_signings')
      .insert({ id, report_type: type, project_id: projectId, filters, filter_text: report.filterText || null, original_path: originalPath, generated_by: req.user.id })
      .select(SIGNING_COLS)
      .single(),
  );
  try {
    const pdf = await pdfToBuffer(report.build({ refNo: row.ref_no }));
    const up = await adminClient.storage.from(SIGNED_BUCKET).upload(originalPath, pdf, { contentType: 'application/pdf', upsert: false });
    if (up.error) throw Object.assign(new Error('Storage upload failed'), { cause: up.error });
  } catch (err) {
    // never leave a ref no. without its original
    await adminClient.from('report_signings').delete().eq('id', id);
    await adminClient.storage.from(SIGNED_BUCKET).remove([originalPath]);
    throw err;
  }
  const what = report.project ? `${REPORT_LABELS[type]} of ${report.project.project_code}` : REPORT_LABELS[type];
  await logActivity(req, {
    action: 'report.signing_create',
    entityType: 'report_signing',
    entityId: id,
    projectId,
    summary: `Downloaded the ${what} for signing (${row.ref_no})`,
    details: { ref_no: row.ref_no, report_type: type, filters },
  });
  res.status(201).json({ data: await signingView(id, req.user) });
}

export async function listSignings(req, res) {
  const { status, report_type: type, project_id: projectId } = req.query;
  let q = req.db.from('report_signings').select(SIGNING_COLS);
  if (type) q = q.eq('report_type', type);
  if (projectId) q = q.eq('project_id', projectId);
  const rows = unwrap(await q.order('created_at', { ascending: false }).limit(500)).sort(newestFirst);
  const views = await signingsForViewer(req.db, rows, req.user);
  res.json({ data: status ? views.filter((v) => v.status === status) : views });
}

export async function downloadOriginal(req, res) {
  const signing = await loadSigning(req.db, req.params.id);
  const { data, error } = await adminClient.storage.from(SIGNED_BUCKET).download(signing.original_path);
  if (error || !data) throw notFound('The original PDF of this report was not found');
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${signing.ref_no}.pdf"`);
  res.send(Buffer.from(await data.arrayBuffer()));
}

export async function uploadCopy(req, res) {
  const signing = await loadSigning(adminClient, req.params.id);
  assertCanUploadCopy({ user: req.user, signing, copies: await loadCopies(adminClient, [signing.id]) });
  // two MOAs generated before any upload: only one of a project's MOAs may wait for the Auditor or be accepted
  if (signing.report_type === 'moa') assertCanCreateMoa(await moaStatuses(signing.project_id, signing.id));
  // page photos from the camera become one PDF; a scan is stored as it is
  const upload = req.pages
    ? { buffer: await photosToPdf(req.pages.map((p) => p.buffer)), originalname: `${signing.ref_no}-photos.pdf` }
    : req.file;
  const format = upload && detectDocumentFormat(upload.buffer);
  if (!format) throw badRequest(SIGNED_FILE_MESSAGE, [{ field: 'file', message: SIGNED_FILE_MESSAGE }]);

  const storagePath = `${signing.id}/${randomUUID()}.${format.ext}`;
  const up = await adminClient.storage.from(SIGNED_BUCKET).upload(storagePath, upload.buffer, { contentType: format.mime, upsert: false });
  if (up.error) throw Object.assign(new Error('Storage upload failed'), { cause: up.error });
  const insert = await adminClient
    .from('report_signed_copies')
    .insert({
      signing_id: signing.id,
      storage_path: storagePath,
      file_name: String(upload.originalname || `signed.${format.ext}`).slice(0, 200) || `signed.${format.ext}`,
      mime_type: format.mime,
      size_bytes: upload.buffer.length,
      uploaded_by: req.user.id,
    })
    .select(COPY_COLS)
    .single();
  if (insert.error) {
    await adminClient.storage.from(SIGNED_BUCKET).remove([storagePath]); // never leave an orphan file
    unwrap(insert);
  }
  const copy = insert.data;
  // two uploads at once: keep the first, refuse the second
  const waiting = (await loadCopies(adminClient, [signing.id])).filter((c) => c.status === 'submitted');
  if (waiting.length > 1 && waiting[waiting.length - 1].id !== copy.id) {
    await adminClient.from('report_signed_copies').delete().eq('id', copy.id);
    await adminClient.storage.from(SIGNED_BUCKET).remove([storagePath]);
    assertCanUploadCopy({ user: req.user, signing, copies: waiting }); // throws 409
  }
  await logActivity(req, {
    action: 'report.signed_copy_upload',
    entityType: 'report_signed_copy',
    entityId: copy.id,
    projectId: signing.project_id,
    summary: `Uploaded the signed copy of ${signing.ref_no}`,
    details: { ref_no: signing.ref_no, signing_id: signing.id, mime_type: copy.mime_type, size_bytes: copy.size_bytes },
  });
  const [out] = (await signingView(signing.id, req.user)).copies.filter((c) => c.id === copy.id);
  res.status(201).json({ data: out });
}

async function decideCopy(req, res, decision) {
  assertCanReviewCopy(req.user);
  const note = decision === 'return' ? req.body.note : null;
  const copy = await loadCopy(req.params.copyId);
  assertNotOwnCopy({ user: req.user, signing: await loadSigning(adminClient, copy.signing_id), copy });
  const status = nextCopyStatus(copy, decision);
  // Only a copy that is still submitted changes (two reviewers at once: the second gets 409).
  const updated = unwrap(
    await adminClient
      .from('report_signed_copies')
      .update({ status, review_note: note, reviewed_by: req.user.id, reviewed_at: new Date().toISOString() })
      .eq('id', copy.id)
      .eq('status', 'submitted')
      .select(COPY_COLS),
  );
  if (!updated.length) {
    nextCopyStatus(await loadCopy(copy.id), decision); // throws the current reason (404 / 409)
    throw conflict(CHANGED_MESSAGE);
  }
  const signing = await loadSigning(adminClient, copy.signing_id);
  await logActivity(req, {
    action: decision === 'accept' ? 'report.signed_copy_accept' : 'report.signed_copy_return',
    entityType: 'report_signed_copy',
    entityId: copy.id,
    projectId: signing.project_id,
    summary: `${decision === 'accept' ? 'Accepted' : 'Returned'} the signed copy of ${signing.ref_no}${note ? `: ${note}` : ''}`,
    details: { ref_no: signing.ref_no, signing_id: signing.id, status, note },
  });
  const [out] = (await signingView(signing.id, req.user)).copies.filter((c) => c.id === copy.id);
  res.json({ data: out });
}

export const acceptCopy = (req, res) => decideCopy(req, res, 'accept');
export const returnCopy = (req, res) => decideCopy(req, res, 'return');

export async function withdrawCopy(req, res) {
  const copy = await loadCopy(req.params.copyId);
  assertCanWithdrawCopy({ user: req.user, copy });
  const deleted = unwrap(await adminClient.from('report_signed_copies').delete().eq('id', copy.id).eq('status', 'submitted').select('id'));
  if (!deleted.length) {
    assertCanWithdrawCopy({ user: req.user, copy: await loadCopy(copy.id) }); // throws the current reason
    throw conflict(CHANGED_MESSAGE);
  }
  await adminClient.storage.from(SIGNED_BUCKET).remove([copy.storage_path]);
  const signing = await loadSigning(adminClient, copy.signing_id);
  await logActivity(req, {
    action: 'report.signed_copy_withdraw',
    entityType: 'report_signed_copy',
    entityId: copy.id,
    projectId: signing.project_id,
    summary: `Withdrew the signed copy of ${signing.ref_no}`,
    details: { ref_no: signing.ref_no, signing_id: signing.id },
  });
  res.status(204).end();
}
