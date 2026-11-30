// PACC portal overview (R4): dashboard, all projects, all citizen reports, flag alerts, the map, and a system Red going
// straight to the PACC inbox without the Auditor's confirmation.
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import { ROLES } from '../middleware/role.js';

let overview;
let pacc;
let routers;
before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // unreachable on purpose
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  overview = await import('../controllers/paccOverviewController.js');
  pacc = await import('../controllers/paccController.js');
  routers = { pacc: (await import('../routes/pacc.js')).default, reports: (await import('../routes/reports.js')).default };
});

/** A small PostgREST stand-in that applies eq / neq / in / not-is-null, order and range (enough for these reads). */
function filteringDb(tables) {
  return {
    from(table) {
      const filters = [];
      let range = null;
      const q = {
        select: () => q,
        eq: (c, v) => (filters.push((r) => r[c] === v), q),
        neq: (c, v) => (filters.push((r) => r[c] !== v), q),
        in: (c, vs) => (filters.push((r) => vs.includes(r[c])), q),
        not: (c, op, v) => (filters.push((r) => (op === 'is' && v === null ? r[c] != null : true)), q),
        order: () => q,
        range: (a, b) => ((range = [a, b]), q),
        then: (ok, fail) => {
          let rows = (tables[table] ?? []).filter((r) => filters.every((f) => f(r)));
          if (range) rows = rows.slice(range[0], range[1] + 1);
          return Promise.resolve({ data: rows, error: null, count: rows.length }).then(ok, fail);
        },
      };
      return q;
    },
  };
}

describe('system Red goes straight to the PACC inbox', () => {
  it('without the Auditor, with both flags shown', async () => {
    const db = filteringDb({
      citizen_reports: [],
      pacc_cases: [],
      projects: [
        { id: 'p-red', auto_flag: 'red', current_flag: 'yellow', flag_review_status: 'overridden', public_flag: 'yellow' },
        { id: 'p-both', auto_flag: 'red', current_flag: 'red', flag_review_status: 'confirmed', public_flag: 'red' },
        { id: 'p-ok', auto_flag: 'yellow', current_flag: 'yellow', flag_review_status: 'confirmed', public_flag: 'yellow' },
        // Unreviewed Red: the public sees it (052), but it is not "Auditor-confirmed".
        { id: 'p-new', auto_flag: 'red', current_flag: 'red', flag_review_status: 'pending', public_flag: 'red' },
      ],
      v_project_summary: [
        { id: 'p-red', project_code: 'X1', name: 'Dike' },
        { id: 'p-both', project_code: 'X2', name: 'Road' },
        { id: 'p-ok', project_code: 'X3', name: 'School' },
        { id: 'p-new', project_code: 'X4', name: 'Bridge' },
      ],
    });
    const rows = await pacc.loadInbox(db);
    assert.deepEqual(
      rows.map((r) => [r.project_id, r.reasons, r.system_flag, r.reviewed_flag]).sort(),
      [
        ['p-both', ['system_red', 'auditor_red'], 'red', 'red'],
        ['p-new', ['system_red'], 'red', null],
        ['p-red', ['system_red'], 'red', 'yellow'],
      ],
    );
  });
});

describe('flag alerts', () => {
  const h = (id, project_id, flag, created_at) => ({ id, project_id, flag, created_at });
  it('each time the system flag became Yellow or Red, newest first', () => {
    const alerts = overview.flagTransitions([
      h('a1', 'p1', 'green', '2026-11-01'),
      h('a2', 'p1', 'yellow', '2026-11-05'),
      h('a3', 'p1', 'yellow', '2026-11-06'), // still Yellow: no new alert
      h('a4', 'p1', 'red', '2026-11-10'),
      h('a5', 'p1', 'green', '2026-11-12'),
      h('b1', 'p2', 'red', '2026-11-03'), // a first evaluation that is already Red counts
      h('b2', 'p2', 'yellow', '2026-11-11'), // Red → Yellow is a new Yellow
    ]);
    assert.deepEqual(alerts.map((a) => [a.id, a.from_flag, a.to_flag]), [
      ['b2', 'red', 'yellow'],
      ['a4', 'yellow', 'red'],
      ['a2', 'green', 'yellow'],
      ['b1', null, 'red'],
    ]);
  });
  it('loadAlerts joins the project and the Yellow / Red reasons, and filters by flag', async () => {
    const db = filteringDb({
      flag_history: [
        { id: 'a1', project_id: 'p1', flag: 'red', created_at: '2026-11-10', source: 'auto', reasons: [{ severity: 'red', message: 'Slippage' }, { severity: 'info', message: 'x' }] },
        { id: 'a2', project_id: 'p1', flag: 'green', created_at: '2026-11-11', source: 'auditor', reasons: [] },
        { id: 'b1', project_id: 'p2', flag: 'yellow', created_at: '2026-11-09', source: 'auto', reasons: [{ severity: 'yellow', message: 'Late photos' }] },
      ],
      v_project_summary: [
        { id: 'p1', project_code: 'X1', name: 'Dike', auto_flag: 'red', current_flag: 'red', pacc_case_status: null },
        { id: 'p2', project_code: 'X2', name: 'Road', auto_flag: 'yellow', current_flag: 'yellow', pacc_case_status: 'under_investigation' },
      ],
    });
    const all = await overview.loadAlerts(db);
    assert.equal(all.total, 2); // the auditor's row is not a system alert
    assert.deepEqual(all.data.map((a) => [a.project_code, a.to_flag, a.reasons.map((r) => r.message)]), [['X1', 'red', ['Slippage']], ['X2', 'yellow', ['Late photos']]]);
    const red = await overview.loadAlerts(db, { flag: 'red' });
    assert.deepEqual(red.data.map((a) => a.project_code), ['X1']);
  });
});

describe('dashboard summary', () => {
  it('counts projects by system flag, the inbox, cases and reports', () => {
    const s = overview.dashboardSummary({
      projects: [
        { auto_flag: 'red', current_flag: 'yellow', flag_review_status: 'overridden', public_flag: 'yellow' },
        { auto_flag: 'red', current_flag: 'red', flag_review_status: 'confirmed', public_flag: 'red' },
        { auto_flag: 'red', current_flag: 'red', flag_review_status: 'pending', public_flag: 'red' },
        { auto_flag: 'green' },
        { auto_flag: null },
      ],
      inbox: [{ reasons: ['system_red'] }, { reasons: ['system_red', 'auditor_red'] }, { reasons: ['open_case'] }],
      cases: [{ status: 'under_investigation' }, { status: 'case_filed' }, { status: 'dismissed' }],
      reports: [{ status: 'received', submitted_on: '2026-11-29' }, { status: 'closed', submitted_on: '2026-11-23' }, { status: 'under_review', submitted_on: '2026-11-22' }],
      today: '2026-11-29',
    });
    assert.deepEqual(s, {
      projects: 5,
      system_flags: { green: 1, yellow: 0, red: 3, none: 1 },
      awaiting_auditor: 2,
      inbox: 3,
      inbox_system_red: 2,
      open_cases: 2,
      cases_by_status: { under_investigation: 1, case_filed: 1, dismissed: 1 },
      open_reports: 2,
      reports_this_week: 2,
      reports_total: 3,
    });
  });
});

describe('routes', () => {
  const routesOf = (router) => router.stack.filter((l) => l.route).map((l) => `${Object.keys(l.route.methods)[0].toUpperCase()} ${l.route.path}`);
  it('the new PACC pages are read-only routes behind the PACC role', () => {
    const list = routesOf(routers.pacc);
    for (const r of ['GET /dashboard', 'GET /inbox', 'GET /projects', 'GET /reports', 'GET /alerts']) assert.ok(list.includes(r), r);
    // every /pacc route needs the PACC role (router-level middleware)
    const guard = routers.pacc.stack.find((l) => !l.route && l.name !== 'router' && l.handle.length === 3 && l.handle.toString().includes('allowed'));
    assert.ok(guard, 'router-level requireRole');
  });
  it('the map is open to staff and PACC', async () => {
    const layer = routers.reports.stack.find((l) => l.route?.path === '/map/projects');
    const roleCheck = layer.route.stack[1].handle;
    const run = (role) => new Promise((resolve) => roleCheck({ user: { role, profile: { approval_status: 'approved' } } }, {}, (err) => resolve(err?.status ?? 200)));
    for (const role of [ROLES.ADMIN, ROLES.PERSONNEL, ROLES.AUDITOR, ROLES.PACC]) assert.equal(await run(role), 200, role);
    assert.equal(await run('contractor'), 403);
  });
});
