/**
 * Duplicate clicks and weak network (2026-12-02, migration 055). The web app sends an `Idempotency-Key` with every
 * POST / PUT / PATCH / DELETE. For one user (or one anonymous IP) and one key:
 *   first arrival      the key is claimed ("in progress") and the handler runs;
 *   a 2xx answer       is kept for 24 h and replayed to any repeat (header Idempotent-Replayed: true), so a double
 *                      click, a retry after a lost answer or the offline photo queue resending never write twice;
 *   any other answer   releases the key, so a retry runs again;
 *   repeat while busy  409 "This request is already being processed".
 * Requests without a key, and GETs, are untouched. If the store fails, the request runs normally (fail open).
 */
import { adminClient } from '../config/supabase.js';
import { badRequest, conflict } from '../utils/httpError.js';

const MUTATIONS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const KEY_PATTERN = /^[A-Za-z0-9_-]{8,100}$/;
export const KEEP_MS = 24 * 60 * 60 * 1000;
export const BUSY_MESSAGE = 'This request is already being processed. Wait a moment and check before trying again.';

/** In-memory store (tests, or a single instance without the table). */
export function memoryStore() {
  const rows = new Map();
  const id = (scope, key) => `${scope}\u0000${key}`;
  return {
    async claim(scope, key) {
      const row = rows.get(id(scope, key));
      if (row && Date.now() - row.at < KEEP_MS) return row.status ? { state: 'done', status: row.status, body: row.body } : { state: 'in_progress' };
      rows.set(id(scope, key), { at: Date.now(), status: null, body: null });
      return { state: 'claimed' };
    },
    async save(scope, key, { status, body }) {
      const row = rows.get(id(scope, key));
      if (row) Object.assign(row, { status, body });
    },
    async release(scope, key) {
      rows.delete(id(scope, key));
    },
  };
}

/** Postgres store: table public.idempotency_keys (055), service role only. */
export function dbStore(db = adminClient) {
  const table = () => db.from('idempotency_keys');
  return {
    async claim(scope, key, meta) {
      const ins = await table().insert({ scope, key, method: meta.method, path: meta.path });
      if (!ins.error) return { state: 'claimed' };
      if (ins.error.code !== '23505') throw ins.error;
      const { data, error } = await table().select('status, body, created_at').eq('scope', scope).eq('key', key).maybeSingle();
      if (error) throw error;
      if (!data) return this.claim(scope, key, meta); // released in between
      if (Date.now() - new Date(data.created_at).getTime() >= KEEP_MS) {
        await table().delete().eq('scope', scope).eq('key', key);
        return this.claim(scope, key, meta);
      }
      return data.status ? { state: 'done', status: data.status, body: data.body } : { state: 'in_progress' };
    },
    async save(scope, key, { status, body }) {
      const { error } = await table().update({ status, body: body ?? null }).eq('scope', scope).eq('key', key);
      if (error) throw error;
    },
    async release(scope, key) {
      await table().delete().eq('scope', scope).eq('key', key);
    },
    /** Drop keys older than 24 h (called now and then). */
    async purge() {
      await table().delete().lt('created_at', new Date(Date.now() - KEEP_MS).toISOString());
    },
  };
}

const log = (what, err) => console.error(`[idempotency] ${what}:`, err?.message || err);

export function idempotency({ store = dbStore() } = {}) {
  let sincePurge = 0;
  return async function idempotencyMiddleware(req, res, next) {
    const key = req.get('Idempotency-Key');
    if (!key || !MUTATIONS.has(req.method)) return next();
    if (!KEY_PATTERN.test(key)) return next(badRequest('Invalid Idempotency-Key.'));
    const scope = req.user?.id ?? `anon:${req.ip}`;

    let claim;
    try {
      claim = await store.claim(scope, key, { method: req.method, path: req.originalUrl.slice(0, 300) });
      if (store.purge && ++sincePurge >= 200) {
        sincePurge = 0;
        store.purge().catch((e) => log('purge failed', e));
      }
    } catch (err) {
      log('store unavailable, running the request without it', err);
      return next();
    }
    if (claim.state === 'done') {
      res.set('Idempotent-Replayed', 'true');
      if (claim.status === 204 || claim.body == null) return res.status(claim.status).end();
      return res.status(claim.status).json(claim.body);
    }
    if (claim.state === 'in_progress') return next(conflict(BUSY_MESSAGE));

    let body;
    const json = res.json.bind(res);
    res.json = (payload) => {
      body = payload;
      return json(payload);
    };
    res.on('finish', () => {
      const ok = res.statusCode >= 200 && res.statusCode < 300;
      const done = ok ? store.save(scope, key, { status: res.statusCode, body }) : store.release(scope, key);
      done.catch((e) => log('could not record the answer', e));
    });
    return next();
  };
}
