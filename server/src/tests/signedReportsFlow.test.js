// Wet-signed reports (050): the endpoints end to end, with an in-memory stand-in for the database and
// Storage. Download for signing (ref no. + stored original), upload a scan, the Auditor accepts or
// returns it, the uploader withdraws a waiting scan.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { before, beforeEach, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import sharp from 'sharp';

const P1 = '11111111-0000-4000-8000-000000000001';
const P2 = '22222222-0000-4000-8000-000000000002';
const C1 = '33333333-0000-4000-8000-000000000003';
const MISSING = '99999999-0000-4000-8000-000000000009';
const PDF = Buffer.from('%PDF-1.7\n signed scan');
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
const NOT_A_PDF = Buffer.from('hello, I am a text file');

const people = {
  personnel: { id: 'per-id', email: 'per@x', role: 'dpwh_personnel', profile: { approval_status: 'approved', full_name: 'Pia Personnel', position: 'Engineer II' } },
  personnel2: { id: 'per2-id', email: 'per2@x', role: 'dpwh_personnel', profile: { approval_status: 'approved', full_name: 'Paolo Personnel' } },
  auditor: { id: 'aud-id', email: 'aud@x', role: 'auditor', profile: { approval_status: 'approved', full_name: 'Ana Auditor', position: 'Auditor III' } },
  auditor2: { id: 'aud2-id', email: 'aud2@x', role: 'auditor', profile: { approval_status: 'approved', full_name: 'Ben Auditor' } },
  admin: { id: 'adm-id', email: 'adm@x', role: 'admin', profile: { approval_status: 'approved', full_name: 'Al Admin' } },
  pacc: { id: 'pacc-id', email: 'pacc@x', role: 'pacc', profile: { approval_status: 'approved', full_name: 'Paz PACC' } },
};

let seq = 0;
class Query {
  constructor(store, table) {
    this.store = store;
    this.table = table;
    this.filters = [];
    this.op = 'select';
  }
  select() { return this; }
  order() { return this; }
  range() { return this; }
  limit() { return this; }
  or() { return this; }
  eq(c, v) { this.filters.push((r) => r[c] === v); return this; }
  neq(c, v) { this.filters.push((r) => r[c] !== v); return this; }
  in(c, vs) { this.filters.push((r) => vs.includes(r[c])); return this; }
  insert(row) { this.op = 'insert'; this.payload = row; return this; }
  update(patch) { this.op = 'update'; this.payload = patch; return this; }
  delete() { this.op = 'delete'; return this; }
  run() {
    const rows = (this.store[this.table] ??= []);
    if (this.op === 'insert') {
      const now = new Date(Date.now() + rows.length).toISOString(); // newer rows sort later
      const extra = this.table === 'report_signings'
        ? { ref_no: `${this.payload.report_type === 'moa' ? 'MOA' : 'RPT'}-2026-${String(++seq).padStart(6, '0')}`, filters: {} } // as the default + trigger (052)
        : { status: 'submitted', review_note: null, reviewed_by: null, reviewed_at: null };
      const row = { id: randomUUID(), created_at: now, ...extra, ...this.payload };
      rows.push(row);
      return [{ ...row }];
    }
    const hit = rows.filter((r) => this.filters.every((f) => f(r)));
    if (this.op === 'update') hit.forEach((r) => Object.assign(r, this.payload));
    if (this.op === 'delete') {
      this.store[this.table] = rows.filter((r) => !hit.includes(r));
      if (this.table === 'report_signings') {
        const ids = new Set(hit.map((r) => r.id));
        this.store.report_signed_copies = (this.store.report_signed_copies || []).filter((c) => !ids.has(c.signing_id));
      }
    }
    return hit.map((r) => ({ ...r }));
  }
  then(ok, fail) { return Promise.resolve({ data: this.run(), error: null }).then(ok, fail); }
  async maybeSingle() { return { data: this.run()[0] ?? null, error: null }; }
  async single() { const d = this.run(); return d.length === 1 ? { data: d[0], error: null } : { data: null, error: { code: 'PGRST116', message: 'not one row' } }; }
}

let store;
let JPG;
before(async () => {
  JPG = await sharp({ create: { width: 600, height: 800, channels: 3, background: { r: 250, g: 250, b: 250 } } }).jpeg().toBuffer();
});
let files;
let app;
let rateLimitKey;
let uploadLimiter;
let reportLimiter;

const summary = { id: P1, project_code: '26OM0001', name: 'Road One', project_type: 'road', municipality_name: 'Mamburao', status: 'ongoing', current_flag: 'red', flag_review_status: 'pending', overall_progress: 10, planned_progress: 30, contract_amount: 1000, revised_contract_amount: 1000, total_disbursed: 100, approved_budget: 1000 };

function seed() {
  store = {
    projects: [{ id: P1, project_code: '26OM0001', name: 'Road One' }, { id: P2, project_code: '26OM0002', name: 'Bridge Two' }],
    v_project_summary: [{ ...summary, contractor_id: C1, contractor_name: 'Mindoro Builders Corp.', agency_name: 'Occidental Mindoro DEO', notice_to_proceed: '2026-03-02', duration_days: 180 }, { ...summary, id: P2, project_code: '26OM0002', name: 'Bridge Two', contractor_id: null }],
    contractors: [{ id: C1, name: 'Mindoro Builders Corp.', pcab_license_no: '12345', address: 'Mamburao' }],
    financial_records: [],
    finance_receipts: [],
    profiles: Object.values(people).map((p) => ({ id: p.id, full_name: p.profile.full_name, role: p.role })),
    activity_logs: [],
    report_signings: [],
    report_signed_copies: [],
  };
  files = { stored: new Map(), removed: [], failUpload: false };
}

before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9';
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service';
  ({ rateLimitKey, uploadLimiter, reportLimiter } = await import('../middleware/rateLimits.js'));
  const { adminClient, anonClient } = await import('../config/supabase.js');
  const fake = (client) => {
    client.from = (table) => new Query(store, table);
    Object.defineProperty(client, 'storage', {
      configurable: true,
      value: {
        from: (bucket) => ({
          upload: async (path, buf, opts) => {
            if (files.failUpload) return { data: null, error: { message: 'storage down' } };
            files.stored.set(`${bucket}:${path}`, { buf: Buffer.from(buf), contentType: opts.contentType });
            return { data: { path }, error: null };
          },
          download: async (path) => {
            const f = files.stored.get(`${bucket}:${path}`);
            return f ? { data: new Blob([f.buf]), error: null } : { data: null, error: { message: 'not found' } };
          },
          remove: async (paths) => {
            for (const p of paths) {
              files.removed.push(`${bucket}:${p}`);
              files.stored.delete(`${bucket}:${p}`);
            }
            return { data: [], error: null };
          },
          createSignedUrls: async (paths, ttl) => ({ data: paths.map((p) => ({ path: p, signedUrl: `https://signed/${bucket}/${p}?ttl=${ttl}` })), error: null }),
        }),
      },
    });
  };
  fake(adminClient);
  fake(anonClient);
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
beforeEach(() => {
  seed();
  for (const person of Object.values(people)) {
    uploadLimiter.resetKey(rateLimitKey({ user: person }));
    reportLimiter.resetKey(rateLimitKey({ user: person }));
  }
});

const as = (who) => ({
  create: (body) => request(app).post('/api/reports/signings').set('x-as', who).send(body),
  list: (query = {}) => request(app).get('/api/reports/signings').query(query).set('x-as', who),
  original: (id) => request(app).get(`/api/reports/signings/${id}/original.pdf`).set('x-as', who).buffer(true).parse((res, cb) => {
    const parts = [];
    res.on('data', (c) => parts.push(c));
    res.on('end', () => cb(null, Buffer.concat(parts)));
  }),
  upload: (id, file = PDF, name = 'signed.pdf', type = 'application/pdf') =>
    request(app).post(`/api/reports/signings/${id}/copies`).set('x-as', who).attach('file', file, { filename: name, contentType: type }),
  accept: (copyId) => request(app).post(`/api/reports/signed-copies/${copyId}/accept`).set('x-as', who).send({}),
  return: (copyId, note) => request(app).post(`/api/reports/signed-copies/${copyId}/return`).set('x-as', who).send({ note }),
  withdraw: (copyId) => request(app).delete(`/api/reports/signed-copies/${copyId}`).set('x-as', who),
});

async function newSigning(body = { report_type: 'financial' }) {
  const res = await as('personnel').create(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}
async function newCopy(signing) {
  const res = await as('personnel').upload(signing.id);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body.data;
}

describe('download for signing', () => {
  it('DPWH Personnel get a ref no. for each report type; the original PDF is stored and logged', async () => {
    for (const body of [{ report_type: 'flagged', filters: { flag: 'all' } }, { report_type: 'financial' }, { report_type: 'project_audit', project_id: P1 }]) {
      const s = await newSigning(body);
      assert.match(s.ref_no, /^RPT-2026-\d{6}$/);
      assert.equal(s.status, 'awaiting_upload');
      assert.equal(s.report_type, body.report_type);
      assert.equal(s.can_upload, true);
      assert.deepEqual(s.copies, []);
      const original = files.stored.get(`signed-reports:${s.id}/original.pdf`);
      assert.ok(original, 'original stored');
      assert.equal(original.contentType, 'application/pdf');
      assert.equal(original.buf.subarray(0, 4).toString(), '%PDF');
      assert.ok(store.activity_logs.some((l) => l.action === 'report.signing_create' && l.summary.includes(s.ref_no)));
    }
    assert.equal(store.report_signings.find((r) => r.report_type === 'project_audit').project_id, P1);
    assert.equal(store.report_signings.find((r) => r.report_type === 'flagged').filter_text, 'Flag: All flags');
  });

  it('the Auditor, the Admin and PACC cannot download for signing', async () => {
    for (const who of ['auditor', 'admin', 'pacc']) {
      const res = await as(who).create({ report_type: 'financial' });
      assert.equal(res.status, 403, who);
    }
    assert.equal(store.report_signings.length, 0);
  });

  it('the audit report needs a project; the other reports take none', async () => {
    assert.equal((await as('personnel').create({ report_type: 'project_audit' })).status, 400);
    assert.equal((await as('personnel').create({ report_type: 'financial', project_id: P1 })).status, 400);
    assert.equal((await as('personnel').create({ report_type: 'bidding' })).status, 400);
    assert.equal(store.report_signings.length, 0);
  });

  it('DPWH Personnel generate a project MOA with its own MOA- ref no.; the original is stored and logged', async () => {
    const s = await newSigning({ report_type: 'moa', project_id: P1 });
    assert.match(s.ref_no, /^MOA-2026-\d{6}$/);
    assert.equal(s.report_label, 'Memorandum of Agreement');
    assert.equal(s.project_code, '26OM0001');
    assert.equal(s.status, 'awaiting_upload');
    assert.equal(files.stored.get(`signed-reports:${s.id}/original.pdf`).buf.subarray(0, 4).toString(), '%PDF');
    assert.ok(store.activity_logs.some((l) => l.action === 'report.signing_create' && l.summary.includes('Memorandum of Agreement of 26OM0001')));
  });

  it('a MOA needs a project with a contractor, and takes no filters', async () => {
    assert.equal((await as('personnel').create({ report_type: 'moa' })).status, 400);
    assert.equal((await as('personnel').create({ report_type: 'moa', project_id: P1, filters: { flag: 'all' } })).status, 400);
    const res = await as('personnel').create({ report_type: 'moa', project_id: P2 });
    assert.equal(res.status, 400);
    assert.equal(res.body.error.message, 'Assign a contractor to this project before generating its MOA.');
    assert.equal((await as('personnel').create({ report_type: 'moa', project_id: MISSING })).status, 404);
    assert.equal((await as('auditor').create({ report_type: 'moa', project_id: P1 })).status, 403);
    assert.equal(store.report_signings.length, 0);
  });

  it('a new MOA waits while one is submitted or accepted, but not after a return', async () => {
    const first = await newSigning({ report_type: 'moa', project_id: P1 });
    assert.equal((await as('personnel').create({ report_type: 'moa', project_id: P1 })).status, 201, 'awaiting upload does not block');
    const copy = await newCopy(first);
    const blocked = await as('personnel').create({ report_type: 'moa', project_id: P1 });
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.message, 'This project already has a MOA waiting for review or accepted.');
    assert.equal((await as('auditor').return(copy.id, 'The witness lines are not signed.')).status, 200);
    assert.equal((await as('personnel').create({ report_type: 'moa', project_id: P1 })).status, 201);
    const again = await newSigning({ report_type: 'moa', project_id: P1 });
    assert.equal((await as('auditor').accept((await newCopy(again)).id)).status, 200);
    assert.equal((await as('personnel').create({ report_type: 'moa', project_id: P1 })).status, 409);
    assert.equal((await as('personnel').create({ report_type: 'project_audit', project_id: P1 })).status, 201, 'reports are not affected');
  });

  it('two MOAs generated before any upload: only one signed copy can wait or be accepted at a time', async () => {
    const a = await newSigning({ report_type: 'moa', project_id: P1 });
    const b = await newSigning({ report_type: 'moa', project_id: P1 });
    const copyA = await newCopy(a);
    const blocked = await as('personnel').upload(b.id);
    assert.equal(blocked.status, 409);
    assert.equal(blocked.body.error.message, 'This project already has a MOA waiting for review or accepted.');
    assert.equal((await as('auditor').accept(copyA.id)).status, 200);
    assert.equal((await as('personnel').upload(b.id)).status, 409, 'not after A is accepted either');
    assert.equal(store.report_signed_copies.filter((c) => c.signing_id === b.id).length, 0);
  });

  it('reports filtered by municipality, barangay or office can be downloaded for signing (number ids)', async () => {
    for (const body of [
      { report_type: 'flagged', filters: { municipality_id: '3', barangay_id: 12 } },
      { report_type: 'financial', filters: { agency_id: '1', contractor_id: C1 } },
    ]) {
      const res = await as('personnel').create(body);
      assert.equal(res.status, 201, JSON.stringify(res.body));
    }
    assert.equal((await as('personnel').create({ report_type: 'financial', filters: { municipality_id: 'abc' } })).status, 400);
  });

  it('an unknown project is 404 and leaves no row', async () => {
    const res = await as('personnel').create({ report_type: 'project_audit', project_id: MISSING });
    assert.equal(res.status, 404);
    assert.equal(store.report_signings.length, 0);
  });

  it('a failed upload of the original leaves no row', async () => {
    files.failUpload = true;
    const res = await as('personnel').create({ report_type: 'financial' });
    assert.ok(res.status >= 500, `status ${res.status}`);
    assert.equal(store.report_signings.length, 0);
  });

  it('staff can open the stored original; PACC cannot', async () => {
    const s = await newSigning();
    const res = await as('auditor').original(s.id);
    assert.equal(res.status, 200);
    assert.equal(res.headers['content-type'], 'application/pdf');
    assert.match(res.headers['content-disposition'], new RegExp(`${s.ref_no}\\.pdf`));
    assert.equal(res.body.subarray(0, 4).toString(), '%PDF');
    assert.equal((await as('pacc').original(s.id)).status, 403);
  });
});

describe('listing signed copies', () => {
  it('staff see every signing, newest first, with links and their own permissions; PACC cannot', async () => {
    const a = await newSigning({ report_type: 'financial' });
    const b = await newSigning({ report_type: 'project_audit', project_id: P1 });
    await newCopy(b);
    for (const who of ['personnel', 'auditor', 'admin']) {
      const res = await as(who).list();
      assert.equal(res.status, 200, who);
      assert.deepEqual(res.body.data.map((s) => s.ref_no), [b.ref_no, a.ref_no]);
    }
    const [first] = (await as('auditor').list()).body.data;
    assert.equal(first.status, 'submitted');
    assert.equal(first.project_code, '26OM0001');
    assert.equal(first.report_label, 'Project audit report');
    assert.equal(first.generated_by_name, 'Pia Personnel');
    assert.equal(first.copies[0].can_review, true);
    assert.equal(first.can_upload, false);
    assert.match(first.copies[0].url, /^https:\/\/signed\/signed-reports\//);
    assert.equal(first.copies[0].storage_path, undefined, 'no storage path to the browser');
    assert.equal((await as('pacc').list()).status, 403);
  });

  it('filters by status, report type and project', async () => {
    const a = await newSigning({ report_type: 'financial' });
    const b = await newSigning({ report_type: 'project_audit', project_id: P1 });
    await newCopy(b);
    assert.deepEqual((await as('auditor').list({ status: 'awaiting_upload' })).body.data.map((s) => s.id), [a.id]);
    assert.deepEqual((await as('auditor').list({ status: 'submitted' })).body.data.map((s) => s.id), [b.id]);
    assert.deepEqual((await as('auditor').list({ report_type: 'financial' })).body.data.map((s) => s.id), [a.id]);
    assert.deepEqual((await as('auditor').list({ project_id: P1 })).body.data.map((s) => s.id), [b.id]);
    assert.equal((await as('auditor').list({ status: 'lost' })).status, 400);
  });
});

describe('uploading the signed scan', () => {
  it('the Personnel who downloaded it uploads a PDF or image; it waits for the Auditor', async () => {
    const s = await newSigning();
    const c = await newCopy(s);
    assert.equal(c.status, 'submitted');
    const row = store.report_signed_copies[0];
    assert.match(row.storage_path, new RegExp(`^${s.id}/[0-9a-f-]+\\.pdf$`));
    assert.equal(row.uploaded_by, 'per-id');
    assert.ok(files.stored.has(`signed-reports:${row.storage_path}`));
    assert.ok(store.activity_logs.some((l) => l.action === 'report.signed_copy_upload' && l.summary.includes(s.ref_no)));

    const s2 = await newSigning();
    const res = await as('personnel').upload(s2.id, PNG, 'scan.png', 'image/png');
    assert.equal(res.status, 201);
    assert.equal(res.body.data.mime_type, 'image/png');
  });

  it('another Personnel, the Auditor or the Admin cannot upload it', async () => {
    const s = await newSigning();
    for (const who of ['personnel2', 'auditor', 'admin']) assert.equal((await as(who).upload(s.id)).status, 403, who);
    assert.equal(store.report_signed_copies.length, 0);
  });

  it('a second scan waits until the first is returned', async () => {
    const s = await newSigning();
    await newCopy(s);
    const res = await as('personnel').upload(s.id);
    assert.equal(res.status, 409);
    assert.equal(store.report_signed_copies.length, 1);
  });

  it('page photos taken with the camera are stored as one PDF', async () => {
    const s = await newSigning({ report_type: 'moa', project_id: P1 });
    const res = await request(app).post(`/api/reports/signings/${s.id}/copies`).set('x-as', 'personnel')
      .attach('pages', JPG, { filename: 'page1.jpg', contentType: 'image/jpeg' })
      .attach('pages', JPG, { filename: 'page2.jpg', contentType: 'image/jpeg' });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    assert.equal(res.body.data.mime_type, 'application/pdf');
    assert.equal(res.body.data.file_name, `${s.ref_no}-photos.pdf`);
    const row = store.report_signed_copies[0];
    assert.match(row.storage_path, /\.pdf$/);
    const stored = files.stored.get(`signed-reports:${row.storage_path}`);
    assert.equal(stored.contentType, 'application/pdf');
    assert.equal((stored.buf.toString('latin1').match(/\/Type \/Page\b/g) || []).length, 2);
  });

  it('page photos: at most 10, never mixed with a file, and every one must be an image', async () => {
    const s = await newSigning();
    const many = request(app).post(`/api/reports/signings/${s.id}/copies`).set('x-as', 'personnel');
    for (let i = 0; i < 11; i += 1) many.attach('pages', JPG, { filename: `p${i}.jpg`, contentType: 'image/jpeg' });
    const tooMany = await many;
    assert.equal(tooMany.status, 400);
    assert.equal(tooMany.body.error.message, 'Attach at most 10 page photos.');
    const both = await request(app).post(`/api/reports/signings/${s.id}/copies`).set('x-as', 'personnel')
      .attach('file', PDF, { filename: 'a.pdf', contentType: 'application/pdf' })
      .attach('pages', JPG, { filename: 'p.jpg', contentType: 'image/jpeg' });
    assert.equal(both.status, 400);
    assert.equal(both.body.error.message, 'Send either one file or the page photos, not both.');
    const bad = await request(app).post(`/api/reports/signings/${s.id}/copies`).set('x-as', 'personnel')
      .attach('pages', NOT_A_PDF, { filename: 'p.jpg', contentType: 'image/jpeg' });
    assert.equal(bad.status, 400);
    assert.equal(store.report_signed_copies.length, 0);
  });

  it('a file whose bytes are not a PDF or image is refused and nothing is stored', async () => {
    const s = await newSigning();
    const res = await as('personnel').upload(s.id, NOT_A_PDF, 'scan.pdf', 'application/pdf');
    assert.equal(res.status, 400);
    assert.equal(res.body.error.message, 'Attach a PDF, JPEG, PNG or WebP file.');
    assert.equal(store.report_signed_copies.length, 0);
    assert.equal([...files.stored.keys()].filter((k) => !k.endsWith('original.pdf')).length, 0);
  });

  it('a missing file is 400; an unknown signing is 404', async () => {
    const s = await newSigning();
    assert.equal((await request(app).post(`/api/reports/signings/${s.id}/copies`).set('x-as', 'personnel')).status, 400);
    assert.equal((await as('personnel').upload(MISSING)).status, 404);
  });
});

describe('the Auditor reviews', () => {
  it('accepts a submitted scan; an accepted one is final', async () => {
    const s = await newSigning();
    const c = await newCopy(s);
    const res = await as('auditor').accept(c.id);
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'accepted');
    assert.equal(store.report_signed_copies[0].reviewed_by, 'aud-id');
    assert.equal((await as('auditor').return(c.id, 'Wrong page signed')).status, 409);
    assert.equal((await as('personnel').upload(s.id)).status, 409);
    assert.equal((await as('personnel').withdraw(c.id)).status, 409);
    assert.ok(store.activity_logs.some((l) => l.action === 'report.signed_copy_accept' && l.summary.includes(s.ref_no)));
  });

  it('returns with a reason; the Personnel uploads again and the history keeps both', async () => {
    const s = await newSigning();
    const c = await newCopy(s);
    assert.equal((await as('auditor').return(c.id, 'no')).status, 400);
    const res = await as('auditor').return(c.id, 'Approved by is not signed');
    assert.equal(res.status, 200);
    assert.equal(res.body.data.status, 'returned');
    assert.equal(res.body.data.review_note, 'Approved by is not signed');
    await newCopy(s);
    const [listed] = (await as('personnel').list()).body.data;
    assert.equal(listed.status, 'submitted');
    assert.deepEqual(listed.copies.map((x) => x.status), ['submitted', 'returned']);
  });

  it('only the Auditor decides', async () => {
    const s = await newSigning();
    const c = await newCopy(s);
    for (const who of ['personnel', 'admin', 'pacc']) assert.equal((await as(who).accept(c.id)).status, 403, who);
    // the role is checked before the reason, so a non-Auditor never gets a "give a reason" error
    const res = await as('personnel').return(c.id, '');
    assert.equal(res.status, 403);
    assert.equal(res.body.error.message, 'Only the Auditor can accept or return signed copies.');
    assert.equal(store.report_signed_copies[0].status, 'submitted');
  });

  it('two Auditors at once: one decision wins, the other gets 409', async () => {
    const s = await newSigning();
    const c = await newCopy(s);
    const [a, b] = await Promise.all([as('auditor').accept(c.id), as('auditor2').return(c.id, 'Missing signature')]);
    assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  });
});

describe('withdrawing a scan', () => {
  it('the uploader withdraws a waiting scan; the file is removed and a new one can be uploaded', async () => {
    const s = await newSigning();
    const c = await newCopy(s);
    const path = store.report_signed_copies[0].storage_path;
    assert.equal((await as('personnel2').withdraw(c.id)).status, 403);
    assert.equal((await as('personnel').withdraw(c.id)).status, 204);
    assert.equal(store.report_signed_copies.length, 0);
    assert.ok(files.removed.includes(`signed-reports:${path}`));
    await newCopy(s);
  });
});
