// Client mistakes answer 4xx, never a logged 500.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import express from 'express';
import request from 'supertest';
import { errorHandler } from '../middleware/errorHandler.js';
import { HttpError, unwrap } from '../utils/httpError.js';

function app() {
  const a = express();
  a.use(express.json({ limit: '1kb' }));
  a.post('/x', (_req, res) => res.json({ ok: true }));
  a.use(errorHandler);
  return a;
}

describe('errorHandler', () => {
  it('a JSON body over the limit is 413, not 500', async () => {
    const res = await request(app()).post('/x').set('content-type', 'application/json').send(JSON.stringify({ s: 'x'.repeat(5000) }));
    assert.equal(res.status, 413);
    assert.match(res.body.error.message, /too large/);
  });

  it('malformed JSON is still 400', async () => {
    const res = await request(app()).post('/x').set('content-type', 'application/json').send('{"a":');
    assert.equal(res.status, 400);
  });

  it('an unsupported charset keeps its 415', async () => {
    const res = await request(app()).post('/x').set('content-type', 'application/json; charset=klingon').send('{}');
    assert.equal(res.status, 415);
  });
});

describe('unwrap', () => {
  it('maps invalid input syntax (22P02) to 400', () => {
    assert.throws(
      () => unwrap({ data: null, error: { code: '22P02', message: 'invalid input syntax for type uuid: "abc"' } }),
      (e) => e instanceof HttpError && e.status === 400 && !/uuid/.test(e.message),
    );
  });
});

describe('searchTerm', async () => {
  const { searchTerm } = await import('../utils/search.js');
  it('strips the characters that end, nest or quote a PostgREST or() filter, and wildcards', () => {
    assert.equal(searchTerm('a,b(c)d%e*f"g\\h'), 'a b c d e f g h');
  });
  it('collapses spaces, trims and caps the length', () => {
    assert.equal(searchTerm('  road   repair  '), 'road repair');
    assert.equal(searchTerm('x'.repeat(200)).length, 80);
  });
  it('treats empty and missing values as no search', () => {
    assert.equal(searchTerm(undefined), '');
    assert.equal(searchTerm(null), '');
    assert.equal(searchTerm(' ,() '), '');
  });
});
