/**
 * Wet-signed reports (migration 050). Signatures are handwritten: DPWH Personnel download a PDF report
 * "for signing" (flagged projects, financial, or one project's audit report) with a reference number,
 * print it, sign it by hand (Prepared, Checked and Approved by), scan it and upload the scan. The Auditor
 * accepts or returns it (with a reason), like finance receipts.
 *
 *   Signing status   the newest copy's status, or 'awaiting_upload' when nothing was uploaded yet.
 *   Copy status      submitted → accepted | returned (the Auditor). An accepted copy is final.
 *
 * Who may do what:
 *   create    DPWH Personnel ("Download for signing").
 *   upload    the Personnel who created the signing, while it has no copy waiting or accepted.
 *   review    the Auditor only (accept / return).
 *   withdraw  the uploader, while the copy is still submitted.
 *
 * Pure functions (no database); the database steps are in controllers/signedReportsController.js.
 */
import { badRequest, conflict, forbidden, notFound } from '../utils/httpError.js';

export const SIGNED_BUCKET = 'signed-reports';
export const SIGNED_REPORT_TYPES = Object.freeze(['flagged', 'financial', 'project_audit', 'moa']);
/** Signings that belong to one project: the audit report and the Memorandum of Agreement (052). */
export const PROJECT_REPORT_TYPES = Object.freeze(['project_audit', 'moa']);
export const SIGNED_COPY_MAX_BYTES = 15 * 1024 * 1024;
export const SIGNING_STATUSES = Object.freeze(['awaiting_upload', 'submitted', 'accepted', 'returned']);
export const REPORT_LABELS = Object.freeze({
  flagged: 'Flagged projects report',
  financial: 'Financial report',
  project_audit: 'Project audit report',
  moa: 'Memorandum of Agreement',
});

export const CREATE_ROLE_MESSAGE = 'Only DPWH Personnel can download reports for signing.';
export const UPLOAD_OWN_MESSAGE = 'Only the DPWH Personnel who downloaded this report for signing can upload its signed copy.';
export const REVIEW_ROLE_MESSAGE = 'Only the Auditor can accept or return signed copies.';
export const PENDING_COPY_MESSAGE = 'This report already has a signed copy waiting for the Auditor.';
export const ACCEPTED_SIGNING_MESSAGE = "This report's signed copy was already accepted.";
export const WITHDRAW_OWN_MESSAGE = 'You can only withdraw a submitted signed copy you uploaded.';
export const ACCEPTED_COPY_MESSAGE = 'An accepted signed copy cannot be changed.';
export const NOT_SUBMITTED_COPY_MESSAGE = 'Only a submitted signed copy can be accepted or returned.';
export const MOA_CONTRACTOR_MESSAGE = 'Assign a contractor to this project before generating its MOA.';
export const MOA_PENDING_MESSAGE = 'This project already has a MOA waiting for review or accepted.';
export const SIGNED_FILE_MESSAGE = 'Attach a PDF, JPEG, PNG or WebP file.';
export const SIGNED_SIZE_MESSAGE = 'The signed copy can be at most 15 MB.';

/** The line printed under the signature block of a copy for signing. */
export function signingNote(refNo, type = 'report') {
  const who = type === 'moa' ? 'DPWH, the Contractor and two witnesses' : 'Prepared, Checked and Approved by';
  return `Print, sign by hand (${who}), scan or photograph and upload this copy in IPMATS under reference no. ${refNo}.`;
}

/** A signing's status from its copies (newest first). */
export function signingStatus(copies = []) {
  return copies?.[0]?.status ?? 'awaiting_upload';
}

const asBoolean = (assert) => (args) => {
  try {
    assert(args);
    return true;
  } catch {
    return false;
  }
};

/**
 * A project gets a new MOA only while none of its MOAs is submitted or accepted (a returned one, or one
 * still awaiting upload, does not block: the contract may have changed). `signings`: the project's MOAs
 * with their status (newest copy's status).
 */
export function assertCanCreateMoa(signings = []) {
  if (signings.some((s) => s.status === 'submitted' || s.status === 'accepted')) throw conflict(MOA_PENDING_MESSAGE);
}

export function assertCanCreateSigning(user) {
  if (user?.role !== 'dpwh_personnel') throw forbidden(CREATE_ROLE_MESSAGE);
}

/** Upload: the creator, only when the newest copy is not waiting or accepted. */
export function assertCanUploadCopy({ user, signing, copies = [] }) {
  if (!signing) throw notFound('Signed report not found');
  if (user?.role !== 'dpwh_personnel' || !user?.id || signing.generated_by !== user.id) throw forbidden(UPLOAD_OWN_MESSAGE);
  const status = signingStatus(copies);
  if (status === 'submitted') throw conflict(PENDING_COPY_MESSAGE);
  if (status === 'accepted') throw conflict(ACCEPTED_SIGNING_MESSAGE);
}
export const canUploadCopy = asBoolean(assertCanUploadCopy);

export function assertCanReviewCopy(user) {
  if (user?.role !== 'auditor') throw forbidden(REVIEW_ROLE_MESSAGE);
}
export const SELF_REVIEW_MESSAGE = 'You prepared or uploaded this signed copy, so another Auditor must accept or return it.';
/** Owner decision (2026-12-02): whoever prepared the report or uploaded its copy never reviews it (e.g. after a role change). */
export function assertNotOwnCopy({ user, signing, copy }) {
  if (user?.id && (signing?.generated_by === user.id || copy?.uploaded_by === user.id)) throw forbidden(SELF_REVIEW_MESSAGE);
}
export const canReviewCopy = ({ user, copy, signing = null }) =>
  copy?.status === 'submitted' && asBoolean(assertCanReviewCopy)(user) && asBoolean(assertNotOwnCopy)({ user, signing, copy });

/** The status a decision ('accept' | 'return') leads to. Only a submitted copy can be decided. */
export function nextCopyStatus(copy, decision) {
  if (!copy) throw notFound('Signed copy not found');
  if (copy.status === 'accepted') throw conflict(ACCEPTED_COPY_MESSAGE);
  if (copy.status !== 'submitted') throw conflict(NOT_SUBMITTED_COPY_MESSAGE);
  if (decision === 'accept') return 'accepted';
  if (decision === 'return') return 'returned';
  throw badRequest('Choose accept or return.');
}

/** Withdraw: the uploader's own copy while it is still submitted (never an accepted one). */
export function assertCanWithdrawCopy({ user, copy }) {
  if (!copy) throw notFound('Signed copy not found');
  if (copy.status === 'accepted') throw conflict(ACCEPTED_COPY_MESSAGE);
  if (user?.role !== 'dpwh_personnel' || !user?.id || copy.uploaded_by !== user.id || copy.status !== 'submitted') throw forbidden(WITHDRAW_OWN_MESSAGE);
}
export const canWithdrawCopy = asBoolean(assertCanWithdrawCopy);
