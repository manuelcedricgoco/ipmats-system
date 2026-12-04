/**
 * WEEK 1 — request validation (zod). Invalid input never reaches the database:
 * the API answers 400 with the field and the reason.
 */
import { atMostDecimals } from '../utils/decimals.js';
import { z } from 'zod';
import { REPORT_CATEGORIES, normalizeTrackingCode } from '../services/citizenReports.js';

const empty = (v) => (v === '' || v === 'null' || v === undefined ? undefined : v);
const opt = (schema) => z.preprocess(empty, schema.optional());
const nullable = (schema) => z.preprocess((v) => (v === '' || v === 'null' ? null : v), schema.nullable().optional());

/** A real calendar date as YYYY-MM-DD: 2026-02-31 or 2026-13-01 is refused (400), never passed on to the database. */
export const isRealDate = (v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
// The real-date check runs only on a value of the right shape, so a malformed one gets a single message.
export const isoDate = z
  .string()
  .regex(DATE_PATTERN, 'Use YYYY-MM-DD')
  .refine((v) => !DATE_PATTERN.test(v) || isRealDate(v), 'Enter a real date (YYYY-MM-DD).');
const money = z.coerce.number().finite().min(0).max(1e13);
const text = (max) => z.string().trim().max(max);
const createStatusField = z.preprocess(
  (v) => (v === undefined || v === '' ? undefined : ['not_started', 'ongoing'].includes(v) ? v : 'auto'),
  z.enum(['auto', 'not_started', 'ongoing']).optional(),
);

export const uuidParam = z.string().uuid();
/** Staff roles that can be granted to applicants. */
export const ROLES = ['admin', 'dpwh_personnel', 'auditor'];
/** Roles available when the System Administrator creates or edits a managed account. */
export const ADMIN_ACCOUNT_ROLES = [...ROLES, 'pacc'];
export const PROJECT_TYPES = ['road', 'bridge', 'flood_control', 'building', 'water_supply', 'other'];
// Updates recalculate status automatically; registration accepts an initial Not started or Ongoing value.
export const MANUAL_STATUSES = [];
const statusField = z.preprocess((v) => (v === undefined || v === '' ? undefined : 'auto'), z.enum(['auto']).optional());

// The Project ID (project_code) is NOT accepted from clients: the database assigns it on insert
// (migration 008, e.g. 26OM0332) and blocks any change afterwards. zod drops unknown keys,
// so a project_code sent by a client is ignored.
const projectFields = {
  name: text(300).min(5),
  description: nullable(text(4000)),
  project_type: z.enum(PROJECT_TYPES),
  agency_id: z.coerce.number().int().positive(),
  contractor_id: nullable(z.string().uuid()),
  contract_ref_no: nullable(text(80)),
  municipality_id: z.coerce.number().int().positive(),
  barangay_id: nullable(z.coerce.number().int().positive()),
  // Quick range check here; the exact province-boundary check runs in the projects controller
  // (it needs both coordinates, also when an edit changes only one of them).
  latitude: z.coerce.number().min(12, 'Must be within Occidental Mindoro').max(14.05, 'Must be within Occidental Mindoro'),
  longitude: z.coerce.number().min(119.85, 'Must be within Occidental Mindoro').max(121.3, 'Must be within Occidental Mindoro'),
  approved_budget: money,
  contract_amount: nullable(money),
  notice_to_proceed: nullable(isoDate),
  duration_days: nullable(z.coerce.number().int().positive().max(3650)),
  target_completion_date: nullable(isoDate),
  actual_completion_date: nullable(isoDate),
  fund_source: nullable(text(200)),
  status: statusField,
};

const contractWithinBudget = (p) => p.contract_amount == null || p.approved_budget == null || p.contract_amount <= p.approved_budget;

export const projectCreate = z
  .object({ ...projectFields, status: createStatusField })
  .refine(contractWithinBudget, { message: 'Contract amount cannot exceed the approved budget (ABC)', path: ['contract_amount'] });

export const projectUpdate = z
  .object(Object.fromEntries(Object.entries(projectFields).map(([k, v]) => [k, v.optional()])))
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update')
  .refine(contractWithinBudget, { message: 'Contract amount cannot exceed the approved budget (ABC)', path: ['contract_amount'] });

const contractorFields = {
  name: text(200).min(3),
  pcab_license_no: nullable(text(60)),
  classification: nullable(text(20)),
  address: nullable(text(300)),
  contact_person: nullable(text(120)),
  contact_number: nullable(text(40)),
  email: nullable(z.string().trim().email().max(200)),
  is_active: z.boolean().optional(),
};
export const contractorCreate = z.object(contractorFields);
export const contractorUpdate = z
  .object(Object.fromEntries(Object.entries(contractorFields).map(([k, v]) => [k, v.optional()])))
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const agencyCreate = z.object({
  code: text(30).min(2).regex(/^[A-Za-z0-9-]+$/),
  name: text(200).min(3),
  office_type: z.enum(['district_engineering_office', 'field_office', 'other']),
  address: nullable(text(300)),
  is_active: z.boolean().optional(),
});
export const agencyUpdate = agencyCreate.partial().refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const userCreate = z.object({
    email: z.string().trim().toLowerCase().email().max(200),
    password: z.string().min(8, 'At least 8 characters').max(72),
    full_name: text(120).min(2),
    role: z.enum(ADMIN_ACCOUNT_ROLES),
    agency_id: nullable(z.coerce.number().int().positive()),
    position: nullable(text(120)),
  });
export const userUpdate = z
  .object({
    full_name: text(120).min(2).optional(),
    role: z.enum(ADMIN_ACCOUNT_ROLES).optional(),
    agency_id: nullable(z.coerce.number().int().positive()),
    position: nullable(text(120)),
    is_active: z.boolean().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const userApprove = z.object({
  role: z.enum(ADMIN_ACCOUNT_ROLES),
  agency_id: nullable(z.coerce.number().int().positive()),
  position: nullable(text(120)),
  /** Signed result of POST /users/:id/identity-screening; the server reads the status from it. */
  screening_token: z.string().max(2000).optional(),
  /** Required when the Gemini ID check did not confirm a name match (checked by the controller). */
  override_reason: nullable(text(500)),
});
/** Declining always needs a reason: it is shown to the applicant. */
export const userReject = z.object({ note: text(500).min(5, 'Give a reason of at least 5 characters') });
/** Suspending an account always needs a reason (kept on the profile and in the activity log). */
export const userSuspend = z.object({ reason: text(500).min(5, 'Give a reason of at least 5 characters') });

/** PACC creates its own members; the role is fixed by the route, never sent by the client. */
export const paccMemberCreate = z.object({
  email: z.string().trim().toLowerCase().email().max(200),
  password: z.string().min(8, 'At least 8 characters').max(72),
  full_name: text(120).min(2),
  position: nullable(text(120)),
});

export const meUpdate = z.object({ full_name: text(120).min(2), position: nullable(text(120)) });

// ---------------------------------------------------------------------------
// WEEK 2 — phases, progress updates and financial records
// (shape only; the rules that need the project's data are in services/validationRules.js)
// ---------------------------------------------------------------------------
export const phasesReplace = z.object({
  phases: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        sequence_no: z.coerce.number().int().min(1).max(50),
        name: text(160).min(2),
        // 035: the phase's share of the project in whole points (the weights total 100).
        weight: z.coerce.number().int('Phase weights are whole points.').min(1, 'A phase weight is at least 1 point.').max(100, 'A phase weight is at most 100 points.'),
        planned_start: nullable(isoDate),
        planned_end: nullable(isoDate),
        remarks: nullable(text(1000)),
      }),
    )
    .min(1, 'Add at least one phase')
    .max(20, 'At most 20 phases'),
});

/**
 * Progress report. Sent as multipart/form-data: this object as a JSON string in the field
 * "payload" (middleware/upload.js parseJsonPayload), with 1–3 photos for each phase whose points
 * change in the field "photos_<phase_id>". 035: a phase's progress is its points done (whole
 * numbers, 0 to its weight); a changed phase also says what was finished (`note`). The rules that
 * need the project's data are in services/validationRules.js.
 */
// 048 — phase checklists: progress is reported by ticking checklist items (1–3 photos each).
export const checklistSave = z.object({
  items: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        description: text(300).min(10, 'Describe each item in 10 to 300 characters.'),
        points: z.coerce.number().int('Points are whole numbers.').min(1, 'Each item is worth at least 1 point.').max(100),
      }),
    )
    .min(1, 'A checklist has at least 1 item.')
    .max(20, 'A checklist has at most 20 items.'),
});
export const checklistCheck = z.object({
  report_date: isoDate,
  note: opt(text(500)),
});
export const checklistUncheck = z.object({
  reason: text(500).min(10, 'Explain why the tick is undone (10–500 characters).'),
});
export const checklistRemove = z.object({
  reason: text(500).min(10, 'Explain why the work was removed from the contract (10–500 characters).'),
});

const FINANCE_TYPES = ['variation_order', 'obligation', 'disbursement', 'expense'];
export const financialRecord = z
  .object({
    record_type: z.enum(FINANCE_TYPES),
    // in centavos before any check, so the caps see exactly what numeric(15,2) stores (0.004 → 0.00 → "cannot be zero")
    amount: z.coerce.number().finite().min(-1e13).max(1e13).transform((v) => Math.round(v * 100) / 100),
    record_date: isoDate,
    reference_no: nullable(text(80)),
    description: nullable(text(1000)),
    // Gap fix: financial allocation per construction phase (optional)
    phase_id: nullable(z.string().uuid()),
  })
  .refine((r) => r.amount !== 0, { message: 'Amount cannot be zero', path: ['amount'] })
  .refine((r) => r.record_type === 'variation_order' || r.amount > 0, { message: 'Amount must be positive (only a variation order can be negative)', path: ['amount'] });

/**
 * Edit a financial record (DPWH Personnel). The type never changes — delete and record it again instead —
 * and the same contract ceilings as a new record are checked against the other records.
 */
export const financialRecordUpdate = z
  .object({
    amount: z.coerce.number().finite().min(-1e13).max(1e13).transform((v) => Math.round(v * 100) / 100).optional(),
    record_date: isoDate.optional(),
    reference_no: nullable(text(80)).optional(),
    description: nullable(text(1000)).optional(),
    phase_id: nullable(z.string().uuid()).optional(),
  })
  .transform((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)))
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update')
  .refine((o) => o.amount === undefined || o.amount !== 0, { message: 'Amount cannot be zero', path: ['amount'] });

export const financialRecordOrder = z.object({
  record_ids: z.array(z.string().uuid()).min(1).refine((ids) => new Set(ids).size === ids.length, 'Each financial record can appear only once.'),
});

const materialQuantity = z.coerce
  .number()
  .finite()
  .gt(0, 'Quantity must be more than 0.')
  .max(99999999999.999, 'Quantity is too large.')
  .refine((value) => atMostDecimals(value, 3), 'Use at most 3 decimal places.');

export const phaseMaterialCreate = z.object({
  phase_id: z.string().uuid(),
  name: text(100).min(2),
  specification: opt(text(120)),
  unit: text(24).min(1),
  planned_quantity: materialQuantity,
});

export const phaseMaterialEntry = z
  .object({
    entry_date: isoDate,
    entry_type: z.enum(['usage', 'adjustment']),
    quantity: materialQuantity,
    direction: z.enum(['increase', 'decrease']).optional(),
    note: opt(text(500)),
  })
  .superRefine((entry, ctx) => {
    if (entry.entry_type === 'usage' && entry.direction) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['direction'], message: 'Usage entries always increase the installed/used total.' });
    }
    if (entry.entry_type === 'adjustment' && !entry.direction) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['direction'], message: 'Choose whether the adjustment increases or decreases the total.' });
    }
    if (entry.entry_type === 'adjustment' && (entry.note?.length ?? 0) < 5) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['note'], message: 'Give a reason of at least 5 characters for an adjustment.' });
    }
  });

const receiptItemQuantity = z.coerce
  .number()
  .finite()
  .gt(0, 'Purchase quantity must be more than 0.')
  .max(99999999999.999, 'Purchase quantity is too large.')
  .refine((value) => atMostDecimals(value, 3), 'Use at most 3 decimal places.');
const receiptItemPrice = z.coerce
  .number()
  .finite()
  .gt(0, 'Unit price must be more than 0.')
  .max(99999999999.9999, 'Unit price is too large.')
  .refine((value) => atMostDecimals(value, 4), 'Use at most 4 decimal places.');
const receiptItem = z
  .object({
    phase_material_id: z.string().uuid(),
    purchase_quantity: receiptItemQuantity,
    unit_price: receiptItemPrice,
  })
  .refine((item) => Math.round(item.purchase_quantity * item.unit_price * 100) / 100 <= 9999999999999.99, {
    message: 'The line total is too large.',
    path: ['unit_price'],
  });
const receiptItemsJson = (value) => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

// Finance liquidation (031): a receipt of a disbursement or expense, sent as multipart/form-data
// (the file in "file"). Amount in pesos with at most 2 decimals (numeric(15,2)).
export const receiptUpload = z.object({
  includes_materials: z.enum(['true', 'false']).transform((value) => value === 'true'),
  amount: z.preprocess(
    (v) => (v === '' || v === null ? undefined : v),
    z.coerce
      .number({ required_error: 'Enter the receipt amount.', invalid_type_error: 'Enter the receipt amount.' })
      .finite('Enter the receipt amount.')
      .transform((v) => Math.round((v + Number.EPSILON) * 100) / 100)
      .pipe(z.number().gt(0, 'The receipt amount must be more than 0.').max(9999999999999.99, 'The receipt amount is too large.')),
  ),
  receipt_date: isoDate,
  // Only spaces (or nothing) is stored as null, not ''.
  description: z.preprocess((v) => (typeof v === 'string' && !v.trim() ? null : v), text(500).nullable().optional()),
  items: z.preprocess(receiptItemsJson, z.array(receiptItem).max(100, 'A receipt can have at most 100 material items.').optional()),
}).superRefine((receipt, ctx) => {
  if (receipt.includes_materials && !receipt.items?.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['items'],
      message: 'Add at least one material item for a receipt that includes phase materials.',
    });
  }
  if (!receipt.includes_materials && receipt.items?.length) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['items'],
      message: 'Mark this receipt as including phase materials or remove its material items.',
    });
  }
});

// ---------------------------------------------------------------------------
// WEEK 3 — 360° images, flag reviews and audit findings
// ---------------------------------------------------------------------------
const bool = z.preprocess((v) => (v === 'true' ? true : v === 'false' ? false : v), z.boolean());
export const FLAGS = ['green', 'yellow', 'red'];
const AUDIT_STATUSES = ['not_audited', 'under_review', 'verified', 'for_investigation', 'closed'];

// Multipart form fields arrive as strings, hence the coercion
export const imageUpload = z.object({
  inspection_date: isoDate,
  phase_id: opt(z.string().uuid()),
  latitude: opt(z.coerce.number().min(-90).max(90)),
  longitude: opt(z.coerce.number().min(-180).max(180)),
  // how latitude / longitude were found when the photo has no GPS: the phone's location at upload ("device"),
  // typed in, or the phone's GPS fix read by the in-app camera when the photo was taken ("camera")
  location_method: opt(z.enum(['device', 'typed', 'camera'])),
  location_accuracy_m: opt(z.coerce.number().min(0).max(100000)),
  captured_at: opt(z.string().datetime({ offset: true }).or(isoDate)),
  is_final: z.preprocess(empty, bool.default(false)),
  caption: opt(text(300)),
});

export const imageUpdate = z
  .object({ caption: nullable(text(300)), is_final: z.boolean().optional() })
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

export const flagReview = z
  .object({
    decision: z.enum(['confirm', 'override']),
    final_flag: opt(z.enum(FLAGS)),
    reason: text(2000).min(10, 'Give a reason of at least 10 characters'),
    audit_status: opt(z.enum(AUDIT_STATUSES)),
  })
  .refine((r) => r.decision === 'confirm' || r.final_flag, { message: 'Choose the flag to apply when overriding', path: ['final_flag'] });

const findingFields = {
  title: text(200).min(5),
  description: text(4000).min(10),
  severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
  recommendation: nullable(text(2000)),
  corrective_action: nullable(text(2000)),
  action_status: z.enum(['open', 'in_progress', 'resolved', 'closed']).default('open'),
  due_date: nullable(isoDate),
  phase_id: nullable(z.string().uuid()),
  // Gap fix: the DPWH personnel account responsible for the corrective action
  assigned_to: nullable(z.string().uuid()),
};
// A new finding always starts Open. Closed is only set later, after the corrective action has been checked.
export const findingCreate = z.object({ ...findingFields, action_status: z.enum(['open']).default('open') });
export const findingUpdate = z
  .object(Object.fromEntries(Object.entries(findingFields).map(([k, v]) => [k, v.optional()])))
  .transform((o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)))
  .refine((o) => Object.keys(o).length > 0, 'Nothing to update');

// ---------------------------------------------------------------------------
// Gap fixes (concept document): disclosure, assignments, documents, flag rules
// ---------------------------------------------------------------------------
/** Auditor / Admin: show a 360° photo or an audit finding to the public, or hide it again. */
export const publicToggle = z.object({ is_public: z.boolean() });

/** Assigned DPWH personnel: report progress on the corrective action of a finding. */
export const findingAction = z
  .object({
    corrective_action: nullable(text(2000)),
    action_status: z.enum(['in_progress', 'resolved']).optional(),
  })
  .refine((o) => o.corrective_action !== undefined || o.action_status !== undefined, 'Nothing to update');

export const DOCUMENT_TYPES = ['contract', 'program_of_work', 'progress_report', 'inspection_report', 'variation_order', 'payment_document', 'as_built_plan', 'other'];
/** Supporting project document (multipart fields). */
export const documentUpload = z.object({
  title: text(200).min(3, 'Give the document a title (at least 3 characters)'),
  doc_type: z.enum(DOCUMENT_TYPES),
  description: nullable(text(2000)),
  document_date: nullable(isoDate),
  phase_id: opt(z.string().uuid()),
});

/** Automatic flag thresholds (System Administrator). Same keys as DEFAULT_RULES. */
const pct = (max = 100) => z.coerce.number().finite().min(0).max(max);
export const flagRulesUpdate = z
  .object({
    slippage_green_max: pct(),
    slippage_yellow_max: pct(),
    image_max_age_days: z.coerce.number().int().min(1).max(365),
    gps_tolerance_m: z.coerce.number().int().min(10).max(50000),
    gps_red_m: z.coerce.number().int().min(10).max(100000),
    financial_variance_yellow: pct(),
    financial_variance_red: pct(),
    late_completion_tolerance_days: z.coerce.number().int().min(0).max(365),
    image_date_tolerance_days: z.coerce.number().int().min(0).max(365),
  })
  .refine((r) => r.slippage_green_max < r.slippage_yellow_max, { message: 'The Yellow slippage limit must be higher than the Green limit', path: ['slippage_yellow_max'] })
  .refine((r) => r.gps_tolerance_m < r.gps_red_m, { message: 'The Red GPS distance must be larger than the Yellow distance', path: ['gps_red_m'] })
  .refine((r) => r.financial_variance_yellow < r.financial_variance_red, { message: 'The Red payment gap must be larger than the Yellow gap', path: ['financial_variance_red'] });

// Anonymous citizen reports (public portal).
export const citizenReport = z.object({
  category: z.enum(REPORT_CATEGORIES, { message: 'Choose what kind of problem this is.' }),
  description: z.string().trim().min(20, 'Describe the problem in at least 20 characters.').max(2000),
});
export const trackingCodeParam = z.object({
  code: z.string().transform((v) => normalizeTrackingCode(v)).refine((v) => v !== null, 'Enter the 10-character tracking code.'),
});

// PACC: close a citizen report (or every open report of a project) with an outcome.
export const reportClose = z.object({ outcome: z.enum(['valid', 'invalid', 'duplicate'], { message: 'Choose an outcome: valid, invalid or duplicate.' }) });

// PACC cases. A case names at least one respondent: a contractor and/or officials as free text.
export const CASE_STATUSES = ['under_investigation', 'case_filed', 'resolved', 'dismissed'];
const respondentText = nullable(text(1000)).transform((v) => (v === '' ? null : v));
const charges = text(4000).min(10, 'Describe the charges in at least 10 characters.');
export const caseCreate = z
  .object({
    contractor_id: nullable(z.string().uuid()),
    other_respondents: respondentText,
    charges,
    report_ids: z.array(z.string().uuid()).max(200, 'Attach at most 200 reports at a time.').optional(),
  })
  .refine((o) => Boolean(o.contractor_id || o.other_respondents), { message: 'Name at least one respondent.', path: ['contractor_id'] });
/** A PACC member opens a case from a draft: the charges are written by PACC (same rule as a new case). */
export const draftAccept = z.object({ charges });
/** Dismissing a draft needs a short reason, kept in the PACC activity log. */
export const draftDismiss = z.object({ note: text(1000).min(5, 'Write at least 5 characters.') });
export const caseUpdate = z
  .object({
    status: z.enum(CASE_STATUSES, { message: 'Choose a valid case status.' }).optional(),
    show_public: z.boolean().optional(),
    charges: charges.optional(),
    other_respondents: respondentText,
    contractor_id: nullable(z.string().uuid()),
  })
  .refine((o) => Object.values(o).some((v) => v !== undefined), 'Nothing to update');
export const caseNote = z.object({ body: text(4000).min(1, 'Write the note.') });
/** Case document (multipart field next to "file"). */
export const caseDocumentUpload = z.object({ title: text(200).min(3, 'Give the document a title (at least 3 characters)') });

// Completion verification (030): the Auditor or PACC verifies a Completed project, or records
// "Not yet" with a reason.
export const completionVerification = z
  .object({
    decision: z.enum(['verified', 'not_yet'], { message: 'Choose Verify completion or Not yet.' }),
    note: opt(text(500)),
  })
  .refine((o) => o.decision !== 'not_yet' || (o.note && o.note.length >= 5), { message: 'Give a reason of at least 5 characters.', path: ['note'] });

/** Wet-signed reports (050): "Download for signing" and the signed-copies list. */
const SIGNED_REPORT_TYPES = ['flagged', 'financial', 'project_audit', 'moa'];
const PROJECT_REPORT_TYPES = ['project_audit', 'moa'];
// municipalities, barangays and agencies have number ids; contractors have uuids
const reportFilterNumber = opt(z.coerce.number().int().positive());
const reportFilterId = opt(uuidParam);
export const reportSigningFilters = z
  .object({
    flag: opt(z.enum(['flagged', 'all', 'red', 'yellow', 'green'])),
    municipality_id: reportFilterNumber,
    barangay_id: reportFilterNumber,
    agency_id: reportFilterNumber,
    contractor_id: reportFilterId,
    status: opt(z.enum(['not_started', 'ongoing', 'delayed', 'completed'])),
    type: opt(text(40)),
    search: opt(text(120)),
  })
  .strict();
export const reportSigningCreate = z
  .object({
    report_type: z.enum(SIGNED_REPORT_TYPES, { errorMap: () => ({ message: 'Choose the flagged projects, financial or project audit report, or the MOA.' }) }),
    project_id: opt(uuidParam),
    filters: reportSigningFilters.optional().default({}),
  })
  .superRefine((o, ctx) => {
    const forProject = PROJECT_REPORT_TYPES.includes(o.report_type);
    if (forProject && !o.project_id) ctx.addIssue({ code: 'custom', path: ['project_id'], message: o.report_type === 'moa' ? 'Choose a project for the MOA.' : 'Choose a project for the audit report.' });
    if (!forProject && o.project_id) ctx.addIssue({ code: 'custom', path: ['project_id'], message: 'Only the audit report and the MOA are for one project.' });
    if (forProject && Object.keys(o.filters).length) ctx.addIssue({ code: 'custom', path: ['filters'], message: 'The audit report and the MOA take no filters.' });
    if (o.report_type === 'financial' && o.filters.flag) ctx.addIssue({ code: 'custom', path: ['filters', 'flag'], message: 'The financial report has no flag filter.' });
  });
export const reportSigningList = z.object({
  status: opt(z.enum(['awaiting_upload', 'submitted', 'accepted', 'returned'])),
  report_type: opt(z.enum(SIGNED_REPORT_TYPES)),
  project_id: opt(uuidParam),
});
export const signedCopyReturn = z.object({ note: z.string({ required_error: 'Give a reason (5–500 characters) for returning this signed copy.' }).trim().min(5, 'Give a reason (5–500 characters) for returning this signed copy.').max(500, 'Give a reason (5–500 characters) for returning this signed copy.') });
