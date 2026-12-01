// Duplicate clicks and weak network (2026-12-02): a repeated Idempotency-Key never writes twice.
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import http from 'node:http';
import { IN_PROGRESS_MS, KEEP_MS, idempotency, memoryStore } from '../middleware/idempotency.js';

let store;
let calls;
let app;
function build(storeImpl) {
  calls = 0;
  app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    req.user = req.get('x-user') ? { id: req.get('x-user') } : null;
    next();
  });
  app.use(idempotency({ store: storeImpl }));
  app.post('/things', async (req, res) => {
    calls += 1;
    if (req.body.fail) return res.status(400).json({ error: { message: 'bad' } });
    if (req.body.slow) await new Promise((r) => setTimeout(r, 150));
    res.status(201).json({ data: { n: calls } });
  });
  app.delete('/things/1', (_req, res) => {
    calls += 1;
    res.status(204).end();
  });
  app.get('/things', (_req, res) => res.json({ data: calls }));
}
beforeEach(() => {
  store = memoryStore();
  build(store);
});
const K = (k) => (k.length > 100 ? k : `test-key-${k}`); // real keys are UUIDs
const post = (body, key = 'k1', user = 'u1') => request(app).post('/things').set('x-user', user).set('Idempotency-Key', K(key)).send(body);

describe('idempotency middleware', () => {
  it('a repeated key replays the first answer and the handler runs once', async () => {
    const a = await post({});
    const b = await post({});
    assert.equal(a.status, 201);
    assert.equal(b.status, 201);
    assert.deepEqual(b.body, a.body);
    assert.equal(b.headers['idempotent-replayed'], 'true');
    assert.equal(calls, 1);
  });

  it('a 204 (delete) is replayed too', async () => {
    const del = () => request(app).delete('/things/1').set('x-user', 'u1').set('Idempotency-Key', K('d1'));
    assert.equal((await del()).status, 204);
    assert.equal((await del()).status, 204);
    assert.equal(calls, 1);
  });

  it('keys are per user', async () => {
    await post({}, 'same', 'u1');
    await post({}, 'same', 'u2');
    assert.equal(calls, 2);
  });

  it('an error answer is not kept: a retry runs again', async () => {
    assert.equal((await post({ fail: true }, 'e1')).status, 400);
    assert.equal((await post({}, 'e1')).status, 201);
    assert.equal(calls, 2);
  });

  it('a repeat while the first is still running gets 409, not a second write', async () => {
    const [a, b] = await Promise.all([post({ slow: true }, 's1'), new Promise((r) => setTimeout(r, 30)).then(() => post({ slow: true }, 's1'))]);
    assert.deepEqual([a.status, b.status].sort(), [201, 409]);
    assert.equal(calls, 1);
  });

  it('requests without a key, and GETs, are untouched', async () => {
    await request(app).post('/things').send({});
    await request(app).post('/things').send({});
    await request(app).get('/things').set('Idempotency-Key', K('g1'));
    assert.equal(calls, 2);
  });

  it('a store failure never blocks the request', async () => {
    build({ claim: async () => { throw new Error('db down'); }, save: async () => {}, release: async () => {} });
    assert.equal((await post({})).status, 201);
  });

  it('refuses a malformed key', async () => {
    assert.equal((await post({}, 'x'.repeat(300))).status, 400);
  });

  it('a client that disconnects before the answer does not leave the key stuck "in progress"', async () => {
    const server = app.listen(0);
    try {
      const { port } = server.address();
      const req = http.request({ port, method: 'POST', path: '/things', headers: { 'content-type': 'application/json', 'x-user': 'u1', 'Idempotency-Key': K('gone') } });
      req.on('error', () => {});
      req.end(JSON.stringify({ slow: true }));
      await new Promise((r) => setTimeout(r, 40));
      req.destroy(); // the weak connection drops while the write is still running
      await new Promise((r) => setTimeout(r, 250)); // the handler finishes and answers into the closed socket
      const retry = await post({}, 'gone');
      assert.equal(retry.status, 201);
      assert.equal(retry.headers['idempotent-replayed'], 'true');
      assert.equal(calls, 1);
    } finally {
      server.close();
    }
  });

  it('a key reused for a different request is refused (422), never answered with the other request\'s reply', async () => {
    assert.equal((await post({}, 'reuse')).status, 201);
    const other = await request(app).delete('/things/1').set('x-user', 'u1').set('Idempotency-Key', K('reuse'));
    assert.equal(other.status, 422);
    assert.equal(calls, 1);
  });
});

describe('memoryStore expiry', () => {
  it('a claim left "in progress" (server restarted mid-request) can be claimed again after IN_PROGRESS_MS', async () => {
    let t = 0;
    const s = memoryStore({ now: () => t });
    assert.equal((await s.claim('u', 'k')).state, 'claimed');
    t = IN_PROGRESS_MS - 1;
    assert.equal((await s.claim('u', 'k')).state, 'in_progress');
    t = IN_PROGRESS_MS;
    assert.equal((await s.claim('u', 'k')).state, 'claimed');
  });

  it('a finished answer is replayed for KEEP_MS, then the key is free', async () => {
    let t = 0;
    const s = memoryStore({ now: () => t });
    await s.claim('u', 'k');
    await s.save('u', 'k', { status: 201, body: { ok: true } });
    t = KEEP_MS - 1;
    assert.deepEqual(await s.claim('u', 'k'), { state: 'done', status: 201, body: { ok: true } });
    t = KEEP_MS;
    assert.equal((await s.claim('u', 'k')).state, 'claimed');
  });
});
