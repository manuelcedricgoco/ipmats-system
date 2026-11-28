// Visual PDF reports: the report endpoints and the report-signatories setting end to end, with an
// in-memory stand-in for the database clients (no database). CSV and Excel exports are gone.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import { plannedPhaseProgress } from '../services/completion.js';
import { normalizeSignatories } from '../services/settings.js';

const P1 = '11111111-0000-4000-8000-000000000001';
const P2 = '22222222-0000-4000-8000-000000000002';
const people = {
  admin: { id: 'adm-id', email: 'admin@x', role: 'admin', profile: { approval_status: 'approved', full_name: 'Al Admin', position: null } },
  auditor: { id: 'aud-id', email: 'aud@x', role: 'auditor', profile: { approval_status: 'approved', full_name: 'Ana Auditor', position: 'Auditor III' } },
  personnel: { id: 'per-id', email: 'per@x', role: 'dpwh_personnel', profile: { approval_status: 'approved', full_name: 'Pia Personnel', position: 'Engineer II' } },
  pacc: { id: 'pacc-id', email: 'pacc@x', role: 'pacc', profile: { approval_status: 'approved', full_name: 'Paz PACC' } },
  contractor: { id: 'con-id', email: 'con@x', role: 'contractor', profile: { approval_status: 'approved', full_name: 'Rep', contractor_id: 'c1' } },
};

class Query {
  constructor(store, table) {
    this.store = store;
    this.table = table;
    this.filters = [];
    this.op = 'select';
    this.max = null;
  }
  select() { return this; }
  order() { return this; }
  range() { return this; }
  limit(n) { this.max = n; return this; }
  or() { return this; }
  eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
  in(c, vs) { this.filters.push((r) => vs.includes(r[c])); return this; }
  insert(row) { this.op = 'insert'; this.payload = row; return this; }
  upsert(row) { this.op = 'upsert'; this.payload = row; return this; }
  result() {
    const rows = (this.store[this.table] ??= []);
    const now = new Date().toISOString();
    if (this.op === 'insert') {
      rows.push({ id: randomUUID(), created_at: now, ...this.payload });
      return { data: [this.payload], error: null };
    }
    if (this.op === 'upsert') {
      const hit = rows.find((r) => r.key === this.payload.key);
      if (hit) Object.assign(hit, this.payload, { updated_at: now });
      else rows.push({ ...this.payload, updated_at: now });
      return { data: [rows.find((r) => r.key === this.payload.key)], error: null };
    }
    const out = rows.filter((r) => this.filters.every((f) => f(r))).map((r) => ({ ...r }));
    return { data: this.max == null ? out : out.slice(0, this.max), error: null };
  }
  then(ok, fail) { return Promise.resolve(this.result()).then(ok, fail); }
  async maybeSingle() { const r = this.result(); return { data: r.data[0] ?? null, error: null }; }
  async single() { const r = this.result(); return r.data.length === 1 ? { data: r.data[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'not one row' } }; }
}

const summary = (id, code, extra = {}) => ({
  id, project_code: code, name: `Road ${code}`, project_type: 'road', municipality_name: 'Mamburao', barangay_name: null, latitude: 13.2, longitude: 120.6,
  status: 'ongoing', current_flag: 'red', auto_flag: 'red', flag_review_status: 'pending', audit_status: 'not_audited',
  overall_progress: 40, planned_progress: 60, financial_progress: 30, approved_budget: 1000, contract_amount: 900, variation_orders: 0,
  revised_contract_amount: 900, total_obligated: 0, total_disbursed: 300, total_expenses: 100, remaining_balance: 600,
  completed_at: null, completion_verified_at: null, auto_flag_reasons: [], ...extra,
});

let store;
let app;
function seed() {
  store = {
    v_project_summary: [summary(P1, '26OM0001'), summary(P2, '26OM0002', { current_flag: 'green', auto_flag: 'green', status: 'completed', completed_at: '2026-11-01T00:00:00Z', overall_progress: 99 })],
    project_phases: [{ id: 'ph1', project_id: P1, sequence_no: 1, name: 'Earthworks', weight: 100, accomplishment: 40, planned_start: '2026-01-01', planned_end: '2026-12-31' }],
    financial_records: [
      { id: 'f1', project_id: P1, record_type: 'disbursement', amount: 300 },
      { id: 'f2', project_id: P1, record_type: 'expense', amount: 100 },
    ],
    finance_receipts: [{ id: 'r1', financial_record_id: 'f1', project_id: P1, amount: 200, status: 'accepted', receipt_date: '2026-11-01', created_at: '2026-11-01' }],
    audit_findings: [],
    flag_reviews: [],
    flag_history: [],
    bidding_rounds: [],
    bids: [],
    contractors: [],
    completion_verifications: [],
    system_settings: [],
    profiles: Object.values(people).map((p) => ({ id: p.id, full_name: p.profile.full_name, role: p.role })),
    activity_logs: [],
  };
}

before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9'; // unreachable on purpose
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service'; // a client object exists; every call below is stubbed
  const { adminClient, anonClient } = await import('../config/supabase.js');
  for (const client of [adminClient, anonClient]) client.from = (table) => new Query(store, table);
  Object.defineProperty(adminClient, 'storage', {
    configurable: true,
    value: { from: () => ({ createSignedUrls: async (paths) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${p}` })), error: null }) }) },
  });
  const api = (await import('../routes/index.js')).default;
  const { errorHandler } = await import('../middleware/errorHandler.js');
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = people[req.get('x-as')] ?? null;
    req.db = { from: (table) => new Query(store, table) };
    next();
  });
  app.use('/api', api);
  app.use(errorHandler);
});
beforeEach(seed);

const binary = (res, cb) => {
  const parts = [];
  res.on('data', (c) => parts.push(c));
  res.on('end', () => cb(null, Buffer.concat(parts)));
};
const get = (who, url) => request(app).get(`/api${url}`).set('x-as', who).buffer(true).parse(binary);
const put = (who, body) => request(app).put('/api/settings/report-signatories').set('x-as', who).send(body);
const SIGNERS = { checked_by: { name: 'Engr. Ramon Cruz', title: 'Chief, Construction Section' }, approved_by: { name: '', title: 'District Engineer' } };

describe('Report signatories setting', () => {
  it('reads empty names and titles when the setting has never been saved', async () => {
    const res = await request(app).get('/api/settings/report-signatories').set('x-as', 'auditor');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.data.signatories, { checked_by: { name: '', title: '' }, approved_by: { name: '', title: '' } });
    assert.equal(res.body.data.updated_at, null);
  });

  it('only the Admin can change them; staff can read them; PACC and contractors cannot', async () => {
    for (const who of ['auditor', 'personnel', 'pacc', 'contractor']) assert.equal((await put(who, SIGNERS)).status, 403, who);
    assert.equal((await request(app).put('/api/settings/report-signatories').send(SIGNERS)).status, 401);
    for (const who of ['pacc', 'contractor']) assert.equal((await request(app).get('/api/settings/report-signatories').set('x-as', who)).status, 403, who);
    assert.equal(store.system_settings.length, 0);
  });

  it('the Admin saves them (upsert by key), it is logged, and staff read them back', async () => {
    const res = await put('admin', { checked_by: { name: '  Engr.  Ramon Cruz ', title: 'Chief, Construction Section' }, approved_by: { title: 'District Engineer' } });
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.deepEqual(res.body.data.signatories, SIGNERS);
    assert.equal(store.system_settings.length, 1);
    assert.equal(store.system_settings[0].key, 'report_signatories');
    assert.equal(store.system_settings[0].updated_by, 'adm-id');
    assert.equal((await put('admin', SIGNERS)).status, 200);
    assert.equal(store.system_settings.length, 1, 'saved again in the same row');
    const logs = store.activity_logs.filter((l) => l.action === 'settings.report_signatories');
    assert.equal(logs.length, 2);
    assert.match(logs[0].summary, /Checked by: blank → Engr\. Ramon Cruz, Chief, Construction Section/);
    assert.match(logs[1].summary, /without changes/);
    const read = await request(app).get('/api/settings/report-signatories').set('x-as', 'personnel');
    assert.deepEqual(read.body.data.signatories, SIGNERS);
    assert.equal(read.body.data.updated_by_name, 'Al Admin');
  });

  it('refuses names and titles longer than 120 characters, and a missing signatory', async () => {
    const long = 'x'.repeat(121);
    for (const body of [
      { ...SIGNERS, checked_by: { name: long, title: '' } },
      { ...SIGNERS, approved_by: { name: 'A', title: long } },
      { checked_by: SIGNERS.checked_by },
      { ...SIGNERS, checked_by: { name: 5, title: '' } },
    ]) {
      const res = await put('admin', body);
      assert.equal(res.status, 400, JSON.stringify(body));
    }
    assert.equal((await put('admin', { ...SIGNERS, checked_by: { name: 'x'.repeat(120), title: '' } })).status, 200);
    assert.equal(store.system_settings.length, 1);
  });

  it('normalizes any stored value', () => {
    assert.deepEqual(normalizeSignatories(null), { checked_by: { name: '', title: '' }, approved_by: { name: '', title: '' } });
    assert.deepEqual(normalizeSignatories({ checked_by: { name: 7 }, approved_by: { title: '  Head  ' } }), { checked_by: { name: '', title: '' }, approved_by: { name: '', title: 'Head' } });
  });
});

describe('PDF report endpoints', () => {
  const isPdf = (res) => {
    assert.equal(res.status, 200, res.body?.toString?.().slice(0, 200));
    assert.match(res.headers['content-type'], /application\/pdf/);
    assert.match(res.headers['content-disposition'], /attachment; filename=".+\.pdf"/);
    assert.equal(res.body.subarray(0, 4).toString(), '%PDF');
  };

  it('every staff role downloads the three PDFs, with and without signatories set', async () => {
    for (const who of ['auditor', 'personnel', 'admin']) {
      isPdf(await get(who, '/reports/flagged.pdf'));
      isPdf(await get(who, '/reports/financial.pdf'));
      isPdf(await get(who, `/reports/projects/${P1}/audit.pdf`));
    }
    await put('admin', SIGNERS);
    isPdf(await get('auditor', '/reports/flagged.pdf?flag=all'));
    isPdf(await get('auditor', '/reports/financial.pdf?status=ongoing'));
    isPdf(await get('auditor', `/reports/projects/${P2}/audit.pdf`));
  });

  it('renders with no projects at all', async () => {
    store.v_project_summary = [];
    isPdf(await get('auditor', '/reports/flagged.pdf'));
    isPdf(await get('auditor', '/reports/financial.pdf'));
  });

  it('answers 404 for an unknown project and 403 for PACC and contractors', async () => {
    assert.equal((await get('auditor', '/reports/projects/99999999-0000-4000-8000-000000000009/audit.pdf')).status, 404);
    for (const who of ['pacc', 'contractor']) {
      assert.equal((await get(who, '/reports/financial.pdf')).status, 403, who);
      assert.equal((await get(who, '/reports/flagged.pdf')).status, 403, who);
    }
  });

  it('the CSV and Excel exports are gone (404)', async () => {
    for (const path of ['/reports/flagged.csv', '/reports/financial.csv', '/reports/flagged.xlsx', '/reports/financial.xlsx']) {
      assert.equal((await get('auditor', path)).status, 404, path);
    }
  });
});

describe('Phase planned progress (audit PDF)', () => {
  it('is a straight line over the phase window, null without dates', () => {
    const ph = { planned_start: '2026-01-01', planned_end: '2026-01-11' };
    assert.equal(plannedPhaseProgress(ph, '2026-01-06'), 50);
    assert.equal(plannedPhaseProgress(ph, '2025-12-01'), 0);
    assert.equal(plannedPhaseProgress(ph, '2026-02-01'), 100);
    assert.equal(plannedPhaseProgress({}, '2026-01-06'), null);
  });
});

describe('Report filters line and long lists', () => {
  it('names every filter the query applies, so a filtered PDF never says "None"', async () => {
    const { reportFilterText } = await import('../controllers/reportsController.js');
    const rows = [{ municipality_name: 'Mamburao', barangay_name: 'Poblacion', agency_name: 'DPWH DEO', contractor_name: 'Alpha' }];
    const q = { municipality_id: '1', barangay_id: '2', agency_id: 'a', contractor_id: 'c', status: 'ongoing', type: 'flood_control', search: ' bridge (old) ' };
    assert.equal(
      reportFilterText(q, rows, 'flagged'),
      'Flag: Yellow and Red · Municipality: Mamburao · Barangay: Poblacion · Implementing office: DPWH DEO · Contractor: Alpha · Status: Ongoing · Type: Flood Control · Search: "bridge  old"',
    );
    assert.match(reportFilterText({ barangay_id: '2' }, []), /^Barangay: the selected one/);
    assert.equal(reportFilterText({ type: 'road' }, []), 'Type: Road');
    assert.equal(reportFilterText({ search: 'x' }, []), 'Search: "x"');
    assert.equal(reportFilterText({ status: 'nonsense', search: '%,' }, []), '', 'filters the list ignores are not listed');
    assert.equal(reportFilterText({}, [], 'red'), 'Flag: Red only');
    assert.equal(reportFilterText({}, []), '');
  });

  // A client that returns at most 1000 rows per request, as PostgREST does (max_rows).
  class Paged {
    constructor(rows) { this.rows = rows; this.filters = []; this.from = 0; this.to = Infinity; this.calls = 0; }
    select() { return this; }
    order() { return this; }
    or() { return this; }
    eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
    in(c, vs) { this.filters.push((r) => vs.includes(r[c])); return this; }
    range(from, to) { this.from = from; this.to = to; return this; }
    then(ok, fail) {
      const hit = this.rows.filter((r) => this.filters.every((f) => f(r)));
      const last = Math.min(this.to, this.from + 999);
      return Promise.resolve({ data: hit.slice(this.from, last + 1), error: null }).then(ok, fail);
    }
  }
  const pagedDb = (tables) => ({ from: (t) => new Paged(tables[t] ?? []) });
  const many = Array.from({ length: 2345 }, (_, i) => summary(`id-${String(i).padStart(5, '0')}`, `26OM${String(9999 - i).padStart(4, '0')}`, { current_flag: i % 3 ? 'yellow' : 'red' }));

  it('the financial report reads every project past the 1000-row cap, in Project ID order', async () => {
    const { loadFinanceOverview } = await import('../controllers/financeController.js');
    const { rows, totals } = await loadFinanceOverview(pagedDb({ v_project_summary: many }), {});
    assert.equal(rows.length, 2345);
    assert.equal(totals.projects, 2345);
    assert.equal(totals.contract_amount, 2345 * 900);
    assert.deepEqual(rows.slice(0, 2).map((r) => r.project_code), ['26OM7655', '26OM7656']);
  });

  it('the flagged report reads every project past the 1000-row cap, Red first then by Project ID', async () => {
    const { loadFlagged } = await import('../controllers/reportsController.js');
    const findings = many.map((p, i) => ({ id: `f${i}`, project_id: p.id, title: 'x', created_at: `2026-11-${String((i % 28) + 1).padStart(2, '0')}` }));
    const { projects, findingsByProject } = await loadFlagged({ db: pagedDb({ v_project_summary: many, audit_findings: findings, flag_reviews: [] }), query: {} });
    assert.equal(projects.length, 2345);
    assert.equal(projects.filter((p) => p.current_flag === 'red').length, 782);
    assert.equal(projects[0].current_flag, 'red');
    assert.equal(projects[781].current_flag, 'red');
    assert.equal(projects[782].current_flag, 'yellow');
    assert.ok(projects[0].project_code < projects[1].project_code);
    assert.equal(Object.keys(findingsByProject).length, 2345);
  });
});
