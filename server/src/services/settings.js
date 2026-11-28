import { unwrap } from '../utils/httpError.js';
import { DEFAULT_RULES } from './flagDetection.js';

/** WEEK 3 — flag thresholds from system_settings (falls back to the defaults). */
export async function getFlagRules(db) {
  const { data } = await db.from('system_settings').select('value').eq('key', 'flag_rules').maybeSingle();
  return { ...DEFAULT_RULES, ...(data?.value || {}) };
}

/**
 * Visual PDF reports — the "Checked by" and "Approved by" signatories of every PDF report
 * (system_settings key `report_signatories`, set by the System Administrator). "Prepared by" is
 * always the person who generates the report. No row yet → empty names and titles, so the PDFs
 * still print signature lines that can be filled in by hand.
 */
export const SIGNATORIES_KEY = 'report_signatories';
export const SIGNATORY_ROLES = Object.freeze(['checked_by', 'approved_by']);
export const SIGNATORY_TEXT_MAX = 120;

const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, SIGNATORY_TEXT_MAX) : '');

/** { checked_by: { name, title }, approved_by: { name, title } } from any stored value (missing parts are ''). */
export function normalizeSignatories(value) {
  const src = value && typeof value === 'object' ? value : {};
  return Object.fromEntries(SIGNATORY_ROLES.map((k) => [k, { name: clean(src[k]?.name), title: clean(src[k]?.title) }]));
}

/** The stored signatories with when and by whom they were last changed (read through `db`: staff may read settings). */
export async function getReportSignatories(db) {
  const data = unwrap(await db.from('system_settings').select('value, updated_at, updated_by').eq('key', SIGNATORIES_KEY).maybeSingle());
  return { signatories: normalizeSignatories(data?.value), updated_at: data?.updated_at ?? null, updated_by: data?.updated_by ?? null };
}
