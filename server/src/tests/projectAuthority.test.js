// Project data authority (migration 027): only DPWH Personnel create or edit project data; the Admin
// keeps the deletes of wrong photos and finance records; projects themselves are never deleted.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { before, describe, it } from 'node:test';
import request from 'supertest';
import { requireAuth } from '../middleware/auth.js';

const ID = '9f343767-8d98-5863-903c-3bc97288d015';
let app;
let routers;
let projects;

before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // unreachable on purpose
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  const { createApp } = await import('../app.js');
  app = createApp();
  routers = {
    projects: (await import('../routes/projects.js')).default,
    progress: (await import('../routes/progress.js')).default,
    finance: (await import('../routes/finance.js')).default,
    images: (await import('../routes/images.js')).default,
    documents: (await import('../routes/documents.js')).default,
  };
  projects = await import('../controllers/projectsController.js');
});

const user = (role) => ({ id: `${role}-id`, role, profile: { approval_status: 'approved', full_name: 'Ana Cruz' } });

/** Runs the first handler of a route after requireAuth (the role guard) as `role`; returns the error passed to next, or null. */
function guard(router, method, path, role) {
  const layer = router.stack.find((l) => l.route?.path === path && l.route.methods[method]);
  assert.ok(layer, `${method.toUpperCase()} ${path} exists`);
  const handler = layer.route.stack.map((s) => s.handle).find((fn) => fn !== requireAuth);
  let result;
  handler({ user: user(role) }, {}, (err) => { result = err ?? null; });
  assert.notEqual(result, undefined, `${method.toUpperCase()} ${path}: the first handler is a synchronous guard`);
  return result;
}
const refused = (router, method, path, role) => guard(router, method, path, role)?.status === 403;

describe('only DPWH Personnel create or edit project data', () => {
  const writes = () => [
    [routers.projects, 'post', '/'],
    [routers.projects, 'patch', '/:id'],
    [routers.progress, 'put', '/projects/:id/phases'],
    [routers.progress, 'put', '/projects/:id/phases/:phaseId/checklist'],
    [routers.progress, 'post', '/projects/:id/checklist/:itemId/check'],
    [routers.progress, 'post', '/projects/:id/checklist/:itemId/uncheck'],
    [routers.progress, 'post', '/projects/:id/materials'],
    [routers.progress, 'post', '/projects/:id/materials/:materialId/entries'],
    [routers.finance, 'post', '/projects/:id/finance'],
    [routers.images, 'post', '/projects/:id/images'],
    [routers.images, 'patch', '/projects/:id/images/:imageId'],
    [routers.documents, 'post', '/projects/:id/documents'],
  ];
  it('the System Administrator is refused (403) on every project-data write route', () => {
    for (const [router, method, path] of writes()) assert.equal(refused(router, method, path, 'admin'), true, `${method} ${path}`);
  });
  it('DPWH Personnel pass the role check on every one of them', () => {
    for (const [router, method, path] of writes()) assert.equal(guard(router, method, path, 'dpwh_personnel'), null, `${method} ${path}`);
  });
  it('Auditors and PACC stay refused', () => {
    for (const [router, method, path] of writes()) {
      assert.equal(refused(router, method, path, 'auditor'), true, `${method} ${path}`);
      assert.equal(refused(router, method, path, 'pacc'), true, `${method} ${path}`);
    }
  });
});

describe('deletes', () => {
  it('the Admin keeps finance and photo deletes; Personnel do not get them', () => {
    for (const [router, path] of [[routers.finance, '/projects/:id/finance/:recordId'], [routers.images, '/projects/:id/images/:imageId']]) {
      assert.equal(guard(router, 'delete', path, 'admin'), null, path);
      assert.equal(refused(router, 'delete', path, 'dpwh_personnel'), true, path);
    }
  });
  it('document delete stays open to Personnel (own uploads, checked in the controller) and the Admin', () => {
    assert.equal(guard(routers.documents, 'delete', '/projects/:id/documents/:documentId', 'admin'), null);
    assert.equal(guard(routers.documents, 'delete', '/projects/:id/documents/:documentId', 'dpwh_personnel'), null);
    assert.equal(refused(routers.documents, 'delete', '/projects/:id/documents/:documentId', 'auditor'), true);
  });
  it('there is no project delete route for anyone', () => {
    assert.equal(routers.projects.stack.some((l) => l.route?.path === '/:id' && l.route.methods.delete), false);
  });
});

describe('location lock', () => {
  it('once 360° photos are on file nobody may move the project, the Admin included', () => {
    assert.throws(
      () => projects.assertLocationEditable({ locationChanged: true, photoCount: 1 }),
      (e) => e.status === 403 && e.message === 'The project location cannot be changed once 360° photos are on file.',
    );
  });
  it('without photos, or without a location change, the update goes ahead', () => {
    assert.doesNotThrow(() => projects.assertLocationEditable({ locationChanged: true, photoCount: 0 }));
    assert.doesNotThrow(() => projects.assertLocationEditable({ locationChanged: false, photoCount: 5 }));
  });
  it('a location move (allowed before photos exist) is logged with the old and new coordinates', () => {
    const current = { latitude: 13.1, longitude: 120.9 };
    assert.deepEqual(projects.locationMoveDetails(current, { latitude: 13.2 }), {
      location: { from: { latitude: 13.1, longitude: 120.9 }, to: { latitude: 13.2, longitude: 120.9 } },
    });
    assert.deepEqual(projects.locationMoveDetails(current, { latitude: 13.1, longitude: 120.9, name: 'x' }), {});
    assert.deepEqual(projects.locationMoveDetails(current, { name: 'x' }), {});
  });
});

describe('migration 027', () => {
  const sql = readFileSync(new URL('../../../database/migrations/027_project_authority.sql', import.meta.url), 'utf8');
  const code = sql.replace(/--.*$/gm, ''); // statements only, no comments
  it('creates the deletion requests table with the six statuses', () => {
    assert.match(code, /create table if not exists public\.project_deletion_requests/);
    assert.match(code, /status in \('pending', 'approved', 'declined', 'cancelled', 'used', 'expired'\)/);
  });
  it('allows at most one open (pending or approved) request per project', () => {
    assert.match(code, /create unique index if not exists \w+\s+on public\.project_deletion_requests \(project_id\)\s+where status in \('pending', 'approved'\)/);
  });
  it('grants nothing to anon', () => {
    assert.doesNotMatch(code, /grant[^;]*\bto\s+anon\b/i);
    assert.doesNotMatch(code, /grant[^;]*pacc_case_status[^;]*;/i);
    assert.match(code, /revoke all on public\.project_deletion_requests from anon, authenticated;/);
  });
  it('lets staff read requests through RLS', () => {
    assert.match(code, /alter table public\.project_deletion_requests enable row level security/);
    assert.match(code, /on public\.project_deletion_requests\s+for select to authenticated using \(\(select private\.is_staff\(\)\)\)/);
  });
  it('a PACC status change alone does not move projects.updated_at (anon can read it), and this is set up before the backfill', () => {
    assert.match(code, /create or replace function private\.projects_set_updated_at\(\)/);
    assert.match(code, /to_jsonb\(new\) - array\['updated_at', 'public_flag', 'pacc_case_status', 'pacc_public_status'\]\)\s+= \(to_jsonb\(old\) - array\['updated_at', 'public_flag', 'pacc_case_status', 'pacc_public_status'\]\)/);
    assert.match(code, /new\.updated_at := old\.updated_at;/);
    assert.match(code, /drop trigger if exists projects_updated_at on public\.projects;\s+create trigger projects_updated_at before update on public\.projects\s+for each row execute function private\.projects_set_updated_at\(\);/);
    const trigger = code.indexOf('create trigger projects_updated_at');
    const backfill = code.indexOf('set pacc_case_status = c.status');
    const syncFn = code.indexOf('create or replace function private.sync_pacc_public_status()');
    assert.ok(trigger > 0 && trigger < backfill && trigger < syncFn, 'the projects trigger is replaced before anything writes the PACC columns');
  });
  it('adds projects.pacc_case_status, kept by the PACC trigger and appended last to v_project_summary', () => {
    assert.match(code, /add column if not exists pacc_case_status text\s+check \(pacc_case_status in \('under_investigation', 'case_filed'\)\)/);
    assert.match(code, /create or replace function private\.sync_pacc_public_status\(\)/);
    assert.match(code, /set pacc_public_status = v_public,\s+pacc_case_status\s+= v_case/);
    assert.match(code, /create or replace view public\.v_project_summary with \(security_invoker = true\) as/);
    assert.match(code, /as financial_progress,\s+p\.pacc_case_status\s+from public\.projects p/);
  });
});
