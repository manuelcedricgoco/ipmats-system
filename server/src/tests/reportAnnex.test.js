// Project audit report annex (2026-12-02): receipts, checklist proof photos and evidence listed for the Auditor.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { annexFiles, buildAnnex } from '../services/reportAnnex.js';

const records = [{ id: 'rec-1', record_type: 'disbursement', record_date: '2026-03-10', reference_no: 'DV-001', amount: 500000 }];
const receipts = [
  { id: 'abcdef12-0000-4000-8000-000000000001', financial_record_id: 'rec-1', storage_path: 'p/r1.jpg', mime_type: 'image/jpeg', amount: 250000, receipt_date: '2026-03-11', description: 'Cement', status: 'accepted', uploaded_by_name: 'Pia', reviewed_by_name: 'Ana', reviewed_at: '2026-03-12T01:00:00Z' },
  { id: 'bbbbbbbb-0000-4000-8000-000000000002', financial_record_id: 'rec-1', storage_path: 'p/r2.pdf', mime_type: 'application/pdf', amount: 1000, receipt_date: '2026-03-13', status: 'returned', review_note: 'Amount unreadable', uploaded_by_name: 'Pia' },
];
const phases = [{ id: 'ph-1', sequence_no: 1, name: 'Site Preparation' }, { id: 'ph-2', sequence_no: 2, name: 'Earthworks' }];
const items = [
  { id: 'it-2', phase_id: 'ph-2', sequence_no: 1, description: 'Embankment filling done', points: 20, checked_at: '2026-04-01', checked_by_name: 'Pia', progress_update_id: 'u2' },
  { id: 'it-1', phase_id: 'ph-1', sequence_no: 1, description: 'Clearing and grubbing done', points: 10, checked_at: '2026-03-20', checked_by_name: 'Pia', progress_update_id: 'u1' },
  { id: 'it-3', phase_id: 'ph-2', sequence_no: 2, description: 'Not ticked yet item', points: 5, checked_at: null, progress_update_id: null },
];
const photos = [
  { id: 'f1', checklist_item_id: 'it-1', progress_update_id: 'u1', storage_path: 'p/a.jpg' },
  { id: 'f0', checklist_item_id: 'it-1', progress_update_id: 'old', storage_path: 'p/stale.jpg' },
  { id: 'f2', checklist_item_id: 'it-2', progress_update_id: 'u2', storage_path: 'p/b.jpg' },
];
const reviews = [{ id: 'rv1', decision: 'override', final_flag: 'yellow', created_at: '2026-05-01T00:00:00Z', auditor_name: 'Ana', evidence_path: 'p/ev1.png' }, { id: 'rv2', decision: 'confirm', created_at: '2026-05-02T00:00:00Z', evidence_path: null }];
const findings = [{ id: 'fd1', title: 'Missing rebar', created_at: '2026-05-03T00:00:00Z', evidence_path: 'p/ev2.pdf' }];

describe('buildAnnex', () => {
  const annex = buildAnnex({ receipts, records, phases, items, photos, reviews, findings });

  it('lists every receipt with its ref, the record it liquidates and its status', () => {
    assert.equal(annex.receipts.length, 2);
    const [a, b] = annex.receipts;
    assert.equal(a.ref, 'ABCDEF12');
    assert.equal(a.recordText, 'Disbursement · Mar 10, 2026 · DV-001');
    assert.equal(a.statusText, 'Accepted');
    assert.deepEqual(a.file, { bucket: 'finance-receipts', path: 'p/r1.jpg', mime: 'image/jpeg' });
    assert.equal(b.statusText, 'Returned: Amount unreadable');
  });

  it('lists ticked checklist items in phase order with their current photos only', () => {
    assert.deepEqual(annex.items.map((i) => i.description), ['Clearing and grubbing done', 'Embankment filling done']);
    assert.equal(annex.items[0].phase, '1. Site Preparation');
    assert.deepEqual(annex.items[0].files.map((f) => f.path), ['p/a.jpg']);
    assert.equal(annex.items[0].files[0].bucket, 'progress-photos');
  });

  it('lists flag-review and finding evidence that has a file', () => {
    assert.deepEqual(annex.evidence.map((e) => e.title), ['Flag review: override → Yellow', 'Finding: Missing rebar']);
    assert.equal(annex.evidence[1].file.mime, 'application/pdf');
  });

  it('annexFiles gives every file in drawing order', () => {
    assert.deepEqual(annexFiles(annex).map((f) => f.path), ['p/r1.jpg', 'p/r2.pdf', 'p/a.jpg', 'p/b.jpg', 'p/ev1.png', 'p/ev2.pdf']);
  });

  it('empty project → empty lists', () => {
    assert.deepEqual(buildAnnex({}), { receipts: [], items: [], evidence: [] });
  });
});

describe('buildAnnex: an item removed from scope (054)', () => {
  it('is listed with its reason and no photos expected', () => {
    const annex = buildAnnex({
      phases: [{ id: 'ph-1', sequence_no: 1, name: 'Site Preparation' }],
      items: [{ id: 'it-9', phase_id: 'ph-1', sequence_no: 3, description: 'Install the guard rails', points: 4, checked_at: '2026-12-02', checked_by_name: 'Al Admin', progress_update_id: 'u9', removed_from_scope: true, removed_reason: 'Deleted by deductive VO no. 2' }],
    });
    assert.equal(annex.items[0].removedReason, 'Deleted by deductive VO no. 2');
    assert.deepEqual(annex.items[0].files, []);
  });
});
