// Contractor good standing (checklist #12): the rule, which data each audience is judged on, and the
// endpoints that carry it. In-memory stand-ins for the Supabase clients (no database).
import assert from 'node:assert/strict';
import { after, before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';

const GOOD = 'aaaaaaaa-0000-4000-8000-000000000001';
const WATCH = 'bbbbbbbb-0000-4000-8000-000000000002';
const SECRET = 'cccccccc-0000-4000-8000-000000000003'; // all Green, but a confidential open PACC case
const NEWCO = 'dddddddd-0000-4000-8000-000000000004';
const P_GOOD = '11111111-0000-4000-8000-000000000001';

const people = {
  personnel: { id: 'per', role: 'dpwh_personnel', profile: { approval_status: 'approved', is_active: true } },
  pacc: { id: 'pac', role: 'pacc', profile: { approval_status: 'approved', is_active: true } },
  secretRep: { id: 'rep', role: 'contractor', profile: { approval_status: 'approved', is_active: true, contractor_id: SECRET } },
  orphanRep: { id: 'rep2', role: 'contractor', profile: { approval_status: 'approved', is_active: true, contractor_id: null } },
};

class Query {
  constructor(store, table, reads) {
    this.store = store;
    this.table = table;
    this.filters = [];
    this.reads = reads;
    this.reads.push({ table });
  }
  select(cols) { this.reads.at(-1).cols = cols; return this; }
  order() { return this; }
  range(from, to) { this.from = from; this.to = to; return this; }
  limit() { return this; }
  eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
  in(c, vs) { this.filters.push((r) => vs.includes(r[c])); return this; }
  result() {
    if (this.store.throwOn?.includes(this.table)) return { data: null, error: { message: `${this.table} is down` } };
    let rows = (this.store[this.table] ?? []).filter((r) => this.filters.every((f) => f(r)));
    if (this.from != null) rows = rows.slice(this.from, this.to + 1);
    return { data: rows.map((r) => ({ ...r })), error: null };
  }
  then(ok, fail) { return Promise.resolve(this.result()).then(ok, fail); }
  async maybeSingle() { const r = this.result(); return r.error ? r : { data: r.data[0] ?? null, error: null }; }
}

let store;
let reads;
let app;
let svc;
const consoleError = console.error;

function seed() {
  reads = { admin: [], anon: [] };
  const staffRows = [
    { id: P_GOOD, contractor_id: GOOD, current_flag: 'green', pacc_case_status: null },
    { id: 'g2', contractor_id: GOOD, current_flag: null, pacc_case_status: null }, // never evaluated: not counted
    { id: 'w1', contractor_id: WATCH, current_flag: 'green', pacc_case_status: null },
    { id: 'w2', contractor_id: WATCH, current_flag: 'yellow', pacc_case_status: null },
    { id: 's1', contractor_id: SECRET, current_flag: 'green', pacc_case_status: 'under_investigation' },
  ];
  store = {
    contractors: [
      { id: GOOD, name: 'Good Builders' },
      { id: WATCH, name: 'Watch Corp' },
      { id: SECRET, name: 'Secret Inc' },
      { id: NEWCO, name: 'New Co' },
    ],
    v_project_summary: staffRows.map((r) => ({ ...r, contract_amount: 100, status: 'ongoing' })),
    // the case of SECRET is not public: pacc_public_status stays null
    projects: staffRows.map(({ pacc_case_status: _c, ...r }) => ({ ...r, pacc_public_status: null })),
    project_pacc_status: staffRows.filter((r) => r.pacc_case_status).map((r) => ({ project_id: r.id, case_status: r.pacc_case_status })),
    inactiveCompanies: [],
    // the public flag is shown only once reviewed: WATCH's Yellow is still under review
    v_public_projects: [
      { id: P_GOOD, contractor_id: GOOD, public_flag: 'green', pacc_public_status: null, name: 'Road' },
      { id: 'w1', contractor_id: WATCH, public_flag: 'green', pacc_public_status: null },
      { id: 'w2', contractor_id: WATCH, public_flag: null, pacc_public_status: null },
      { id: 's1', contractor_id: SECRET, public_flag: 'green', pacc_public_status: null },
    ],
    site_images: [],
  };
}

before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9';
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service';
  const { adminClient, anonClient } = await import('../config/supabase.js');
  adminClient.from = (t) => new Query(store, t, reads.admin);
  anonClient.from = (t) => new Query(store, t, reads.anon);
  Object.defineProperty(anonClient, 'storage', { configurable: true, value: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) } });
  Object.defineProperty(adminClient, 'storage', { configurable: true, value: { from: () => ({ createSignedUrls: async () => ({ data: [], error: null }) }) } });
  svc = await import('../services/contractorStanding.js');
  const api = (await import('../routes/index.js')).default;
  const { errorHandler } = await import('../middleware/errorHandler.js');
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = people[req.get('x-as')] ?? null;
    // Reads as the caller: a contractor reads its own company only while the company is active (RLS).
    const company = req.user?.role === 'contractor' ? req.user.profile.contractor_id : null;
    req.db = {
      from: (t) => {
        if (!company || t !== 'contractors') return new Query(store, t, reads.admin);
        const view = { ...store, contractors: store.contractors.filter((c) => c.id === company && !store.inactiveCompanies.includes(c.id)) };
        return new Query(view, t, reads.admin);
      },
    };
    next();
  });
  app.use('/api', api);
  app.use(errorHandler);
});
after(() => { console.error = consoleError; });
beforeEach(seed);

describe('computeStanding', () => {
  const f = (flag, case_status = null) => ({ flag, case_status });
  it('good: rated projects all Green and no open case; unrated projects are not counted', () => {
    const s = svc.computeStanding([f('green'), f('green'), f(null)]);
    assert.deepEqual(s, { standing: 'good', projects: 3, rated: 2, green: 2, yellow: 0, red: 0, open_cases: 0 });
  });
  it('watch: a Yellow project (no Red, no case) is not good standing', () => {
    assert.equal(svc.computeStanding([f('green'), f('yellow')]).standing, 'watch');
  });
  it('red: any Red project, or any open PACC case even when every flag is Green', () => {
    assert.equal(svc.computeStanding([f('green'), f('yellow'), f('red')]).standing, 'red');
    assert.equal(svc.computeStanding([f('green', 'under_investigation')]).standing, 'red');
    assert.equal(svc.computeStanding([f('green', 'case_filed')]).open_cases, 1);
    assert.equal(svc.computeStanding([f(null, 'case_filed')]).standing, 'red', 'a case counts on an unrated project');
  });
  it('closed cases do not count: the badge comes back once the case is closed', () => {
    assert.equal(svc.computeStanding([f('green', 'resolved'), f('green', 'dismissed')]).standing, 'good');
  });
  it('no_record: no project, or no rated project yet', () => {
    assert.equal(svc.computeStanding([]).standing, 'no_record');
    assert.equal(svc.computeStanding([f(null), f(undefined)]).standing, 'no_record');
    assert.equal(svc.computeStanding().standing, 'no_record');
  });
  it('groupStandings gives every requested id a standing, and ignores rows of other ids', () => {
    const m = svc.groupStandings([{ contractor_id: 'a', flag: 'green' }, { contractor_id: 'z', flag: 'red' }], ['a', 'b']);
    assert.deepEqual([...m.keys()], ['a', 'b']);
    assert.equal(m.get('a').standing, 'good');
    assert.equal(m.get('b').standing, 'no_record');
  });
  it('audienceFor: staff and PACC see the staff view, everyone else the public one', () => {
    for (const role of ['admin', 'dpwh_personnel', 'auditor', 'pacc']) assert.equal(svc.audienceFor({ role }), 'staff');
    for (const user of [{ role: 'contractor' }, null, undefined]) assert.equal(svc.audienceFor(user), 'public');
  });
});

describe('standingsFor: each audience is judged on what it may already see', () => {
  const ids = [GOOD, WATCH, SECRET, NEWCO];
  it('staff: current flags and every open PACC case (service role, projects + project_pacc_status)', async () => {
    const m = await svc.standingsFor('staff', ids);
    assert.deepEqual(ids.map((id) => m.get(id).standing), ['good', 'watch', 'red', 'no_record']);
    assert.equal(m.get(SECRET).open_cases, 1);
    assert.deepEqual(reads.admin.map((r) => r.table), ['projects', 'project_pacc_status']);
    assert.equal(reads.admin[0].cols, 'id, contractor_id, current_flag');
  });
  it('public: reviewed flags and published cases only (anon, v_public_projects): a confidential case stays hidden', async () => {
    const m = await svc.standingsFor('public', ids);
    assert.equal(m.get(SECRET).standing, 'good', 'the unpublished case is not revealed');
    assert.equal(m.get(WATCH).standing, 'good', 'a Yellow still under review is not public yet');
    assert.equal(reads.admin.length, 0, 'never the service role');
    assert.deepEqual(reads.anon.map((r) => r.table), ['v_public_projects']);
    assert.match(reads.anon[0].cols, /public_flag, pacc_public_status/);
  });
  it('a published case does count for the public', async () => {
    store.v_public_projects.find((p) => p.id === 's1').pacc_public_status = 'under_investigation';
    assert.equal((await svc.standingsFor('public', [SECRET])).get(SECRET).standing, 'red');
  });
  it('contractor (own company): its current flags, but only published cases', async () => {
    const m = await svc.standingsFor('contractor', [SECRET, WATCH]);
    assert.equal(m.get(SECRET).standing, 'good');
    assert.equal(m.get(WATCH).standing, 'watch', 'it sees its own unreviewed Yellow');
    assert.match(reads.admin[0].cols, /current_flag, pacc_public_status/);
    assert.doesNotMatch(reads.admin[0].cols, /pacc_case_status/);
  });
  it('ids are de-duplicated and blanks dropped; no ids reads nothing', async () => {
    const m = await svc.standingsFor('staff', [GOOD, GOOD, null, '']);
    assert.deepEqual([...m.keys()], [GOOD]);
    reads.admin.length = 0;
    assert.equal((await svc.standingsFor('staff', [])).size, 0);
    assert.equal(reads.admin.length, 0);
  });
  it('more than 100 contractors are read in chunks, and every id gets a standing', async () => {
    const many = Array.from({ length: 230 }, (_, i) => `c-${i}`);
    store.projects.push(...many.map((id, i) => ({ id: `p-${i}`, contractor_id: id, current_flag: i % 2 ? 'green' : 'red' })));
    store.project_pacc_status.push({ project_id: 'p-1', case_status: 'case_filed' });
    const m = await svc.standingsFor('staff', many);
    assert.equal(m.size, 230);
    assert.equal(m.get('c-1').standing, 'red', 'a case found in a later chunk of projects');
    assert.equal(m.get('c-3').standing, 'good');
    assert.equal(m.get('c-228').standing, 'red');
    assert.equal(reads.admin.filter((r) => r.table === 'projects').length, 3);
    assert.equal(reads.admin.filter((r) => r.table === 'project_pacc_status').length, 3);
  });
  it('an unknown audience is a programming error', async () => {
    await assert.rejects(() => svc.standingsFor('everyone', [GOOD]), /Unknown standing audience/);
  });
  it('tryStandingsFor: a failed read gives every id null (no badge) instead of an error', async () => {
    store.throwOn = ['projects'];
    console.error = () => {};
    const m = await svc.tryStandingsFor('staff', [GOOD, WATCH]);
    console.error = consoleError;
    assert.deepEqual([...m], [[GOOD, null], [WATCH, null]]);
  });
});

describe('endpoints', () => {
  it('GET /contractors: every contractor carries its staff standing', async () => {
    const res = await request(app).get('/api/contractors').set('x-as', 'personnel');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    const by = Object.fromEntries(res.body.data.map((c) => [c.id, c.standing.standing]));
    assert.deepEqual(by, { [GOOD]: 'good', [WATCH]: 'watch', [SECRET]: 'red', [NEWCO]: 'no_record' });
  });
  it('GET /contractors/:id: the standing next to the projects', async () => {
    const res = await request(app).get(`/api/contractors/${WATCH}`).set('x-as', 'personnel');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.standing.standing, 'watch');
    assert.equal(res.body.data.standing.yellow, 1);
  });
  it('GET /contractors/me/standing: a contractor account sees its company without the confidential case', async () => {
    const res = await request(app).get('/api/contractors/me/standing').set('x-as', 'secretRep');
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.standing, 'good');
    assert.equal(res.body.data.open_cases, 0);
    assert.equal(JSON.stringify(res.body).includes('under_investigation'), false);
  });
  it('GET /contractors/me/standing: an inactive company\'s account sees no standing (no_record), like every page', async () => {
    store.inactiveCompanies = [SECRET];
    const res = await request(app).get('/api/contractors/me/standing').set('x-as', 'secretRep');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.standing, 'no_record');
    assert.equal(res.body.data.projects, 0);
  });
  it('GET /contractors/:id does not send the flag or case columns it reads for the standing', async () => {
    const res = await request(app).get(`/api/contractors/${SECRET}`).set('x-as', 'personnel');
    assert.equal(res.body.data.standing.standing, 'red');
    assert.equal('pacc_case_status' in res.body.data.projects[0], false);
    assert.equal('current_flag' in res.body.data.projects[0], false);
  });
  it('GET /contractors/me/standing: an account without a company has no record', async () => {
    const res = await request(app).get('/api/contractors/me/standing').set('x-as', 'orphanRep');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.standing, 'no_record');
  });
  it('GET /contractors/me/standing is for contractor accounts only', async () => {
    assert.equal((await request(app).get('/api/contractors/me/standing').set('x-as', 'personnel')).status, 403);
    assert.equal((await request(app).get('/api/contractors/me/standing')).status, 401);
  });
  it('GET /public/projects/:id: the contractor standing from public data only', async () => {
    const res = await request(app).get(`/api/public/projects/${P_GOOD}`);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(res.body.data.contractor_standing.standing, 'good');
    assert.equal(reads.admin.length, 0, 'the public drawer never reads with the service role');
  });
  it('GET /public/projects/:id: no contractor yet → no standing', async () => {
    store.v_public_projects.push({ id: 'eeeeeeee-0000-4000-8000-000000000005', contractor_id: null, public_flag: null, pacc_public_status: null });
    const res = await request(app).get('/api/public/projects/eeeeeeee-0000-4000-8000-000000000005');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.contractor_standing, null);
  });
});
