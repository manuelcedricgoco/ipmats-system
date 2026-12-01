import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { describe, it } from 'node:test';

const LOCK_MESSAGE = 'This phase is complete (100%); it can no longer be changed.';

describe('migration 048 — phase checklists and the 100% phase lock', () => {
  const sql = () =>
    readFileSync(new URL('../../../database/migrations/048_phase_checklists.sql', import.meta.url), 'utf8')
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

  it('derives the phase points (and actual dates) from its ticked items in the database, so concurrent ticks cannot lose points', () => {
    const code = sql();
    assert.match(code, /create trigger phase_checklist_items_points after insert or update or delete on public\.phase_checklist_items/);
    assert.match(code, /select coalesce\(sum\(i\.points\), 0\), max\(i\.checked_at\) into v_sum, v_date from public\.phase_checklist_items i where i\.phase_id = v_phase and i\.checked_at is not null/);
    assert.match(code, /set points = v_sum/);
  });

  it('is readable by staff only, through RLS', () => {
    const code = sql();
    assert.match(code, /alter table public\.phase_checklist_items enable row level security/);
    assert.match(code, /for select to authenticated using \(\(select private\.is_staff\(\)\)\)/);
    assert.doesNotMatch(code, /grant [^;]* to [^;]*\banon\b/);
  });
});

describe('checklist request schemas', async () => {
  const s = await import('../routes/schemas.js');
  const ID = '9f343767-8d98-5863-903c-3bc97288d015';

  it('a checklist save: 1–20 items with a description and whole points, an optional id', () => {
    const ok = { items: [{ id: ID, description: 'Cleared the whole site', points: '4' }, { description: 'Installed the billboard', points: 6 }] };
    const parsed = s.checklistSave.parse(ok);
    assert.equal(parsed.items[0].points, 4);
    assert.equal(s.checklistSave.safeParse({ items: [] }).success, false);
    assert.equal(s.checklistSave.safeParse({ items: Array.from({ length: 21 }, () => ok.items[1]) }).success, false);
    assert.equal(s.checklistSave.safeParse({ items: [{ description: 'Cleared the whole site', points: 1.5 }] }).success, false);
    assert.equal(s.checklistSave.safeParse({ items: [{ id: 'nope', description: 'Cleared the whole site', points: 1 }] }).success, false);
  });

  it('a tick: a report date and an optional note of at most 500 characters', () => {
    assert.equal(s.checklistCheck.safeParse({ report_date: '2026-11-25' }).success, true);
    assert.equal(s.checklistCheck.safeParse({ report_date: '2026-11-25', note: '' }).success, true);
    assert.equal(s.checklistCheck.safeParse({ report_date: '2026-02-31' }).success, false);
    assert.equal(s.checklistCheck.safeParse({ report_date: '2026-11-25', note: 'x'.repeat(501) }).success, false);
  });

  it('an untick: a reason of 10–500 characters', () => {
    assert.equal(s.checklistUncheck.safeParse({ reason: 'Ticked the wrong item.' }).success, true);
    assert.equal(s.checklistUncheck.safeParse({ reason: 'too short' }).success, false);
    assert.equal(s.checklistUncheck.safeParse({ reason: 'x'.repeat(501) }).success, false);
  });

  it('the old typed-points report is gone', () => {
    assert.equal(s.progressSubmit, undefined);
    const routes = readFileSync(new URL('../routes/progress.js', import.meta.url), 'utf8');
    assert.doesNotMatch(routes, /'\/projects\/:id\/progress',\s*requireAuth,\s*reporters/);
    assert.doesNotMatch(routes, /submitProgress/);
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

  it('today is the Manila day: early morning (before 08:00) is not "the future"', () => {
    const early = new Date('2026-11-30T22:30:00Z'); // 06:30 on 1 Dec in Manila
    const base = { project, phase: phase(), item: item(), lastReportDate: '2026-11-20', reportDate: '2026-12-01', photoCount: 1, note: '', now: early };
    assert.deepEqual(c.checkTick(base), []);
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

  it('a tick describes the change; the phase points themselves are written by the database (048 trigger)', () => {
    const phases = [
      { id: 'a', name: 'Site Preparation', weight: 10, points: 10 },
      { id: 'b', name: 'Earthworks', weight: 90, points: 85 },
    ];
    const last = item({ id: 'x', description: 'Subgrade preparation and cross-slope shaping', points: 5 });
    const out = c.tickPatch({ phases, phase: phases[1], item: last, reportDate: '2026-11-25', note: 'Passed FDT' });
    assert.equal('phasePatches' in out, false, 'no absolute points are written from a stale read');
    assert.deepEqual(out.changes, [{ phase: phases[1], from: 85, to: 90, note: 'Subgrade preparation and cross-slope shaping — Passed FDT' }]);
    assert.equal(out.phases[1].points, 90);
    assert.equal(phases[1].points, 85, 'the input is not changed');
  });

  it('an untick describes the change as a correction', () => {
    const ph = { id: 'b', name: 'Earthworks', weight: 20, points: 10 };
    const out = c.untickPatch({ phases: [ph], phase: ph, item: item({ checked_at: '2026-11-01', points: 5 }) });
    assert.equal('phasePatches' in out, false);
    assert.deepEqual(out.changes, [{ phase: ph, from: 10, to: 5, note: 'Undone: Executed roadway excavation' }]);
  });

  it('after the write, the change is restated from the phases as the database left them', () => {
    const ph = { id: 'b', name: 'Earthworks', weight: 20, points: 5 };
    const changes = [{ phase: ph, from: 5, to: 10, note: 'Embankment filling' }];
    // another tick of 5 points landed at the same time: the database has 15
    assert.deepEqual(c.restateChanges(changes, [{ ...ph, points: 15 }]), [{ phase: { ...ph, points: 15 }, from: 10, to: 15, note: 'Embankment filling' }]);
  });

  it('the last item of the project gives the actual completion date, from the phases as stored', () => {
    const done = [{ id: 'a', weight: 10, points: 10 }, { id: 'b', weight: 90, points: 90 }];
    assert.equal(c.completionDateFor(done, '2026-11-25'), '2026-11-25');
    assert.equal(c.completionDateFor([done[0], { id: 'b', weight: 90, points: 85 }], '2026-11-25'), null);
    assert.equal(c.completionDateFor([], '2026-11-25'), null);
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

describe('checklist routes', async () => {
  process.env.SUPABASE_URL ||= 'http://127.0.0.1:9';
  process.env.SUPABASE_ANON_KEY ||= 'test-anon';
  const router = (await import('../routes/progress.js')).default;
  const role = await import('../middleware/role.js');
  const upload = await import('../middleware/upload.js');

  it('a tick: lock check before the photo upload, the upload before the validation', () => {
    const layer = router.stack.find((l) => l.route?.path === '/projects/:id/checklist/:itemId/check' && l.route.methods.post);
    const names = layer.route.stack.map((s) => s.handle);
    assert.ok(names.indexOf(role.requireUnlockedProject) > -1);
    assert.ok(names.indexOf(role.requireUnlockedProject) < names.indexOf(upload.uploadChecklistPhotos));
  });

  it('staff read the checklist', () => {
    assert.ok(router.stack.some((l) => l.route?.path === '/projects/:id/checklist' && l.route.methods.get));
  });
});

describe('review fixes (source checks of the write order)', () => {
  const src = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

  it('a report reloads the phases after the checklist write and stores the fresh overall', () => {
    const code = src('../controllers/phasesController.js');
    assert.match(code, /if \(beforePhases\) await beforePhases\(reportId\);[\s\S]*const fresh = await loadPhases\(adminClient, id\);/);
    assert.match(code, /from\('progress_updates'\)\s*\.update\(\{ overall_progress: overall, phase_snapshot: snapshot\(fresh\), phase_changes: /);
  });

  it('an item shows only the photos of its current tick', () => {
    const code = src('../controllers/checklistController.js');
    assert.match(code, /select\('id, checklist_item_id, progress_update_id, storage_path, created_at'\)/);
    assert.match(code, /r\.progress_update_id !== current\.get\(r\.checklist_item_id\)/);
  });

  it('a checklist save never deletes or rewrites an item ticked meanwhile', () => {
    const code = src('../controllers/checklistController.js');
    assert.match(code, /\.delete\(\)\.in\('id', drop\)\.is\('checked_at', null\)/);
  });

  it('replacePhases seeds the checklists first and checks everything before deleting anything', () => {
    const code = src('../controllers/phasesController.js');
    const body = code.slice(code.indexOf('export async function replacePhases'));
    const at = (t) => body.indexOf(t);
    assert.ok(at('await ensureChecklists(project);') > -1 && at('await ensureChecklists(project);') < at('const items = await loadItems('));
    assert.ok(at("throw conflict('A phase with planned materials cannot be removed.") < at(".from('phase_checklist_items').delete()"));
  });
});

describe('Removed from scope (owner decision 2026-12-02)', async () => {
  const { checkRemoveFromScope, removePatch } = await import('../services/checklist.js');
  const ph = { id: 'ph', weight: 10, points: 6 };
  const open = { id: 'i', points: 4, description: 'Install the guard rails', checked_at: null };
  it('an open item of an unlocked phase, with a reason of 10–500 characters', () => {
    assert.deepEqual(checkRemoveFromScope({ phase: ph, item: open, reason: 'Deleted by deductive VO no. 2' }), []);
    assert.equal(checkRemoveFromScope({ phase: ph, item: open, reason: 'short' })[0].field, 'reason');
    assert.equal(checkRemoveFromScope({ phase: ph, item: { ...open, checked_at: '2026-11-01' }, reason: 'Deleted by deductive VO no. 2' })[0].field, 'item');
    assert.equal(checkRemoveFromScope({ phase: { ...ph, points: 10 }, item: open, reason: 'Deleted by deductive VO no. 2' })[0].field, 'phase');
  });
  it('closes the item like a tick, and the report says it was removed from scope', () => {
    const r = removePatch({ phases: [ph], phase: ph, item: open, reason: 'Deleted by deductive VO no. 2' });
    assert.equal(r.changes[0].to, 10);
    assert.match(r.changes[0].note, /^Removed from scope: Install the guard rails — Deleted by deductive VO no\. 2$/);
  });
});

describe('Removed from scope: route and data', async () => {
  const { readFileSync } = await import('node:fs');
  it('only the System Administrator can call it, on an unlocked project, with the remove schema', () => {
    const src = readFileSync(new URL('../routes/progress.js', import.meta.url), 'utf8');
    const block = src.slice(src.indexOf("'/projects/:id/checklist/:itemId/remove-from-scope'"));
    assert.match(block.slice(0, 300), /requireRole\(ROLES\.ADMIN\)[\s\S]*requireUnlockedProject[\s\S]*checklistRemove/);
  });
  it('the checklist reads the new columns, and an undo clears them', async () => {
    const { ITEM_COLS } = await import('../services/checklistStore.js');
    assert.match(ITEM_COLS, /removed_from_scope, removed_reason/);
    const ctrl = readFileSync(new URL('../controllers/checklistController.js', import.meta.url), 'utf8');
    assert.match(ctrl, /note: null, removed_from_scope: false, removed_reason: null/);
  });
});
