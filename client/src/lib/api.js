/**
 * Thin fetch wrapper for the InfraWatch PH API. Attaches the current Supabase
 * session token and normalises errors into ApiError.
 */
import { isSuspensionError } from './constants.js';
import { supabase } from './supabaseClient.js';

export const ACCOUNT_SUSPENDED_EVENT = 'ipmats:account-suspended';

const BASE = (import.meta.env.VITE_API_URL || '/api').replace(/\/$/, '');

class ApiError extends Error {
  constructor(status, message, details) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

async function authHeader() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export function buildQuery(params = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') q.set(k, v);
  }
  const s = q.toString();
  return s ? `?${s}` : '';
}

const MUTATIONS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const RETRY_KEY_MS = 15 * 60 * 1000;
/** Writes in flight, by fingerprint: a second identical click shares the first one's answer (2026-12-02). */
const inFlight = new Map();
/** Keys of writes that failed on the network or with 5xx: the retry of the same write reuses its key (the server may
 * have done it already and then replays its answer). Dropped after a success. */
const retryKeys = new Map();

const newKey = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`;

/** Same method, path, query and body (files by name, size, type and date) → the same fingerprint. */
function fingerprint(method, path, query, body) {
  let b = '';
  if (body instanceof FormData) {
    b = JSON.stringify([...body.entries()].map(([k, v]) => [k, typeof v === 'string' ? v : `${v.name}|${v.size}|${v.type}|${v.lastModified ?? ''}`]));
  } else if (body !== undefined) b = JSON.stringify(body);
  return `${method} ${path}${buildQuery(query)} ${b}`;
}

/**
 * `anonymous: true` never reads the session and sends no Authorization header, even when the visitor is signed in.
 * Used by the public citizen-report routes, so nothing links a report or a status check to an account.
 * Writes (signed in) carry an Idempotency-Key (server: middleware/idempotency.js, migration 055) so a double click,
 * or a retry after a lost answer on a weak connection, never writes twice. `idempotencyKey` sets it (offline queue).
 */
function request(method, path, opts = {}) {
  if (!MUTATIONS.has(method) || opts.anonymous) return send(method, path, opts);
  const fp = fingerprint(method, path, opts.query, opts.body);
  if (inFlight.has(fp)) return inFlight.get(fp);
  const kept = retryKeys.get(fp);
  const key = opts.idempotencyKey || (kept && kept.until > Date.now() ? kept.key : newKey());
  const p = send(method, path, { ...opts, idempotencyKey: key })
    .then((data) => {
      retryKeys.delete(fp);
      return data;
    })
    .catch((err) => {
      if (err instanceof ApiError) {
        err.idempotencyKey = key;
        // a network failure, a 5xx, or "already being processed" (409): the write may have happened, keep its key
        const busy = err.status === 409 && /already being processed/i.test(err.message);
        if (err.status === 0 || err.status >= 500 || busy) retryKeys.set(fp, { key, until: Date.now() + RETRY_KEY_MS });
        else retryKeys.delete(fp);
      }
      throw err;
    })
    .finally(() => inFlight.delete(fp));
  inFlight.set(fp, p);
  return p;
}

async function send(method, path, { body, query, signal, raw, anonymous = false, idempotencyKey } = {}) {
  const headers = anonymous ? {} : { ...(await authHeader()) };
  if (idempotencyKey) headers['Idempotency-Key'] = idempotencyKey;
  let payload;
  if (body instanceof FormData) payload = body;
  else if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetch(`${BASE}${path}${buildQuery(query)}`, { method, headers, body: payload, signal });
  } catch (err) {
    if (err.name === 'AbortError') throw err;
    throw new ApiError(0, 'Cannot reach the server. Check your connection and try again.');
  }
  if (raw && res.ok) return res;
  if (res.status === 204) return null;

  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => null) : null;
  if (!res.ok) {
    const message = data?.error?.message || `Request failed (${res.status})`;
    // Suspended while signed in: AuthContext signs out and the sign-in page explains why.
    if (res.status === 403 && isSuspensionError(message)) window.dispatchEvent(new CustomEvent(ACCOUNT_SUSPENDED_EVENT, { detail: { message } }));
    throw new ApiError(res.status, message, data?.error?.details);
  }
  return data;
}

export const api = {
  get: (path, opts) => request('GET', path, opts),
  post: (path, body, opts) => request('POST', path, { ...opts, body }),
  put: (path, body, opts) => request('PUT', path, { ...opts, body }),
  patch: (path, body, opts) => request('PATCH', path, { ...opts, body }),
  del: (path, opts) => request('DELETE', path, opts),

  /** Download a file (PDF) with auth and trigger a browser save. */
  async download(path, query, fallbackName = 'download') {
    const res = await request('GET', path, { query, raw: true });
    const disposition = res.headers.get('content-disposition') || '';
    const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] || fallbackName;
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
