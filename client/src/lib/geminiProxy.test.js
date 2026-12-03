// The Vercel Function client/api/gemini-proxy.js (tests live here: every file in client/api is deployed as a function).
import { describe, expect, it } from 'vitest';
import { createHandler, sameSecret } from '../../api/gemini-proxy.js';

/** A minimal Vercel-style response object that records what the handler sent. */
function fakeRes() {
  const res = { statusCode: 200, headers: {}, body: undefined };
  res.status = (c) => ((res.statusCode = c), res);
  res.json = (b) => ((res.body = b), res);
  res.send = (b) => ((res.body = b), res);
  res.setHeader = (k, v) => ((res.headers[k.toLowerCase()] = v), res);
  return res;
}
const env = { GEMINI_PROXY_SECRET: 's3cret' };
const goodReq = (over = {}) => ({
  method: 'POST',
  headers: { 'x-proxy-secret': 's3cret', 'x-goog-api-key': 'k-123', ...(over.headers || {}) },
  body: over.body ?? { model: 'gemini-3.5-flash-lite', request: { contents: [] } },
});

describe('gemini-proxy', () => {
  it('forwards to Google and returns its answer unchanged', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      return { status: 200, headers: { get: () => 'application/json' }, text: async () => '{"candidates":[]}' };
    };
    const res = fakeRes();
    await createHandler({ fetchImpl, env })(goodReq(), res);
    expect(res.statusCode).toBe(200);
    expect(res.body).toBe('{"candidates":[]}');
    expect(calls[0].url).toBe('https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent');
    expect(calls[0].init.headers['x-goog-api-key']).toBe('k-123');
    expect(JSON.parse(calls[0].init.body)).toEqual({ contents: [] });
  });

  it("passes Google's own errors through", async () => {
    const fetchImpl = async () => ({ status: 429, headers: { get: () => 'application/json' }, text: async () => '{"error":{"code":429}}' });
    const res = fakeRes();
    await createHandler({ fetchImpl, env })(goodReq(), res);
    expect(res.statusCode).toBe(429);
    expect(res.body).toBe('{"error":{"code":429}}');
  });

  it('refuses a wrong secret, a missing key, a bad model or a GET, without calling Google', async () => {
    let called = false;
    const fetchImpl = async () => {
      called = true;
    };
    const h = createHandler({ fetchImpl, env });
    const cases = [
      [goodReq({ headers: { 'x-proxy-secret': 'nope' } }), 401],
      [goodReq({ headers: { 'x-goog-api-key': '' } }), 400],
      [goodReq({ body: { model: '../../evil', request: {} } }), 400],
      [goodReq({ body: { model: 'gemini-3.5-flash-lite' } }), 400],
      [{ ...goodReq(), method: 'GET' }, 405],
    ];
    for (const [req, code] of cases) {
      const res = fakeRes();
      await h(req, res);
      expect(res.statusCode).toBe(code);
      expect(res.body.error.message).toMatch(/^Gemini proxy: /);
    }
    expect(called).toBe(false);
  });

  it('is closed until the secret is set on Vercel', async () => {
    const res = fakeRes();
    await createHandler({ env: {} })(goodReq(), res);
    expect(res.statusCode).toBe(503);
  });

  it('answers 502 when Google cannot be reached', async () => {
    const res = fakeRes();
    await createHandler({ fetchImpl: async () => { throw new Error('down'); }, env })(goodReq(), res);
    expect(res.statusCode).toBe(502);
  });

  it('compares secrets of any length', () => {
    expect(sameSecret('abc', 'abc')).toBe(true);
    expect(sameSecret('abc', 'abcd')).toBe(false);
    expect(sameSecret('', 'abc')).toBe(false);
  });
});
