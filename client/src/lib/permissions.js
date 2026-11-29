/**
 * What a staff role may do in /app. Hiding screens here is a convenience only: RLS and the API role checks are
 * what enforce it. Contractors are companies, not accounts: contractor work (progress, photos, receipts) is
 * DPWH Personnel work.
 */
import { STAFF_ROLES } from './constants.js';

/** Roles the System Administrator can assign from User Management. PACC remains outside the staff workspace. */
export const ASSIGNABLE_ROLES = [...STAFF_ROLES, 'pacc'];

/**
 * What a role may do on a project page.
 * - canEdit: project edit, phase plan, finance records, documents upload, a photo's final mark (DPWH Personnel).
 * - canDelete: photo, finance record, document and receipt deletes (System Administrator; projects are never deleted).
 * - canReport: progress reports and 360° photo uploads (DPWH Personnel).
 * - canConfirmCompletion: the actual completion date and the final as-built photo (DPWH Personnel).
 * - showPacc: the PACC case status chip (staff).
 */
export function projectPermissions(role) {
  const staff = STAFF_ROLES.includes(role);
  const personnel = role === 'dpwh_personnel';
  return {
    canEdit: personnel,
    canDelete: role === 'admin',
    canReport: personnel,
    canConfirmCompletion: personnel,
    showPacc: staff,
    isStaff: staff,
  };
}

/**
 * The uploader's name on progress reports, photos and receipts. Records made by the contractor accounts that
 * existed before 034 keep their "(Contractor)" mark.
 */
export function byLabel(name, role) {
  const who = name || '—';
  return role === 'contractor' ? `${who} (Contractor)` : who;
}

const SIGN_UP_ROLES = ['dpwh_personnel', 'auditor', 'pacc'];
const orNull = (v) => {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  const t = v == null ? '' : String(v).trim();
  return t === '' ? null : t;
};

/** The sign-up metadata public.handle_new_user() reads. The trigger never grants a role: the Admin approves. */
export function signUpMetadata(form) {
  const role = SIGN_UP_ROLES.includes(form.requested_role) ? form.requested_role : null;
  return { full_name: form.full_name, requested_role: role, agency_id: orNull(form.agency_id), position: orNull(form.position) };
}

/** Role, office and position for POST /users, PATCH /users/:id and POST /users/:id/approve. */
export function userAccountPayload(form) {
  return { role: form.role, agency_id: form.agency_id || null, position: form.position || null };
}
