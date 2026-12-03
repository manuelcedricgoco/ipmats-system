/**
 * Gemini ID check for staff/PACC access requests (replaces the old in-browser PaddleOCR check).
 *
 * The Admin asks for it on one request at a time. The server reads the private ID image from storage,
 * sends only the image to the Gemini API (never the applicant's name or email), and compares the names
 * Gemini read with the applicant's name here. The browser receives a status and a summary only: never
 * the text read from the ID. Nothing is stored. A name match does not prove the ID is authentic.
 *
 * The result comes with a short-lived signed token. Approval trusts the status inside a valid token,
 * never a status sent by the browser.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import sharp from 'sharp';
import { env } from '../config/env.js';
import { adminClient } from '../config/supabase.js';
import { HttpError } from '../utils/httpError.js';

const BUCKET = 'identity-verifications';
const GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const TOKEN_TTL_MS = 30 * 60_000;
export const SCREENING_STATUSES = ['name_match', 'name_mismatch', 'needs_review'];

const PROMPT = [
  'You help a government System Administrator review an account application.',
  'The image should be a government-issued identity card or document.',
  'Read only what is printed on it; never guess text that is hidden, cut off or blurred.',
  'Return JSON with:',
  '- readable: true only if the printed text can be read clearly;',
  '- is_identity_document: true only if the image is an identity card or identity document;',
  '- names: every full name of a person printed on the document, exactly as printed.',
].join('\n');

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    readable: { type: 'BOOLEAN' },
    is_identity_document: { type: 'BOOLEAN' },
    names: { type: 'ARRAY', items: { type: 'STRING' } },
  },
  required: ['readable', 'is_identity_document', 'names'],
};

function normalize(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, ' ')
    .trim();
}

/** Compare the names Gemini read with the applicant's name. The result never contains the names read. */
export function summarizeIdentityReading(reading, applicantName) {
  const names = (Array.isArray(reading?.names) ? reading.names : []).filter((n) => typeof n === 'string' && n.trim());
  const expected = [...new Set(normalize(applicantName).split(' ').filter((part) => part.length > 1))];

  if (expected.length < 2) {
    return { status: 'needs_review', summary: 'The applicant name is too short to compare. Review the ID image manually.' };
  }
  if (reading?.readable !== true || names.length === 0) {
    return { status: 'needs_review', summary: 'Gemini could not read a name on the ID clearly. Review the image manually.' };
  }
  if (reading?.is_identity_document !== true) {
    return { status: 'needs_review', summary: 'Gemini could not confirm that the image is an identity document. Review the image manually.' };
  }

  const best = Math.max(...names.map((name) => {
    const words = ` ${normalize(name)} `;
    return expected.filter((part) => words.includes(` ${part} `)).length;
  }));
  const required = Math.max(2, Math.ceil(expected.length * 0.65));
  if (best >= required) {
    return {
      status: 'name_match',
      summary: `The applicant name appears to match the name on the ID (${best} of ${expected.length} name parts found). This does not verify ID authenticity.`,
    };
  }
  return {
    status: 'name_mismatch',
    summary: `The applicant name was not sufficiently matched on the ID (${best} of ${expected.length} name parts found). Review the image manually; the reading can be wrong.`,
  };
}

const unavailable = (message) => new HttpError(503, message);

/** Gemini's own error (status and message) from a failed answer, or empties. Never contains the API key. */
async function geminiError(response) {
  const body = typeof response.json === 'function' ? await response.json().catch(() => null) : null;
  return { status: String(body?.error?.status || ''), message: String(body?.error?.message || '') };
}

/**
 * A plain message for the Admin from a failed Gemini answer, by HTTP status and Gemini's error.
 * Exported for tests. `model` is the model name from GEMINI_MODEL (not secret).
 */
export function geminiFailureMessage(httpStatus, { status = '', message = '' } = {}, model = env.geminiModel) {
  const manual = 'Review the ID image yourself and approve with an override reason.';
  if (/^Gemini proxy:/.test(message)) {
    return `The Gemini relay on Vercel refused the request (${message.replace(/^Gemini proxy:\s*/, '').replace(/\.$/, '')}). Check GEMINI_PROXY_URL and GEMINI_PROXY_SECRET on the API server (Render) and GEMINI_PROXY_SECRET on Vercel. ${manual}`;
  }
  if (httpStatus === 429) return `The free Gemini quota is used up for now. Try again later. ${manual}`;
  if (/api key not valid|api_key_invalid|api key expired/i.test(message)) {
    return `The Gemini API key on the server is not valid or has expired. Make a new key in Google AI Studio and put it in GEMINI_API_KEY on the API server (Render). ${manual}`;
  }
  if (httpStatus === 403 || status === 'PERMISSION_DENIED') {
    return `The Gemini API key is not allowed to use the Gemini API (the key may be restricted or its project blocked). Check the key in Google AI Studio. ${manual}`;
  }
  if (httpStatus === 404 || status === 'NOT_FOUND') {
    return `The Gemini model "${model}" was not found. Set GEMINI_MODEL on the API server to a current model. ${manual}`;
  }
  if (/location is not supported/i.test(message)) {
    return `Google does not accept Gemini requests from the API server's location. Send the check through the US relay: set GEMINI_PROXY_URL and GEMINI_PROXY_SECRET on the API server (Render) and GEMINI_PROXY_SECRET on Vercel (see the README). ${manual}`;
  }
  if (status === 'FAILED_PRECONDITION' || /billing|free tier/i.test(message)) {
    return `The Gemini key's Google project has no free tier (its region is not covered, or billing is off). Turn on billing for that project in Google AI Studio, or put a key from a project that has the free tier in GEMINI_API_KEY on the API server (Render). ${manual}`;
  }
  if (httpStatus >= 500) return `Google's Gemini service is busy or down right now (error ${httpStatus}). Try again in a few minutes. ${manual}`;
  return `The Gemini ID check failed (error ${httpStatus}${status ? ` ${status}` : ''}). ${manual}`;
}

const RETRY_STATUSES = new Set([500, 502, 503, 504]);

/** Longest side of the image sent to Gemini. Plenty to read a name (Gemini scales images down itself), and small enough for the relay (Vercel takes at most 4.5 MB). */
export const GEMINI_IMAGE_SIDE = 1600;

/** A smaller WebP copy for Gemini; the original when it is already small or cannot be read as an image. */
export async function shrinkForGemini(image, mimeType) {
  try {
    const out = await sharp(image, { limitInputPixels: 40_000_000 })
      .rotate()
      .resize({ width: GEMINI_IMAGE_SIDE, height: GEMINI_IMAGE_SIDE, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 })
      .toBuffer();
    return out.length < image.length ? { image: out, mimeType: 'image/webp' } : { image, mimeType };
  } catch {
    return { image, mimeType };
  }
}

/**
 * Send one image to Gemini and return its structured reading. Busy answers (5xx) are tried once more.
 * With `proxyUrl` (GEMINI_PROXY_URL) the request goes through the US relay on Vercel, which forwards
 * it to Google as it is and returns Google's answer as it is.
 */
export async function readIdentityDocument(
  image,
  { mimeType = 'image/webp', apiKey = env.geminiApiKey, model = env.geminiModel, proxyUrl = env.geminiProxyUrl, proxySecret = env.geminiProxySecret, fetchImpl = fetch, retryDelayMs = 2000 } = {},
) {
  if (!apiKey) throw unavailable('The Gemini ID check is not set up on the server (GEMINI_API_KEY). Review the ID image manually.');
  if (proxyUrl && !proxySecret) throw unavailable('GEMINI_PROXY_URL is set on the API server but GEMINI_PROXY_SECRET is not. Review the ID image manually.');
  const small = await shrinkForGemini(Buffer.from(image), mimeType);
  const request = {
    contents: [{ role: 'user', parts: [{ inline_data: { mime_type: small.mimeType, data: small.image.toString('base64') } }, { text: PROMPT }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA },
  };
  const send = () =>
    proxyUrl
      ? fetchImpl(proxyUrl, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey, 'x-proxy-secret': proxySecret },
          signal: AbortSignal.timeout(55_000),
          body: JSON.stringify({ model, request }),
        })
      : fetchImpl(`${GEMINI_URL}/${encodeURIComponent(model)}:generateContent`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', 'x-goog-api-key': apiKey },
          signal: AbortSignal.timeout(45_000),
          body: JSON.stringify(request),
        });
  let response;
  try {
    response = await send();
    if (RETRY_STATUSES.has(response.status)) {
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs));
      response = await send();
    }
  } catch (cause) {
    console.error('[identity-screening] Gemini request failed', cause?.name || cause);
    throw unavailable('Gemini could not be reached. Try again later or review the ID image manually.');
  }

  if (!response.ok) {
    const err = await geminiError(response);
    // Logged for the server owner (Render logs): HTTP status and Gemini's own error, never the key or the image.
    console.error('[identity-screening] Gemini answered', response.status, err.status, err.message.slice(0, 300));
    throw unavailable(geminiFailureMessage(response.status, err, model));
  }

  const body = await response.json().catch(() => null);
  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
  try {
    return JSON.parse(text);
  } catch {
    // Blocked or empty answers have no JSON: the Admin reviews the image.
    return { readable: false, is_identity_document: false, names: [] };
  }
}

/** Read the stored ID image and compare it with the applicant's name. */
export async function screenIdentityDocument(path, applicantName, { download = downloadIdentityDocument, read = readIdentityDocument } = {}) {
  const image = await download(path);
  return summarizeIdentityReading(await read(image), applicantName);
}

async function downloadIdentityDocument(path) {
  const { data, error } = await adminClient.storage.from(BUCKET).download(path);
  if (error || !data) throw new HttpError(404, 'The ID image could not be loaded. Reopen the request and try again.');
  return Buffer.from(await data.arrayBuffer());
}

function tokenKey(secret) {
  return createHmac('sha256', 'ipmats-identity-screening').update(secret || '').digest();
}

const sign = (payload, secret) => createHmac('sha256', tokenKey(secret)).update(payload).digest('base64url');

/** A token binding the check result to this applicant and this ID image, valid for 30 minutes. */
export function signScreening({ userId, path, status }, { secret = env.supabaseServiceKey, now = Date.now() } = {}) {
  const payload = Buffer.from(JSON.stringify({ u: userId, p: path, s: status, e: now + TOKEN_TTL_MS })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** The status in a valid token for this applicant and image, or 'not_run'. */
export function verifyScreening(token, { userId, path }, { secret = env.supabaseServiceKey, now = Date.now() } = {}) {
  if (typeof token !== 'string' || !secret) return 'not_run';
  const [payload, signature] = token.split('.');
  if (!payload || !signature) return 'not_run';
  const expected = Buffer.from(sign(payload, secret));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return 'not_run';
  let data;
  try {
    data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  } catch {
    return 'not_run';
  }
  if (data.u !== userId || data.p !== path || !(data.e > now) || !SCREENING_STATUSES.includes(data.s)) return 'not_run';
  return data.s;
}
