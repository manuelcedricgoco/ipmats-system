/**
 * Annex of the project audit report (2026-12-02): the proof behind its figures, so the Auditor can verify a signed
 * report in one place: every receipt (all statuses), the proof photos of every ticked checklist item, and the
 * evidence files of flag reviews and findings. Pure mapping (no database); the files are fetched as thumbnails by
 * services/reportThumbnails.js and drawn by services/report.js.
 */
import { fmt } from './pdfLayout.js';

const RECORD_LABEL = { obligation: 'Obligation', disbursement: 'Disbursement', variation_order: 'Variation order', expense: 'Expense' };
const STATUS_LABEL = { accepted: 'Accepted', submitted: 'Submitted (waiting for the Auditor)', returned: 'Returned' };
const DECISION_LABEL = { confirm: 'confirm', override: 'override' };

const shortRef = (id) => String(id || '').slice(0, 8).toUpperCase();
const flagLabel = (f) => (f ? f[0].toUpperCase() + f.slice(1) : '');

/**
 * @returns {{ receipts: object[], items: object[], evidence: object[] }} each entry carries `file` / `files`:
 *          { bucket, path, mime } for the thumbnail loader.
 */
export function buildAnnex({ receipts = [], records = [], phases = [], items = [], photos = [], reviews = [], findings = [] } = {}) {
  const recordById = new Map(records.map((r) => [r.id, r]));
  const receiptRows = receipts.map((r) => {
    const rec = recordById.get(r.financial_record_id);
    return {
      id: r.id,
      ref: shortRef(r.id),
      date: r.receipt_date,
      amount: Number(r.amount),
      description: r.description || '',
      recordText: rec ? [RECORD_LABEL[rec.record_type] || rec.record_type, fmt.date(rec.record_date), rec.reference_no].filter(Boolean).join(' · ') : '—',
      status: r.status,
      statusText: r.status === 'returned' && r.review_note ? `Returned: ${r.review_note}` : STATUS_LABEL[r.status] || r.status,
      uploadedBy: r.uploaded_by_name || '—',
      reviewedBy: r.reviewed_by_name || null,
      reviewedAt: r.reviewed_at || null,
      file: r.storage_path ? { bucket: 'finance-receipts', path: r.storage_path, mime: r.mime_type || null } : null,
    };
  });

  const phaseById = new Map(phases.map((p) => [p.id, p]));
  const itemRows = items
    .filter((i) => i.checked_at && phaseById.has(i.phase_id))
    .sort((a, b) => phaseById.get(a.phase_id).sequence_no - phaseById.get(b.phase_id).sequence_no || a.sequence_no - b.sequence_no)
    .map((i) => {
      const ph = phaseById.get(i.phase_id);
      // only the photos of the item's current tick (an undone tick keeps its photos in the report history only)
      const files = photos
        .filter((p) => p.checklist_item_id === i.id && p.progress_update_id === i.progress_update_id)
        .map((p) => ({ bucket: 'progress-photos', path: p.storage_path, mime: null }));
      return {
        id: i.id,
        ref: shortRef(i.id),
        phase: `${ph.sequence_no}. ${ph.name}`,
        description: i.description,
        points: Number(i.points),
        date: i.checked_at,
        by: i.checked_by_name || '—',
        removedReason: i.removed_from_scope ? i.removed_reason || '—' : null, // 054: closed by the Admin, no work done
        files,
      };
    });

  const evidence = [
    ...reviews
      .filter((v) => v.evidence_path)
      .map((v) => ({
        id: v.id,
        ref: shortRef(v.id),
        title: `Flag review: ${DECISION_LABEL[v.decision] || v.decision}${v.final_flag ? ` → ${flagLabel(v.final_flag)}` : ''}`,
        date: v.created_at,
        by: v.auditor_name || '—',
        file: { bucket: 'audit-evidence', path: v.evidence_path, mime: null },
      })),
    ...findings
      .filter((f) => f.evidence_path)
      .map((f) => ({
        id: f.id,
        ref: shortRef(f.id),
        title: `Finding: ${f.title}`,
        date: f.created_at,
        by: f.recorded_by_name || '—',
        file: { bucket: 'audit-evidence', path: f.evidence_path, mime: f.evidence_path.toLowerCase().endsWith('.pdf') ? 'application/pdf' : null },
      })),
  ];
  // a review's evidence may be a PDF too
  for (const e of evidence) if (!e.file.mime && e.file.path.toLowerCase().endsWith('.pdf')) e.file.mime = 'application/pdf';

  return { receipts: receiptRows, items: itemRows, evidence };
}

/** Every file of the annex, in the order it is drawn (receipts, checklist photos, evidence). */
export function annexFiles(annex) {
  return [...annex.receipts.map((r) => r.file), ...annex.items.flatMap((i) => i.files), ...annex.evidence.map((e) => e.file)].filter(Boolean);
}
