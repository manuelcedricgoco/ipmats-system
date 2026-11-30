import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const LOCK_MESSAGE = 'This phase is complete (100%); it can no longer be changed.';

describe('migration 046 — phase checklists and the 100% phase lock', () => {
  const sql = () =>
    readFileSync(new URL('../../../database/migrations/046_phase_checklists.sql', import.meta.url), 'utf8')
      .replace(/--.*$/gm, '')
      .replace(/\s+/g, ' ');

  it('creates the checklist items table with whole points and a restricted phase link', () => {
    const code = sql();
    assert.match(code, /create table if not exists public\.phase_checklist_items/);
    assert.match(code, /points smallint not null check \(points >= 1\)/);
    assert.match(code, /phase_id uuid not null references public\.project_phases \(id\) on delete restrict/);
    assert.match(code, /\(checked_at is null\) = \(progress_update_id is null\)/);
  });

  it('links progress photos to the item they prove', () => {
    assert.match(sql(), /alter table public\.progress_photos add column if not exists checklist_item_id uuid references public\.phase_checklist_items \(id\) on delete set null/);
  });

  it('locks a complete phase: checklist, materials, quantity logs and the phase itself', () => {
    const code = sql();
    for (const name of ['phase_checklist_items_lock', 'phase_materials_lock', 'phase_material_entries_lock', 'project_phases_lock']) {
      assert.match(code, new RegExp(`create trigger ${name}`), name);
    }
    // RAISE writes a literal % as %%.
    assert.ok(code.includes(`raise exception '${LOCK_MESSAGE.replace('%', '%%')}'`));
    assert.match(code, /errcode = '55000'/);
  });

  it('lets a profile deletion clear created_by on the materials of a complete phase', () => {
    assert.ok(sql().includes("(to_jsonb(new) - 'created_by') = (to_jsonb(old) - 'created_by')"));
  });

  it('lets the API seed a ticked legacy item on a complete phase', () => {
    assert.ok(sql().includes("tg_op = 'INSERT' and new.checked_at is not null"));
  });

  it('is readable by staff only, through RLS', () => {
    const code = sql();
    assert.match(code, /alter table public\.phase_checklist_items enable row level security/);
    assert.match(code, /for select to authenticated using \(\(select private\.is_staff\(\)\)\)/);
    assert.doesNotMatch(code, /grant [^;]* to [^;]*\banon\b/);
  });
});
