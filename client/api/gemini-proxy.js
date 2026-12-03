/**
 * Vercel Function: forwards the Admin's Gemini ID check from the API server to Google, from a US region.
 *
 * Why: Google answers "User location is not supported for the API use" to Gemini requests from the
 * API server on Render (Singapore). Moving the whole API to the US would put every database query
 * across the Pacific (Supabase is in Mumbai), so only this one call goes through the US.
 * The region is set in vercel.json ("regions": ["iad1"], Washington, D.C.).
 *
 * POST /api/gemini-proxy
 *   headers  x-proxy-secret: GEMINI_PROXY_SECRET (shared with the API server)
 *            x-goog-api-key: the Gemini key (it stays on the API server; nothing is stored here)
 *   body     { model, request }  → Google's generateContent for `model` with `request` as its body
 * Google's status and body are returned as they are. The proxy's own refusals use Google's error
 * shape with a message starting "Gemini proxy:", so the API server can tell them apart.
 * Nothing is logged: the request carries an ID image.
 */
import { createHash, timingSafeEqual } from 'node:crypto';

const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODEL = /^[a-z0-9][a-z0-9.-]{0,79}$/;

const hash = (s) => createHash('sha256').update(String(s)).digest();
/** Constant-time comparison of two strings of any length. */
export const sameSecret = (given, expected) => timingSafeEqual(hash(given), hash(expected));

function refuse(res, code, status, message) {
  return res.status(code).json({ error: { code, status, message: `Gemini proxy: ${message}` } });
}

/** `fetchImpl` and `env` are for tests. */
export function createHandler({ fetchImpl = fetch, env = process.env } = {}) {
  return async function handler(req, res) {
    if (req.method !== 'POST') return refuse(res, 405, 'METHOD_NOT_ALLOWED', 'only POST is accepted.');
    const secret = env.GEMINI_PROXY_SECRET;
    if (!secret) return refuse(res, 503, 'NOT_CONFIGURED', 'GEMINI_PROXY_SECRET is not set on Vercel.');
    if (!sameSecret(req.headers['x-proxy-secret'] ?? '', secret)) return refuse(res, 401, 'UNAUTHENTICATED', 'wrong or missing proxy secret.');
    const key = req.headers['x-goog-api-key'];
    if (!key) return refuse(res, 400, 'INVALID_ARGUMENT', 'the Gemini API key is missing.');
    const { model, request } = req.body || {};
    if (typeof model !== 'string' || !MODEL.test(model)) return refuse(res, 400, 'INVALID_ARGUMENT', 'the model name is missing or not valid.');
    if (!request || typeof request !== 'object') return refuse(res, 400, 'INVALID_ARGUMENT', 'the generateContent request is missing.');

    let upstream;
    try {
      upstream = await fetchImpl(`${GEMINI_URL}/${model}:generateContent`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(request),
        signal: AbortSignal.timeout(50_000),
      });
    } catch {
      return refuse(res, 502, 'UNAVAILABLE', 'Google could not be reached from Vercel.');
    }
    const text = await upstream.text();
    res.setHeader('content-type', upstream.headers?.get?.('content-type') || 'application/json');
    return res.status(upstream.status).send(text);
  };
}

export default createHandler();
