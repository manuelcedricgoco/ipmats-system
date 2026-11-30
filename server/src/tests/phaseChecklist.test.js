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

describe('checklist rules (services/checklist.js)', async () => {
  const c = await import('../services/checklist.js');
  const NOW = new Date('2026-11-30T04:00:00Z');
  const project = { id: 'p1', notice_to_proceed: '2026-01-10', completion_verified_at: null };
  const phase = (over = {}) => ({ id: 'ph1', name: 'Earthworks', weight: 20, points: 0, ...over });
  const item = (over = {}) => ({ id: 'i1', description: 'Executed roadway excavation', points: 5, checked_at: null, ...over });
  const fields = (problems) => problems.map((p) => p.field);

  it('splits points by largest remainder, earlier items first', () => {
    assert.deepEqual(c.splitPoints(10, 4), [3, 3, 2, 2]);
    assert.deepEqual(c.splitPoints(20, 4), [5, 5, 5, 5]);
    assert.deepEqual(c.splitPoints(2, 4), [1, 1]);
    assert.deepEqual(c.splitPoints(0, 4), []);
  });

  it('has the road checklist from the examples; every template phase has 3–4 items of 10–300 characters', () => {
    const site = c.CHECKLIST_TEMPLATES.road['Site Preparation'];
    assert.equal(site.length, 4);
    assert.match(site[0], /initial site inspection, boundary verification, and topographic survey\/staking/);
    for (const [type, phases] of Object.entries(c.CHECKLIST_TEMPLATES)) {
      for (const [name, items] of Object.entries(phases)) {
        assert.ok(items.length >= 3 && items.length <= 4, `${type}/${name}`);
        for (const d of items) assert.ok(d.length >= 10 && d.length <= 300, d);
      }
    }
  });

  it('default items: the template for the phase name, or one item for the whole weight', () => {
    assert.deepEqual(c.defaultItems('road', { name: 'Site Preparation', weight: 10 }).map((i) => i.points), [3, 3, 2, 2]);
    assert.deepEqual(c.defaultItems('road', { name: 'Bike lane', weight: 7 }), [{ description: 'Work on Bike lane', points: 7 }]);
  });

  it('seeds a ticked legacy item for points reported before the checklist', () => {
    const items = c.seedItems('road', phase({ points: 8 }), '2026-11-12');
    assert.deepEqual(items[0], { description: 'Progress reported before the checklist (8 pts)', points: 8, is_legacy: true, checked_at: '2026-11-12' });
    assert.equal(items.slice(1).reduce((s, i) => s + i.points, 0), 12);
    assert.ok(items.slice(1).every((i) => !i.is_legacy && i.checked_at === null));
  });

  it('a complete phase seeds only the legacy item; few points left gives fewer default items', () => {
    assert.equal(c.seedItems('road', phase({ points: 20 }), '2026-11-12').length, 1);
    const tight = c.seedItems('road', phase({ points: 18 }), '2026-11-12');
    assert.deepEqual(tight.slice(1).map((i) => i.points), [1, 1]);
  });

  it('an untouched phase seeds only the defaults', () => {
    assert.deepEqual(c.seedItems('road', phase(), null).map((i) => i.points), [5, 5, 5, 5]);
  });

  it('a phase is complete when its points reach its weight', () => {
    assert.equal(c.isPhaseComplete(phase({ points: 20 })), true);
    assert.equal(c.isPhaseComplete(phase({ points: 19 })), false);
  });

  it('a checklist must total the weight, in whole points of at least 1, with 10–300 character items', () => {
    const ok = [{ description: 'First activity done', points: 10 }, { description: 'Second activity done', points: 10 }];
    assert.deepEqual(c.checkChecklistSave({ phase: phase(), existing: [], items: ok }), []);
    assert.ok(fields(c.checkChecklistSave({ phase: phase(), existing: [], items: [{ description: 'First activity done', points: 9 }] })).includes('items'));
    assert.ok(c.checkChecklistSave({ phase: phase(), existing: [], items: [{ description: 'short', points: 20 }] }).length);
    assert.ok(c.checkChecklistSave({ phase: phase(), existing: [], items: [{ description: 'First activity done', points: 0 }, { description: 'Second activity done', points: 20 }] }).length);
    assert.ok(c.checkChecklistSave({ phase: phase(), existing: [], items: [{ description: 'First activity done', points: 19.5 }, { description: 'Second activity', points: 0.5 }] }).length);
  });

  it('a ticked item cannot be changed or removed, unknown ids are refused, and a complete phase cannot be edited', () => {
    const ticked = item({ points: 10, checked_at: '2026-11-01' });
    const existing = [ticked, item({ id: 'i2', description: 'Embankment filling done', points: 10 })];
    const changed = [{ id: 'i1', description: 'Something else entirely', points: 10 }, { id: 'i2', description: 'Embankment filling done', points: 10 }];
    assert.ok(c.checkChecklistSave({ phase: phase({ points: 10 }), existing, items: changed }).length);
    const removed = [{ id: 'i2', description: 'Embankment filling done', points: 20 }];
    assert.ok(c.checkChecklistSave({ phase: phase({ points: 10 }), existing, items: removed }).length);
    const unknown = [{ id: 'zz', description: 'Embankment filling done', points: 20 }];
    assert.ok(c.checkChecklistSave({ phase: phase(), existing: [], items: unknown }).length);
    const p = c.checkChecklistSave({ phase: phase({ points: 20 }), existing, items: existing });
    assert.equal(p[0].message, c.PHASE_LOCK_MESSAGE);
  });

  it('ticking needs 1–3 photos, an unticked item of an incomplete phase, and a valid date in order', () => {
    const base = { project, phase: phase(), item: item(), lastReportDate: '2026-11-20', reportDate: '2026-11-25', photoCount: 1, note: '', now: NOW };
    assert.deepEqual(c.checkTick(base), []);
    assert.deepEqual(fields(c.checkTick({ ...base, photoCount: 0 })), ['photos']);
    assert.deepEqual(fields(c.checkTick({ ...base, photoCount: 4 })), ['photos']);
    assert.ok(c.checkTick({ ...base, item: item({ checked_at: '2026-11-01' }) }).length);
    assert.equal(c.checkTick({ ...base, phase: phase({ points: 20 }) })[0].message, c.PHASE_LOCK_MESSAGE);
    assert.match(c.checkTick({ ...base, reportDate: '2026-11-19' })[0].message, /^A later report already exists/);
    assert.match(c.checkTick({ ...base, reportDate: '2026-12-01' })[0].message, /future/);
    assert.match(c.checkTick({ ...base, reportDate: '2026-01-01', lastReportDate: null })[0].message, /Notice to Proceed/);
    assert.ok(c.checkTick({ ...base, note: 'x'.repeat(501) }).length);
  });

  it('unticking needs a 10–500 character reason, a ticked item and an incomplete phase', () => {
    const ticked = item({ checked_at: '2026-11-01' });
    assert.deepEqual(c.checkUntick({ phase: phase({ points: 5 }), item: ticked, reason: 'Wrong item ticked.' }), []);
    assert.ok(c.checkUntick({ phase: phase({ points: 5 }), item: ticked, reason: 'too short' }).length);
    assert.ok(c.checkUntick({ phase: phase({ points: 5 }), item: item(), reason: 'Wrong item ticked.' }).length);
    assert.equal(c.checkUntick({ phase: phase({ points: 20 }), item: ticked, reason: 'Wrong item ticked.' })[0].message, c.PHASE_LOCK_MESSAGE);
  });

  it('a new weight re-splits the unticked items, or is refused when they cannot each keep a point', () => {
    const items = [item({ points: 8, checked_at: '2026-11-01' }), item({ id: 'i2', points: 6 }), item({ id: 'i3', points: 6 })];
    assert.ok(c.respreadForWeight({ items, newWeight: 9 }).problem);
    assert.ok(c.respreadForWeight({ items, newWeight: 7 }).problem);
    const { items: out } = c.respreadForWeight({ items, newWeight: 12 });
    assert.deepEqual(out.map((i) => i.points), [8, 2, 2]);
    assert.equal(out[0].id, 'i1');
  });
});
