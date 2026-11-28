/** Report signatories (Checked by / Approved by) form helpers. Server limit: 120 characters per field. */
export const SIGNATORY_MAX = 120;
export const SIGNATORY_ROLES = [
  ['checked_by', 'Checked by'],
  ['approved_by', 'Approved by'],
];

/** API answer → editable form state (always strings). */
export function signatoriesToForm(data) {
  const s = data?.signatories || {};
  const one = (p) => ({ name: String(p?.name ?? ''), title: String(p?.title ?? '') });
  return { checked_by: one(s.checked_by), approved_by: one(s.approved_by) };
}

const tidy = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

/** Form state → PUT body (trimmed, whitespace collapsed; empty strings stay empty). */
export function buildSignatoriesPayload(form) {
  const one = (p) => ({ name: tidy(p?.name), title: tidy(p?.title) });
  return { checked_by: one(form?.checked_by), approved_by: one(form?.approved_by) };
}

/** Quick client-side check; the server stays the authority. Returns { 'checked_by.name': message }. */
export function validateSignatories(form) {
  const body = buildSignatoriesPayload(form);
  const errors = {};
  for (const [role] of SIGNATORY_ROLES) {
    for (const k of ['name', 'title']) {
      if (body[role][k].length > SIGNATORY_MAX) errors[`${role}.${k}`] = `At most ${SIGNATORY_MAX} characters`;
    }
  }
  return errors;
}
