import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

process.env.SUPABASE_URL = 'http://127.0.0.1:9';
process.env.SUPABASE_ANON_KEY = 'test-anon';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'citizen-report-status-test-key';

let adminClient;
let reportStatus;
let hashTrackingCode;
let originalFrom;
let report;

before(async () => {
  ({ adminClient } = await import('../config/supabase.js'));
  ({ reportStatus } = await import('../controllers/citizenReportsController.js'));
  ({ hashTrackingCode } = await import('../services/citizenReports.js'));
  originalFrom = Object.getOwnPropertyDescriptor(adminClient, 'from');
  adminClient.from = (table) => ({
    select(columns) {
      assert.equal(table, 'citizen_reports');
      assert.equal(columns, 'status, outcome, submitted_on');
      return this;
    },
    eq(column, hash) {
      assert.equal(column, 'tracking_hash');
      assert.equal(hash, hashTrackingCode('K7Q4M2XDPA', process.env.SUPABASE_SERVICE_ROLE_KEY));
      return this;
    },
    async maybeSingle() {
      return { data: report, error: null };
    },
  });
});

after(() => {
  if (originalFrom) Object.defineProperty(adminClient, 'from', originalFrom);
  else delete adminClient.from;
});

async function lookup() {
  const res = {
    headers: {},
    set(name, value) {
      this.headers[name] = value;
      return this;
    },
    json(body) {
      this.body = body;
    },
  };
  await reportStatus({ body: { code: 'K7Q4M2XDPA' } }, res);
  return res;
}

describe('public citizen report status outcome', () => {
  it('returns each saved outcome for a closed report', async () => {
    for (const outcome of ['valid', 'invalid', 'duplicate']) {
      report = { status: 'closed', outcome, submitted_on: '2026-11-30' };
      const res = await lookup();
      assert.deepEqual(res.body.data, { status: 'Closed', outcome, submitted_on: '2026-11-30' });
      assert.equal(res.headers['Cache-Control'], 'no-store');
    }
  });

  it('does not disclose an outcome before the report is closed', async () => {
    report = { status: 'under_review', outcome: 'valid', submitted_on: '2026-11-30' };
    const res = await lookup();
    assert.deepEqual(res.body.data, { status: 'Under review', outcome: null, submitted_on: '2026-11-30' });
  });
});
