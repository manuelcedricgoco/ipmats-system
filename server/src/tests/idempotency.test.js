// Duplicate clicks and weak network (2026-12-02): a repeated Idempotency-Key never writes twice.
import assert from 'node:assert/strict';
import { beforeEach, describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import { idempotency, memoryStore } from '../middleware/idempotency.js';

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
});
