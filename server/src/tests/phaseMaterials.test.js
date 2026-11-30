import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';
import { phaseMaterialCreate, phaseMaterialEntry, receiptUpload } from '../routes/schemas.js';
import { unwrap } from '../utils/httpError.js';

const PROJECT_ID = '9f343767-8d98-5863-903c-3bc97288d015';
const validPlan = {
  phase_id: PROJECT_ID,
  name: 'Concrete block',
  specification: '6-inch hollow block',
  unit: 'pcs',
  planned_quantity: '1200',
};

describe('phase material validation', () => {
  it('accepts a phase material plan with a fractional target and strips irrelevant fields', () => {
    const result = phaseMaterialCreate.safeParse({ ...validPlan, planned_quantity: '12.125', project_id: PROJECT_ID });
    assert.equal(result.success, true);
    assert.equal(result.data.planned_quantity, 12.125);
    assert.equal('project_id' in result.data, false);
  });

  it('rejects invalid quantities, units and phase identifiers', () => {
    for (const planned_quantity of ['0', '-1', '12.1234', 'Infinity']) {
      assert.equal(phaseMaterialCreate.safeParse({ ...validPlan, planned_quantity }).success, false, planned_quantity);
    }
    assert.equal(phaseMaterialCreate.safeParse({ ...validPlan, unit: '  ' }).success, false);
    assert.equal(phaseMaterialCreate.safeParse({ ...validPlan, phase_id: 'not-a-uuid' }).success, false);
  });

  it('requires a date and positive quantity for usage entries', () => {
    assert.equal(
      phaseMaterialEntry.safeParse({ entry_date: '2026-11-30', entry_type: 'usage', quantity: '25.5' }).success,
      true,
    );
    assert.equal(
      phaseMaterialEntry.safeParse({ entry_date: '2026-02-31', entry_type: 'usage', quantity: '25' }).success,
      false,
    );
    assert.equal(
      phaseMaterialEntry.safeParse({ entry_date: '2026-11-30', entry_type: 'usage', quantity: '-1' }).success,
      false,
    );
  });

  it('requires an adjustment direction and reason, and rejects direction on usage entries', () => {
    const adjustment = { entry_date: '2026-11-30', entry_type: 'adjustment', quantity: '2' };
    assert.equal(phaseMaterialEntry.safeParse({ ...adjustment, direction: 'decrease', note: 'Correct entry' }).success, true);
    assert.equal(phaseMaterialEntry.safeParse({ ...adjustment, direction: 'decrease', note: 'fix' }).success, false);
    assert.equal(phaseMaterialEntry.safeParse({ ...adjustment, note: 'Correct entry' }).success, false);
    assert.equal(
      phaseMaterialEntry.safeParse({ entry_date: '2026-11-30', entry_type: 'usage', quantity: '2', direction: 'increase' }).success,
      false,
    );
  });
});

describe('receipt itemization validation', () => {
  const receipt = { amount: '100', receipt_date: '2026-11-30', includes_materials: 'false' };
  const item = { phase_material_id: PROJECT_ID, purchase_quantity: '10.125', unit_price: '2.5000' };

  it('requires lines for material receipts and normalizes multipart JSON values', () => {
    const parsed = receiptUpload.safeParse({ ...receipt, includes_materials: 'true', items: JSON.stringify([item]) });
    assert.equal(parsed.success, true);
    assert.equal(parsed.data.items[0].purchase_quantity, 10.125);
    assert.equal(parsed.data.items[0].unit_price, 2.5);
    assert.equal(receiptUpload.safeParse(receipt).success, true);
    assert.equal(receiptUpload.safeParse({ amount: receipt.amount, receipt_date: receipt.receipt_date }).success, false);
    assert.equal(receiptUpload.safeParse({ ...receipt, includes_materials: 'true' }).success, false);
    assert.equal(receiptUpload.safeParse({ ...receipt, items: JSON.stringify([item]) }).success, false);
  });

  it('rejects malformed, excessive precision, non-positive and oversized item lines', () => {
    for (const items of [
      '{invalid',
      JSON.stringify([{ ...item, purchase_quantity: '1.0001' }]),
      JSON.stringify([{ ...item, unit_price: '0' }]),
      JSON.stringify([{ ...item, purchase_quantity: '99999999999', unit_price: '9999999999999' }]),
    ]) {
      assert.equal(receiptUpload.safeParse({ ...receipt, includes_materials: 'true', items }).success, false, items);
    }
  });
});

describe('migration 042', () => {
  const sql = readFileSync(new URL('../../../database/migrations/042_phase_material_quantities.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, '');

  it('keeps phase quantities attached to phases and staff-readable only', () => {
    assert.match(code, /phase_id\s+uuid not null references public\.project_phases \(id\) on delete restrict/i);
    assert.match(code, /for select to authenticated using \(\(select private\.is_staff\(\)\)\)/);
    assert.match(code, /revoke all on public\.phase_materials, public\.phase_material_entries from public, anon, authenticated/i);
  });

  it('makes quantity history append-only and constrains adjustments to reasoned non-zero deltas', () => {
    assert.match(code, /before update or delete on public\.phase_material_entries/);
    assert.match(code, /entry_type = 'usage' and quantity_delta > 0/);
    assert.match(code, /entry_type = 'adjustment' and length\(trim\(coalesce\(note, ''\)\)\) between 5 and 500/);
    assert.match(code, /v_installed \+ p_quantity_delta < 0/);
  });

  it('allows the quantity-entry RPC only to the server service role', () => {
    assert.match(code, /security definer\s+set search_path = ''/i);
    assert.match(code, /revoke all on function public\.record_phase_material_entry\([^;]+ from public, anon, authenticated/i);
    assert.match(code, /grant execute on function public\.record_phase_material_entry\([^;]+ to service_role/i);
    assert.match(code, /p_created_by uuid\s*\)\s*returns uuid/i);
  });

  it('maps database state conflicts, such as a negative adjusted total, to HTTP 409', () => {
    assert.throws(
      () => unwrap({ data: null, error: { code: '55000', message: 'This adjustment cannot make the installed/used total negative.' } }),
      (error) => error.status === 409 && /cannot make the installed\/used total negative/.test(error.message),
    );
  });
});

describe('migration 043', () => {
  const sql = readFileSync(new URL('../../../database/migrations/043_receipt_material_itemization.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, '');
  const phaseSql = readFileSync(new URL('../../../database/migrations/042_phase_material_quantities.sql', import.meta.url), 'utf8');

  it('adds staff-only receipt material items linked to plans and guarded against cross-project links', () => {
    assert.match(code, /create table public\.finance_receipt_items/);
    assert.match(code, /finance_receipt_items[\s\S]+?before insert or update or delete/i);
    assert.match(code, /v_receipt_project <> v_material_project/i);
    assert.match(code, /Receipt material items cannot be changed after upload/i);
    assert.match(code, /line_total\s+numeric\(25, 2\) generated always as/i);
    assert.match(code, /receipt material items: staff read/);
    assert.match(code, /revoke all on public\.finance_receipt_items, public\.phase_material_photos from public, anon, authenticated/i);
  });

  it('adds private site photo storage and an atomic 8-argument RPC overload while preserving the 042 RPC', () => {
    assert.match(code, /create table public\.phase_material_photos/);
    assert.match(code, /create function public\.record_phase_material_entry\([\s\S]+?p_photos jsonb\s*\)/);
    assert.doesNotMatch(code, /p_photos jsonb\s+default/i);
    assert.match(phaseSql, /record_phase_material_entry\([\s\S]+?p_created_by uuid\s*\)/);
    assert.match(code, /jsonb_to_recordset\(p_photos\)/);
    assert.match(code, /jsonb_array_length\(p_photos\) > 3/);
    assert.match(code, /grant execute on function public\.record_phase_material_entry\([^;]+, jsonb\) to service_role/i);
    assert.match(code, /values \('phase-material-photos', 'phase-material-photos', false, 10485760/);
  });
});
