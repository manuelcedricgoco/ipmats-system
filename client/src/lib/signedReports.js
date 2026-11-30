/** Wet-signed reports (migration 050): status chips and the scan file check, shared by the Reports page and the Flags tab. */

export const SIGNED_COPY_MAX_BYTES = 15 * 1024 * 1024;
export const SIGNED_COPY_TYPES = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'];
export const SIGNED_COPY_ACCEPT = '.pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/jpeg,image/png,image/webp';

const SIGNING_STATUS_META = {
  awaiting_upload: { label: 'Awaiting upload', cls: 'bg-slate-100 text-slate-700 ring-1 ring-inset ring-slate-200' },
  submitted: { label: 'Submitted', cls: 'bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200' },
  accepted: { label: 'Accepted', cls: 'bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200' },
  returned: { label: 'Returned', cls: 'bg-red-50 text-red-800 ring-1 ring-inset ring-red-200' },
};
export const SIGNING_STATUS_OPTIONS = Object.entries(SIGNING_STATUS_META).map(([value, m]) => ({ value, label: m.label }));
export const signingStatusMeta = (status) => SIGNING_STATUS_META[status] || { label: status || '—', cls: 'bg-slate-100 text-slate-700' };

/** The problem with a chosen scan (the API checks the bytes again), or null. */
export function checkSignedFile(file) {
  if (!file) return 'Choose the scanned, signed copy.';
  if (!SIGNED_COPY_TYPES.includes(file.type)) return 'Attach a PDF, JPEG, PNG or WebP file.';
  if (file.size > SIGNED_COPY_MAX_BYTES) return 'The signed copy can be at most 15 MB.';
  return null;
}
