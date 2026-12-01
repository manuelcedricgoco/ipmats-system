// Wet-signed reports (050): the pure rules (who may create, upload, review, withdraw; a signing's
// status) and the migration's tables, checks and bucket.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import {
  ACCEPTED_SIGNING_MESSAGE,
  CREATE_ROLE_MESSAGE,
  PENDING_COPY_MESSAGE,
  REVIEW_ROLE_MESSAGE,
  SIGNED_BUCKET,
  SIGNED_COPY_MAX_BYTES,
  SIGNED_REPORT_TYPES,
  UPLOAD_OWN_MESSAGE,
  WITHDRAW_OWN_MESSAGE,
  assertCanCreateSigning,
  assertCanReviewCopy,
  assertCanUploadCopy,
  assertCanWithdrawCopy,
  canReviewCopy,
  canUploadCopy,
  canWithdrawCopy,
  nextCopyStatus,
  signingNote,
  signingStatus,
} from '../services/signedReports.js';

const personnel = { id: 'per-id', role: 'dpwh_personnel' };
const personnel2 = { id: 'per2-id', role: 'dpwh_personnel' };
const auditor = { id: 'aud-id', role: 'auditor' };
const admin = { id: 'adm-id', role: 'admin' };
const signing = { id: 's1', ref_no: 'RPT-2026-000001', generated_by: 'per-id' };
const copy = (status, extra = {}) => ({ id: `c-${status}`, status, uploaded_by: 'per-id', ...extra });

const throwsWith = (fn, status, message) =>
  assert.throws(fn, (err) => {
    assert.equal(err.status, status);
    if (message) assert.equal(err.message, message);
    return true;
  });

describe('signed reports: constants', () => {
  it('uses the signed-reports bucket, the three report types plus the MOA, and 15 MB', () => {
    assert.equal(SIGNED_BUCKET, 'signed-reports');
    assert.deepEqual([...SIGNED_REPORT_TYPES], ['flagged', 'financial', 'project_audit', 'moa']);
    assert.equal(SIGNED_COPY_MAX_BYTES, 15 * 1024 * 1024);
  });

  it('tells the signer what to do with the printed copy, with its ref no.', () => {
    assert.equal(
      signingNote('RPT-2026-000123'),
      'Print, sign by hand (Prepared, Checked and Approved by), scan or photograph and upload this copy in IPMATS under reference no. RPT-2026-000123.',
    );
    assert.equal(
      signingNote('MOA-2026-000001', 'moa'),
      'Print, sign by hand (DPWH, the Contractor and two witnesses), scan or photograph and upload this copy in IPMATS under reference no. MOA-2026-000001.',
    );
  });
});

describe('signed reports: status', () => {
  it('is awaiting upload with no copies', () => {
    assert.equal(signingStatus([]), 'awaiting_upload');
    assert.equal(signingStatus(undefined), 'awaiting_upload');
  });
  it('follows the newest copy (copies newest first)', () => {
    assert.equal(signingStatus([copy('submitted'), copy('returned')]), 'submitted');
    assert.equal(signingStatus([copy('returned')]), 'returned');
    assert.equal(signingStatus([copy('accepted'), copy('returned')]), 'accepted');
  });
});

describe('signed reports: who may do what', () => {
  it('only DPWH Personnel download reports for signing', () => {
    assert.doesNotThrow(() => assertCanCreateSigning(personnel));
    for (const u of [auditor, admin, { role: 'pacc' }, null]) throwsWith(() => assertCanCreateSigning(u), 403, CREATE_ROLE_MESSAGE);
  });

  it('only the Personnel who made the signing uploads its scan', () => {
    assert.doesNotThrow(() => assertCanUploadCopy({ user: personnel, signing, copies: [] }));
    throwsWith(() => assertCanUploadCopy({ user: personnel2, signing, copies: [] }), 403, UPLOAD_OWN_MESSAGE);
    throwsWith(() => assertCanUploadCopy({ user: auditor, signing, copies: [] }), 403, UPLOAD_OWN_MESSAGE);
    throwsWith(() => assertCanUploadCopy({ user: personnel, signing: null, copies: [] }), 404);
    assert.equal(canUploadCopy({ user: personnel2, signing, copies: [] }), false);
  });

  it('refuses a new scan while one waits for the Auditor or one was accepted; allows it after a return', () => {
    throwsWith(() => assertCanUploadCopy({ user: personnel, signing, copies: [copy('submitted')] }), 409, PENDING_COPY_MESSAGE);
    throwsWith(() => assertCanUploadCopy({ user: personnel, signing, copies: [copy('accepted')] }), 409, ACCEPTED_SIGNING_MESSAGE);
    assert.equal(canUploadCopy({ user: personnel, signing, copies: [copy('returned')] }), true);
  });

  it('only the Auditor accepts or returns', () => {
    assert.doesNotThrow(() => assertCanReviewCopy(auditor));
    for (const u of [personnel, admin, null]) throwsWith(() => assertCanReviewCopy(u), 403, REVIEW_ROLE_MESSAGE);
    assert.equal(canReviewCopy({ user: auditor, copy: copy('submitted') }), true);
    assert.equal(canReviewCopy({ user: auditor, copy: copy('returned') }), false);
    assert.equal(canReviewCopy({ user: admin, copy: copy('submitted') }), false);
  });

  it('decides only a submitted copy', () => {
    assert.equal(nextCopyStatus(copy('submitted'), 'accept'), 'accepted');
    assert.equal(nextCopyStatus(copy('submitted'), 'return'), 'returned');
    throwsWith(() => nextCopyStatus(copy('accepted'), 'return'), 409);
    throwsWith(() => nextCopyStatus(copy('returned'), 'accept'), 409);
    throwsWith(() => nextCopyStatus(null, 'accept'), 404);
  });

  it('lets the uploader withdraw only their own submitted copy', () => {
    assert.doesNotThrow(() => assertCanWithdrawCopy({ user: personnel, copy: copy('submitted') }));
    throwsWith(() => assertCanWithdrawCopy({ user: personnel2, copy: copy('submitted') }), 403, WITHDRAW_OWN_MESSAGE);
    throwsWith(() => assertCanWithdrawCopy({ user: personnel, copy: copy('accepted') }), 409);
    throwsWith(() => assertCanWithdrawCopy({ user: personnel, copy: copy('returned') }), 403, WITHDRAW_OWN_MESSAGE);
    assert.equal(canWithdrawCopy({ user: personnel, copy: copy('submitted') }), true);
    assert.equal(canWithdrawCopy({ user: auditor, copy: copy('submitted') }), false);
  });
});

describe('migration 050', () => {
  const code = readFileSync(new URL('../../../database/migrations/050_signed_reports.sql', import.meta.url), 'utf8').replace(/--.*$/gm, '');
  it('creates report_signings with the ref no., the type and the project rule', () => {
    assert.match(code, /create table if not exists public\.report_signings \(/);
    assert.match(code, /ref_no\s+text not null unique/);
    assert.match(code, /'RPT-' \|\| to_char\(now\(\) at time zone 'Asia\/Manila', 'YYYY'\) \|\| '-' \|\| lpad\(nextval\('public\.report_signing_ref_seq'::regclass\)::text, 6, '0'\)/);
    assert.match(code, /report_type\s+text not null check \(report_type in \('flagged', 'financial', 'project_audit'\)\)/);
    assert.match(code, /constraint report_signings_project check \(\(report_type = 'project_audit'\) = \(project_id is not null\)\)/);
    assert.match(code, /original_path\s+text not null unique/);
  });
  it('creates report_signed_copies with the receipt-style checks and guard', () => {
    assert.match(code, /signing_id\s+uuid not null references public\.report_signings \(id\) on delete cascade/);
    assert.match(code, /status\s+text not null default 'submitted' check \(status in \('submitted', 'accepted', 'returned'\)\)/);
    assert.match(code, /constraint report_signed_copies_returned_note check \(status <> 'returned' or coalesce\(char_length\(trim\(review_note\)\), 0\) >= 5\)/);
    assert.match(code, /constraint report_signed_copies_reviewed_at check \(\(status = 'submitted'\) = \(reviewed_at is null\)\)/);
    assert.match(code, /raise exception 'An accepted signed copy cannot be changed\.'/);
    assert.match(code, /create trigger report_signed_copies_guard before update or delete on public\.report_signed_copies/);
  });
  it('lets staff read, nobody else write, and makes a private 15 MB bucket', () => {
    assert.match(code, /revoke all on public\.report_signings, public\.report_signed_copies from anon, authenticated;/);
    assert.match(code, /create policy "report signings: staff read" on public\.report_signings\s+for select to authenticated using \(\(select private\.is_staff\(\)\)\);/);
    assert.match(code, /create policy "report signed copies: staff read" on public\.report_signed_copies\s+for select to authenticated using \(\(select private\.is_staff\(\)\)\);/);
    assert.match(code, /values \('signed-reports', 'signed-reports', false, 15728640, array\['application\/pdf', 'image\/jpeg', 'image\/png', 'image\/webp'\]\)/);
  });
});

describe('owner decision 2026-12-02: no self-review of a signed copy', async () => {
  const { assertNotOwnCopy, canReviewCopy } = await import('../services/signedReports.js');
  const auditor = { id: 'aud', role: 'auditor' };
  const copy = { status: 'submitted', uploaded_by: 'per' };
  it('an Auditor who prepared or uploaded the copy cannot accept or return it', () => {
    assert.throws(() => assertNotOwnCopy({ user: auditor, signing: { generated_by: 'aud' }, copy }), /another Auditor/);
    assert.throws(() => assertNotOwnCopy({ user: auditor, signing: { generated_by: 'per' }, copy: { ...copy, uploaded_by: 'aud' } }), /another Auditor/);
    assert.doesNotThrow(() => assertNotOwnCopy({ user: auditor, signing: { generated_by: 'per' }, copy }));
    assert.equal(canReviewCopy({ user: auditor, copy, signing: { generated_by: 'aud' } }), false);
    assert.equal(canReviewCopy({ user: auditor, copy, signing: { generated_by: 'per' } }), true);
  });
});
