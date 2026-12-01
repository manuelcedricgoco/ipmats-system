import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./supabaseClient.js', () => ({
  supabase: { auth: { getSession: vi.fn(async () => ({ data: { session: { access_token: 'signed-in-token' } } })) } },
}));

const { api } = await import('./api.js');
const { supabase } = await import('./supabaseClient.js');

const ok = () => new Response(JSON.stringify({ data: { tracking_code: 'K7Q4M-2XDPA' } }), { status: 201, headers: { 'content-type': 'application/json' } });

describe('api request headers', () => {
  let fetchMock;
  beforeEach(() => {
    fetchMock = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetchMock);
    supabase.auth.getSession.mockClear();
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the sign-in token by default', async () => {
    await api.get('/projects');
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer signed-in-token');
  });

  it('anonymous: true sends no Authorization header and does not read the session, even when signed in', async () => {
    const body = new FormData();
    body.append('category', 'other');
    await api.post('/public/projects/abc/reports', body, { anonymous: true });
    await api.post('/public/reports/status', { code: 'K7Q4M-2XDPA' }, { anonymous: true });
    for (const [, init] of fetchMock.mock.calls) {
      expect(Object.keys(init.headers).map((k) => k.toLowerCase())).not.toContain('authorization');
    }
    expect(supabase.auth.getSession).not.toHaveBeenCalled();
  });

  it('anonymous requests still return the parsed body', async () => {
    const res = await api.post('/public/reports/status', { code: 'K7Q4M-2XDPA' }, { anonymous: true });
    expect(res).toEqual({ data: { tracking_code: 'K7Q4M-2XDPA' } });
  });

  it('a JSON body is sent as JSON and the URL stays as given', async () => {
    await api.post('/public/reports/status', { code: 'K7Q4M-2XDPA' }, { anonymous: true });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('/api/public/reports/status');
    expect(init.method).toBe('POST');
    expect(init.headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(init.body)).toEqual({ code: 'K7Q4M-2XDPA' });
  });
});

describe('duplicate clicks and weak network (2026-12-02)', () => {
  let fetchMock;
  afterEach(() => vi.unstubAllGlobals());
  const key = (call) => call[1].headers['Idempotency-Key'];

  it('every write carries an Idempotency-Key; reads and anonymous requests do not', async () => {
    fetchMock = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetchMock);
    await api.post('/projects', { name: 'Road' });
    await api.get('/projects');
    await api.post('/public/reports/status', { code: 'X' }, { anonymous: true });
    expect(key(fetchMock.mock.calls[0])).toMatch(/^[0-9a-f-]{36}$/);
    expect(key(fetchMock.mock.calls[1])).toBeUndefined();
    expect(key(fetchMock.mock.calls[2])).toBeUndefined();
  });

  it('a second identical click while the first is in flight is not sent again', async () => {
    let release;
    fetchMock = vi.fn(() => new Promise((r) => { release = () => r(ok()); }));
    vi.stubGlobal('fetch', fetchMock);
    const a = api.post('/finance/x', { amount: 5 });
    const b = api.post('/finance/x', { amount: 5 });
    await Promise.resolve();
    await new Promise((r) => setTimeout(r, 0));
    release();
    const [ra, rb] = await Promise.all([a, b]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(rb).toEqual(ra);
  });

  it('after a network failure the retry reuses the same key; after a success the next identical request gets a new one', async () => {
    fetchMock = vi.fn().mockRejectedValueOnce(new TypeError('Failed to fetch')).mockImplementation(async () => ok());
    vi.stubGlobal('fetch', fetchMock);
    const err = await api.post('/records', { amount: 7 }).catch((e) => e);
    expect(err.status).toBe(0);
    expect(err.idempotencyKey).toBe(key(fetchMock.mock.calls[0]));
    await api.post('/records', { amount: 7 });
    expect(key(fetchMock.mock.calls[1])).toBe(key(fetchMock.mock.calls[0]));
    await api.post('/records', { amount: 7 });
    expect(key(fetchMock.mock.calls[2])).not.toBe(key(fetchMock.mock.calls[0]));
  });

  it('an explicit key (the offline photo queue) is used as given', async () => {
    fetchMock = vi.fn(async () => ok());
    vi.stubGlobal('fetch', fetchMock);
    await api.post('/projects/p/images', new FormData(), { idempotencyKey: 'queued-photo-key-0001' });
    expect(key(fetchMock.mock.calls[0])).toBe('queued-photo-key-0001');
  });
});
