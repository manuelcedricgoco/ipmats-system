import { createHash, timingSafeEqual } from 'node:crypto';
import { adminClient } from '../config/supabase.js';
import { logActivity } from '../services/activityLog.js';
import { logPacc } from '../services/paccActivity.js';
import { HttpError, badRequest, conflict, notFound, unwrap } from '../utils/httpError.js';
import { avatarUrl, removeAvatarFile, setAvatar, uploadAvatar } from '../services/avatars.js';
import { pagination } from '../utils/pagination.js';
import { searchTerm } from '../utils/search.js';
import { suspendAccount, unsuspendAccount } from '../services/accountSuspension.js';
import { identityDocumentExists, identityDocumentUrl, removeIdentityDocument, saveIdentityDocumentPath, storeIdentityDocument } from '../services/identityVerification.js';
import { screenIdentityDocument, signScreening, verifyScreening } from '../services/identityScreening.js';

/** Requested roles that must upload a government ID before approval. */
const ID_REVIEW_ROLES = ['dpwh_personnel', 'auditor', 'pacc'];

export async function me(req, res) {
  const { avatar_path, ...profile } = req.user.profile;
  res.json({ data: { ...profile, avatar_url: await avatarUrl(avatar_path) } });
}

/** Update the signed-in account's presence heartbeat; callers can only update their own profile. */
export async function setPresence(req, res) {
  const lastSeenAt = req.method === 'POST' ? new Date().toISOString() : null;
  unwrap(await adminClient.from('profiles').update({ last_seen_at: lastSeenAt }).eq('id', req.user.id));
  res.status(204).end();
}

export async function uploadMyAvatar(req, res) {
  if (!req.file) throw badRequest('Choose a photo in the "avatar" field.');
  const previous = req.user.profile.avatar_path;
  const path = await uploadAvatar(req.user.id, req.file.buffer);
  await setAvatar(req.user.id, previous, path);
  res.json({ data: { avatar_url: await avatarUrl(path) } });
}

export async function deleteMyAvatar(req, res) {
  const previous = req.user.profile.avatar_path;
  unwrap(await adminClient.from('profiles').update({ avatar_path: null }).eq('id', req.user.id));
  await removeAvatarFile(previous);
  res.json({ data: { avatar_url: null } });
}

/** A PACC member's own edit goes to the PACC trail only: PACC actions never reach the staff activity_logs. */
export function logOwnAccountUpdate(req, loggers = { logActivity, logPacc }) {
  if (req.user.role === 'pacc') {
    return loggers.logPacc(req, { action: 'member.update_self', entityType: 'member', entityId: req.user.id, summary: 'Updated own account details' });
  }
  return loggers.logActivity(req, { action: 'account.update', entityType: 'user', entityId: req.user.id, summary: 'Updated own name / position' });
}

export async function updateMe(req, res) {
  const row = unwrap(await adminClient.from('profiles').update({ full_name: req.body.full_name, position: req.body.position }).eq('id', req.user.id).select('*').single());
  await logOwnAccountUpdate(req);
  res.json({ data: row });
}

export async function listUsers(req, res) {
  const { page, pageSize, from, to } = pagination(req.query, { maxSize: 200 });
  let q = adminClient
    .from('profiles')
    .select('*, agency:agencies(code, name)', { count: 'exact' })
    .order('created_at', { ascending: false });
  if (req.query.role) q = q.eq('role', req.query.role);
  if (req.query.status === 'suspended') q = q.or('suspended_at.not.is.null,is_active.eq.false');
  else if (req.query.status === 'active') q = q.eq('is_active', true);
  if (req.query.approval_status) q = q.eq('approval_status', req.query.approval_status);
  const s = searchTerm(req.query.search);
  if (s) q = q.or(`email.ilike.%${s}%,full_name.ilike.%${s}%`);
  const { data, count, error } = await q.range(from, to);
  unwrap({ data, error });
  // Name of the Administrator who suspended each suspended account.
  const suspenderIds = [...new Set(data.map((u) => u.suspended_by).filter(Boolean))];
  const suspenders = suspenderIds.length
    ? new Map(unwrap(await adminClient.from('profiles').select('id, full_name, email').in('id', suspenderIds)).map((p) => [p.id, p]))
    : new Map();
  const now = Date.now();
  const rows = await Promise.all(data.map(async (u) => {
    const s = suspenders.get(u.suspended_by);
    const { verification_document_path, ...visible } = u;
    const canReviewDocument = u.approval_status === 'pending' && ['dpwh_personnel', 'auditor', 'pacc'].includes(u.requested_role);
    return {
      ...visible,
      is_online: Boolean(u.last_seen_at && now - new Date(u.last_seen_at).getTime() <= 45_000),
      verification_document_url: canReviewDocument ? await identityDocumentUrl(verification_document_path) : null,
      suspender: s ? { full_name: s.full_name, email: s.email } : null,
    };
  }));
  res.json({ data: rows, page, pageSize, total: count ?? 0 });
}

/** A pending DPWH, Auditor or PACC applicant uploads their own private ID image after signing in. */
export async function uploadMyVerificationDocument(req, res) {
  const profile = req.user.profile;
  if (!['dpwh_personnel', 'auditor', 'pacc'].includes(profile.requested_role) || !['pending', 'rejected'].includes(profile.approval_status)) {
    throw badRequest('Identity documents can only be uploaded for a pending access request.');
  }
  if (!req.file) throw badRequest('Choose a clear image of your government ID.');
  const path = await storeIdentityDocument(req.user.id, req.file.buffer);
  try {
    await saveIdentityDocumentPath(req.user.id, path);
  } catch (err) {
    await removeIdentityDocument(path);
    throw err;
  }
  res.json({ data: { uploaded: true, uploaded_at: new Date().toISOString() } });
}

/**
 * Store the ID during registration, before email confirmation creates a session.
 * A random one-use capability is hashed in the Supabase Auth user's private metadata;
 * the capability only permits attaching an ID to that same pending profile.
 */
export async function uploadRegistrationVerificationDocument(req, res) {
  const userId = String(req.body?.user_id || '');
  const token = String(req.body?.upload_token || '');
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(userId)) {
    throw badRequest('The registration could not be verified. Sign in and upload your ID from Awaiting approval.');
  }
  if (!/^[0-9a-f]{64}$/i.test(token)) {
    throw badRequest('The registration upload token is invalid. Sign in and upload your ID from Awaiting approval.');
  }
  if (!req.file) throw badRequest('Choose a clear image of your government ID.');

  const { data: authResult, error: authError } = await adminClient.auth.admin.getUserById(userId);
  const authUser = authResult?.user;
  if (authError || !authUser) throw badRequest('The registration could not be verified. Sign in and upload your ID from Awaiting approval.');

  const profile = unwrap(await adminClient.from('profiles')
    .select('id, requested_role, approval_status, verification_document_path, verification_document_uploaded_at')
    .eq('id', userId)
    .maybeSingle());
  if (!profile || !['dpwh_personnel', 'auditor', 'pacc'].includes(profile.requested_role) || !['pending', 'rejected'].includes(profile.approval_status)) {
    throw badRequest('This account does not have a pending staff access request.');
  }
  // Make a retry safe if storage succeeded but the response was lost on the way back.
  if (profile.verification_document_path) {
    return res.json({ data: { uploaded: true, uploaded_at: profile.verification_document_uploaded_at } });
  }

  const expectedHash = authUser.user_metadata?.verification_upload_key_hash;
  const suppliedHash = createHash('sha256').update(token).digest();
  const expected = typeof expectedHash === 'string' && /^[0-9a-f]{64}$/i.test(expectedHash)
    ? Buffer.from(expectedHash, 'hex')
    : null;
  if (!expected || !timingSafeEqual(expected, suppliedHash)) {
    throw badRequest('The registration upload token is invalid or expired. Sign in and upload your ID from Awaiting approval.');
  }

  const path = await storeIdentityDocument(userId, req.file.buffer);
  try {
    await saveIdentityDocumentPath(userId, path);
  } catch (err) {
    await removeIdentityDocument(path);
    throw err;
  }

  // Best-effort capability cleanup. The server refuses to replace an existing document,
  // so a cleanup failure cannot let this token overwrite the applicant's ID.
  const { error: cleanupError } = await adminClient.auth.admin.updateUserById(userId, {
    user_metadata: { ...authUser.user_metadata, verification_upload_key_hash: null },
  });
  if (cleanupError) console.error('[identity-verification] registration token cleanup failed', cleanupError.message);

  res.status(201).json({ data: { uploaded: true, uploaded_at: new Date().toISOString() } });
}

export async function createUser(req, res) {
  const { email, password, full_name, role, agency_id, position } = req.body;
  const { data, error } = await adminClient.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
  if (error) throw badRequest(error.message);
  // The on_auth_user_created trigger creates the profile without a role; an account made by the
  // System Administrator is approved right away (a role may only be set on an approved account).
  const profile = unwrap(
    await adminClient
      .from('profiles')
      .update({
        full_name,
        role,
        agency_id: agency_id ?? null,
        position: position ?? null,
        approval_status: 'approved',
        reviewed_by: req.user.id,
        reviewed_at: new Date().toISOString(),
        review_note: null,
      })
      .eq('id', data.user.id)
      .select('*')
      .single(),
  );
  await logActivity(req, {
    action: 'user.create',
    entityType: 'user',
    entityId: profile.id,
    summary: `Created account ${email} (${role})`,
  });
  res.status(201).json({ data: profile });
}

export async function updateUser(req, res) {
  const { userId } = req.params;
  const target = unwrap(
    await adminClient.from('profiles').select('id, role, is_active, email, approval_status').eq('id', userId).maybeSingle(),
  );
  if (!target) throw notFound('User not found');
  assertRoleEditAllowed(target, req.body);
  if (userId === req.user.id && (req.body.role && req.body.role !== 'admin')) throw badRequest('You cannot remove your own administrator role.');
  if (userId === req.user.id && req.body.is_active === false) throw badRequest('You cannot deactivate your own account.');

  const patch = { ...req.body };
  if (target.role === 'pacc' && ((patch.role && patch.role !== 'pacc') || patch.is_active === false)) {
    await assertNotLastActivePacc(target, patch.is_active === false ? 'deactivate' : 'change the role of');
  }
  // Granting a staff role resolves any pending access request.
  if (patch.role) Object.assign(patch, { approval_status: 'approved', reviewed_by: req.user.id, reviewed_at: new Date().toISOString() });
  // Reactivating an account also clears a suspension (normally done with POST /users/:id/unsuspend).
  if (patch.is_active === true) Object.assign(patch, { suspended_at: null, suspended_by: null, suspension_reason: null });
  const row = unwrap(await adminClient.from('profiles').update(patch).eq('id', userId).select('*').single());

  if (req.body.is_active !== undefined && req.body.is_active !== target.is_active) {
    // Block sign-in for deactivated accounts as well (sessions are also rejected by the API).
    const { error } = await adminClient.auth.admin.updateUserById(userId, { ban_duration: req.body.is_active ? 'none' : '876000h' });
    if (error) console.error('[users] ban toggle failed', error.message);
  }
  const what = [
    req.body.role && req.body.role !== target.role ? `role ${target.role ?? 'none'} → ${req.body.role}` : null,
    req.body.is_active !== undefined && req.body.is_active !== target.is_active ? (req.body.is_active ? 'reactivated' : 'deactivated') : null,
  ].filter(Boolean);
  await logActivity(req, {
    action: 'user.update',
    entityType: 'user',
    entityId: userId,
    summary: `Updated account ${target.email}${what.length ? ` (${what.join(', ')})` : ''}`,
    details: { fields: Object.keys(req.body) },
  });
  res.json({ data: row });
}

/**
 * Rules for approving an access request, apart from the ID upload. `screening` is the status of a
 * valid Gemini check token ('not_run' without one). Without a name match the Admin must give a reason.
 */
/**
 * A role is granted only to an approved account from the edit endpoint; an applicant is approved through
 * POST /users/:id/approve, which checks the ID, the Gemini name check or an override reason, and PACC → PACC.
 */
export function assertRoleEditAllowed(target, body) {
  if (body.role && target.approval_status !== 'approved') {
    throw badRequest('This account is still an access request. Approve it from Access requests, where its ID is checked.');
  }
}

export function checkApproval(target, body, screening) {
  if (target.role === 'pacc') throw badRequest('PACC accounts are managed from User Management, not staff access requests.');
  if (target.approval_status === 'approved') throw badRequest('This account is already approved.');
  // every approval goes through an access request with an ID (a direct sign-up without a requested role has none)
  if (!ID_REVIEW_ROLES.includes(target.requested_role)) throw badRequest('This account has no access request to approve. Ask the person to register again.');
  if (target.is_active === false || target.suspended_at) throw badRequest('Reactivate this account before approving its access request.');
  if (target.requested_role === 'pacc' && body.role !== 'pacc') {
    throw badRequest('A PACC access request can only be approved as a PACC account.');
  }
  const overrideReason = ID_REVIEW_ROLES.includes(target.requested_role) && screening !== 'name_match'
    ? (body.override_reason || '').trim()
    : '';
  if (ID_REVIEW_ROLES.includes(target.requested_role) && screening !== 'name_match' && overrideReason.length < 5) {
    throw badRequest('The Gemini ID check did not confirm a name match. Review the ID image yourself and give an override reason to approve.');
  }
  return { overrideReason: overrideReason || null };
}

/** Gemini ID check on a pending request (Admin only, on request). Returns a status and summary, never the text read. */
export async function screenIdentity(req, res) {
  const { userId } = req.params;
  const target = unwrap(
    await adminClient.from('profiles').select('id, full_name, approval_status, requested_role, verification_document_path').eq('id', userId).maybeSingle(),
  );
  if (!target) throw notFound('User not found');
  if (target.approval_status === 'approved' || !ID_REVIEW_ROLES.includes(target.requested_role)) {
    throw badRequest('Only open DPWH Personnel, Auditor and PACC requests have an ID to check.');
  }
  if (!target.verification_document_path) throw badRequest('This applicant has not uploaded an ID image yet.');
  const result = await screenIdentityDocument(target.verification_document_path, target.full_name);
  res.json({ data: { ...result, token: signScreening({ userId, path: target.verification_document_path, status: result.status }) } });
}

/** Approve an access request: grant the (possibly adjusted) role. */
export async function approveUser(req, res) {
  const { userId } = req.params;
  const target = unwrap(
    await adminClient.from('profiles').select('id, email, role, approval_status, requested_role, verification_document_path, is_active, suspended_at').eq('id', userId).maybeSingle(),
  );
  if (!target) throw notFound('User not found');
  const needsId = ID_REVIEW_ROLES.includes(target.requested_role);
  const screening = needsId ? verifyScreening(req.body.screening_token, { userId, path: target.verification_document_path }) : null;
  const { overrideReason } = checkApproval(target, req.body, screening);
  if (needsId && !(await identityDocumentExists(target.verification_document_path))) {
    throw badRequest('This applicant must upload an ID image before the access request can be approved.');
  }
  const row = unwrap(
    await adminClient
      .from('profiles')
      .update({
        role: req.body.role,
        // Only DPWH Personnel belong to an implementing office; Auditor, PACC and Administrator accounts have none.
        ...(req.body.role !== 'dpwh_personnel' ? { agency_id: null } : req.body.agency_id !== undefined ? { agency_id: req.body.agency_id } : {}),
        ...(req.body.position !== undefined ? { position: req.body.position } : {}),
        approval_status: 'approved',
        is_active: true,
        reviewed_by: req.user.id,
        reviewed_at: new Date().toISOString(),
        review_note: null,
      })
      .eq('id', userId)
      .select('*')
      .single(),
  );
  await logActivity(req, {
    action: 'user.approve',
    entityType: 'user',
    entityId: userId,
    summary: `Approved staff access for ${target.email} as ${req.body.role}${overrideReason ? ` (ID check override: ${screening})` : ''}`,
    details: needsId ? { identity_screening: screening, ...(overrideReason ? { override_reason: overrideReason } : {}) } : undefined,
  });
  res.json({ data: row });
}

/**
 * Decline an access request: the account and its sign-in are deleted (nothing of the applicant is kept, so the
 * person can register again with the same email). The reason is kept in the Activity Log only.
 */
export async function rejectUser(req, res) {
  const { userId } = req.params;
  if (userId === req.user.id) throw badRequest('You cannot decline your own account.');
  const target = unwrap(
    await adminClient
      .from('profiles')
      .select('id, email, full_name, role, approval_status, requested_role, avatar_path, verification_document_path')
      .eq('id', userId)
      .maybeSingle(),
  );
  if (!target) throw notFound('User not found');
  if (target.role === 'pacc') throw badRequest('PACC accounts are managed from User Management, not staff access requests.');
  if (target.approval_status !== 'pending') throw badRequest('Only pending requests can be declined.');
  // An applicant has no project history; if this one somehow does, keep it intact (activity log entries are
  // only the applicant's own sign-up steps and lose just their author link).
  const records = (await countUserRecords(userId)).filter(([label]) => label !== 'activity log entries');
  if (records.length) {
    const list = records.map(([label, n]) => `${n} ${label}`).join(', ');
    throw conflict(`This account has records in the system (${list}). Suspend it instead so the history stays intact.`);
  }

  await removeAccount(target);
  await logActivity(req, {
    action: 'user.decline',
    entityType: 'user',
    entityId: userId,
    summary: `Declined and deleted the ${target.requested_role || 'staff'} access request of ${target.email}`,
    details: { email: target.email, full_name: target.full_name, requested_role: target.requested_role, reason: req.body.note },
  });
  res.json({ data: { id: userId, deleted: true } });
}

// ---------------------------------------------------------------------------
// Delete, suspend and lift suspension (System Administrator)
// ---------------------------------------------------------------------------

async function loadTarget(userId) {
  const target = unwrap(
    await adminClient.from('profiles').select('id, email, full_name, role, is_active, avatar_path, verification_document_path, suspended_at').eq('id', userId).maybeSingle(),
  );
  if (!target) throw notFound('User not found');
  return target;
}

/** The system must always keep at least one active System Administrator. */
async function assertNotLastActiveAdmin(target, verb) {
  if (target.role !== 'admin' || !target.is_active) return;
  const { count, error } = await adminClient.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'admin').eq('is_active', true);
  unwrap({ data: null, error });
  if ((count ?? 0) <= 1) throw badRequest(`You cannot ${verb} the last active System Administrator. Give another account the Administrator role first.`);
}

/** Keep at least one active PACC account so the PACC portal cannot be orphaned. */
async function assertNotLastActivePacc(target, verb) {
  if (target.role !== 'pacc' || !target.is_active) return;
  const { count, error } = await adminClient.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'pacc').eq('is_active', true);
  unwrap({ data: null, error });
  if ((count ?? 0) <= 1) throw badRequest(`You cannot ${verb} the last active PACC account.`);
}

/** Records that tie an account to the project history (any of them blocks deletion). */
const USER_RECORDS = [
  ['activity log entries', 'activity_logs', ['actor_id']],
  ['projects', 'projects', ['created_by', 'updated_by']],
  ['progress updates', 'progress_updates', ['submitted_by']],
  ['financial records', 'financial_records', ['created_by']],
  ['site images', 'site_images', ['uploaded_by', 'public_reviewed_by']],
  ['project documents', 'project_documents', ['uploaded_by']],
  ['audit findings', 'audit_findings', ['auditor_id', 'assigned_to', 'published_by', 'action_updated_by']],
  ['flag reviews', 'flag_reviews', ['auditor_id']],
  ['flag history entries', 'flag_history', ['created_by']],
  ['contractors', 'contractors', ['created_by']],
];

/** Staff records an account authored (shared with the PACC member delete: a former staff account may now be PACC). */
export async function countUserRecords(userId) {
  const results = await Promise.all(
    USER_RECORDS.map(async ([label, table, columns]) => {
      // userId is validated as a UUID by the route, so it is safe inside the filter string.
      const { count, error } = await adminClient
        .from(table)
        .select('*', { count: 'exact', head: true })
        .or(columns.map((c) => `${c}.eq.${userId}`).join(','));
      unwrap({ data: null, error });
      return [label, count ?? 0];
    }),
  );
  return results.filter(([, n]) => n > 0);
}

/** PACC case authorship blocks deletion; this intentionally never queries pacc_activity. */
async function countPaccCaseRecords(userId) {
  const records = [
    ['PACC case notes', 'pacc_case_notes', 'author_id'],
    ['PACC cases', 'pacc_cases', 'opened_by'],
    ['PACC case documents', 'pacc_case_documents', 'uploaded_by'],
  ];
  const counts = await Promise.all(records.map(async ([label, table, column]) => {
    const { count, error } = await adminClient.from(table).select('*', { count: 'exact', head: true }).eq(column, userId);
    unwrap({ data: null, error });
    return [label, count ?? 0];
  }));
  return counts.filter(([, count]) => count > 0);
}

/** Delete the Auth user (the profile goes with it), then its photo and ID image. */
async function removeAccount(target) {
  // Deleting the Auth user removes the profile too (profiles.id → auth.users ON DELETE CASCADE).
  const { error } = await adminClient.auth.admin.deleteUser(target.id);
  if (error) throw Object.assign(new HttpError(500, 'The account could not be deleted.'), { cause: error });
  // Remove the files only once the account is gone, so a failed delete never leaves a broken link.
  try {
    await removeAvatarFile(target.avatar_path);
  } catch (e) {
    console.error('[users] avatar cleanup failed', e.message);
  }
  try {
    await removeIdentityDocument(target.verification_document_path);
  } catch (e) {
    console.error('[users] identity document cleanup failed', e.message);
  }
}

export async function deleteUser(req, res) {
  const { userId } = req.params;
  if (userId === req.user.id) throw badRequest('You cannot delete your own account.');
  const target = await loadTarget(userId);
  await assertNotLastActiveAdmin(target, 'delete');
  await assertNotLastActivePacc(target, 'delete');

  const records = [
    ...await countUserRecords(userId),
    ...(target.role === 'pacc' ? await countPaccCaseRecords(userId) : []),
  ];
  if (records.length) {
    const list = records.map(([label, n]) => `${n} ${label}`).join(', ');
    throw conflict(`This account has records in the system (${list}). Suspend it instead so the history stays intact.`);
  }

  await removeAccount(target);

  await logActivity(req, {
    action: 'user.delete',
    entityType: 'user',
    entityId: userId,
    summary: `Deleted account ${target.email}${target.full_name ? ` (${target.full_name})` : ''}`,
    details: { email: target.email, full_name: target.full_name, role: target.role },
  });
  res.status(204).end();
}

export async function suspendUser(req, res) {
  const { userId } = req.params;
  if (userId === req.user.id) throw badRequest('You cannot suspend your own account.');
  const target = await loadTarget(userId);
  if (target.suspended_at) throw badRequest('This account is already suspended.');
  await assertNotLastActiveAdmin(target, 'suspend');
  await assertNotLastActivePacc(target, 'suspend');
  const { reason } = req.body;

  const row = await suspendAccount(userId, req.user.id, reason);

  await logActivity(req, {
    action: 'user.suspend',
    entityType: 'user',
    entityId: userId,
    summary: `Suspended account ${target.email}`,
    details: { email: target.email, reason },
  });
  res.json({ data: row });
}

export async function unsuspendUser(req, res) {
  const { userId } = req.params;
  const target = await loadTarget(userId);
  if (target.is_active && !target.suspended_at) throw badRequest('This account is not suspended.');

  const row = await unsuspendAccount(userId);

  await logActivity(req, {
    action: 'user.unsuspend',
    entityType: 'user',
    entityId: userId,
    summary: `Lifted the suspension of ${target.email}`,
    details: { email: target.email },
  });
  res.json({ data: row });
}
