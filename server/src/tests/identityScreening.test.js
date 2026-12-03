/**
 * Gemini ID check (replaces PaddleOCR) and the access-request approval rules, including PACC requests.
 * No test reaches Gemini or the database: fetch and storage are stand-ins.
 */
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';
import request from 'supertest';
import { checkApproval } from '../controllers/usersController.js';
import { requireRole, ROLES } from '../middleware/role.js';
import {
  GEMINI_IMAGE_SIDE,
  geminiFailureMessage,
  readIdentityDocument,
  shrinkForGemini,
  screenIdentityDocument,
  signScreening,
  summarizeIdentityReading,
  verifyScreening,
} from '../services/identityScreening.js';

const ID = '9f343767-8d98-5863-903c-3bc97288d015';
const PATH = `${ID}/0d5cbd43-4e47-4d4f-9a3b-1b1c5d3f4e21.webp`;
const SECRET = 'test-service-key';
let app;

before(async () => {
  process.env.SUPABASE_URL = 'http://127.0.0.1:9';
  process.env.SUPABASE_ANON_KEY = 'test-anon';
  process.env.SUPABASE_SERVICE_ROLE_KEY = '';
  const { createApp } = await import('../app.js');
  app = createApp();
});

const reading = (names, extra = {}) => ({ readable: true, is_identity_document: true, names, ...extra });

describe('summarizeIdentityReading', () => {
  it('reports a name match without returning the text read from the ID', () => {
    const result = summarizeIdentityReading(reading(['MARIA SANTOS DELA CRUZ']), 'Maria Santos Dela Cruz');
    assert.equal(result.status, 'name_match');
    assert.match(result.summary, /does not verify ID authenticity/);
    assert.equal(JSON.stringify(result).includes('MARIA'), false);
  });

  it('ignores accents, case and punctuation', () => {
    assert.equal(summarizeIdentityReading(reading(['PEÑA, JOSÉ M.']), 'Jose Pena').status, 'name_match');
  });

  it('flags a mismatch when the ID shows a different name', () => {
    assert.equal(summarizeIdentityReading(reading(['MARIA SANTOS DELA CRUZ']), 'Juan Miguel Reyes').status, 'name_mismatch');
  });

  it('asks for manual review when the ID is unreadable, has no name, or is not an ID', () => {
    assert.equal(summarizeIdentityReading(reading(['MARIA SANTOS'], { readable: false }), 'Maria Santos').status, 'needs_review');
    assert.equal(summarizeIdentityReading(reading([]), 'Maria Santos').status, 'needs_review');
    assert.equal(summarizeIdentityReading(reading(['MARIA SANTOS'], { is_identity_document: false }), 'Maria Santos').status, 'needs_review');
    assert.equal(summarizeIdentityReading(null, 'Maria Santos').status, 'needs_review');
  });

  it('asks for manual review when fewer than two name parts can be compared', () => {
    assert.equal(summarizeIdentityReading(reading(['JO']), 'Jo').status, 'needs_review');
  });
});

describe('readIdentityDocument (Gemini call)', () => {
  const okFetch = (answer, capture = {}) => async (url, init) => {
    Object.assign(capture, { url, init });
    return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(answer) }] } }] }) };
  };

  it('sends only the image, with the key in a header and never in the URL', async () => {
    const capture = {};
    const result = await readIdentityDocument(Buffer.from('image-bytes'), { apiKey: 'k-123', model: 'gemini-3.5-flash-lite', fetchImpl: okFetch(reading(['ANA CRUZ']), capture) });
    assert.deepEqual(result.names, ['ANA CRUZ']);
    assert.match(capture.url, /models\/gemini-3\.5-flash-lite:generateContent$/);
    assert.equal(capture.url.includes('k-123'), false);
    assert.equal(capture.init.headers['x-goog-api-key'], 'k-123');
    const body = JSON.parse(capture.init.body);
    const parts = body.contents[0].parts;
    assert.equal(parts[0].inline_data.data, Buffer.from('image-bytes').toString('base64'));
    assert.equal(body.generationConfig.responseMimeType, 'application/json');
  });

  it('is unavailable (503) without a key, when the quota is used up, or when Gemini fails', async () => {
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: '' }), { status: 503 });
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', fetchImpl: async () => ({ ok: false, status: 429 }) }), { status: 503, message: /quota/ });
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', retryDelayMs: 0, fetchImpl: async () => ({ ok: false, status: 500 }) }), { status: 503, message: /busy or down/ });
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', fetchImpl: async () => { throw new Error('offline'); } }), { status: 503 });
  });

  it('treats a blocked or empty answer as unreadable', async () => {
    const fetchImpl = async () => ({ ok: true, status: 200, json: async () => ({ candidates: [] }) });
    const result = await readIdentityDocument(Buffer.from('x'), { apiKey: 'k', fetchImpl });
    assert.equal(summarizeIdentityReading(result, 'Ana Cruz').status, 'needs_review');
  });

  it('screenIdentityDocument reads the stored image and never passes the name to Gemini', async () => {
    let readArg;
    const result = await screenIdentityDocument(PATH, 'Ana Cruz', {
      download: async (path) => Buffer.from(`bytes-of:${path}`),
      read: async (image, ...rest) => { readArg = [image.toString(), ...rest]; return reading(['ANA B. CRUZ']); },
    });
    assert.equal(result.status, 'name_match');
    assert.deepEqual(readArg, [`bytes-of:${PATH}`]);
  });
});

describe('screening token', () => {
  const opts = { secret: SECRET, now: 1_000_000 };

  it('carries the status for the same applicant and image', () => {
    const token = signScreening({ userId: ID, path: PATH, status: 'name_match' }, opts);
    assert.equal(verifyScreening(token, { userId: ID, path: PATH }, opts), 'name_match');
  });

  it('is refused for another applicant, another image, after 30 minutes, or when altered', () => {
    const token = signScreening({ userId: ID, path: PATH, status: 'name_match' }, opts);
    assert.equal(verifyScreening(token, { userId: '00000000-0000-4000-8000-000000000000', path: PATH }, opts), 'not_run');
    assert.equal(verifyScreening(token, { userId: ID, path: `${ID}/new.webp` }, opts), 'not_run');
    assert.equal(verifyScreening(token, { userId: ID, path: PATH }, { ...opts, now: opts.now + 31 * 60_000 }), 'not_run');
    assert.equal(verifyScreening(token, { userId: ID, path: PATH }, { ...opts, secret: 'other' }), 'not_run');
    const [payload, sig] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(payload, 'base64url')), s: 'name_match' })).toString('base64url');
    assert.equal(verifyScreening(`${forged}.${sig}x`, { userId: ID, path: PATH }, opts), 'not_run');
    assert.equal(verifyScreening(undefined, { userId: ID, path: PATH }, opts), 'not_run');
    assert.equal(verifyScreening('garbage', { userId: ID, path: PATH }, opts), 'not_run');
  });
});

describe('approval rules (checkApproval)', () => {
  const pending = (requested_role) => ({ role: null, approval_status: 'pending', requested_role });

  it('approves a PACC registration as PACC when Gemini found a name match', () => {
    assert.deepEqual(checkApproval(pending('pacc'), { role: 'pacc' }, 'name_match'), { overrideReason: null });
  });

  it('a PACC registration cannot be approved as another role', () => {
    assert.throws(() => checkApproval(pending('pacc'), { role: 'auditor' }, 'name_match'), /only be approved as a PACC account/);
  });

  it('without a name match the Admin must give an override reason (any environment)', () => {
    for (const status of ['name_mismatch', 'needs_review', 'not_run']) {
      assert.throws(() => checkApproval(pending('pacc'), { role: 'pacc' }, status), /override reason/);
      assert.throws(() => checkApproval(pending('auditor'), { role: 'auditor', override_reason: '   ok ' }, status), /override reason/);
      assert.deepEqual(
        checkApproval(pending('dpwh_personnel'), { role: 'dpwh_personnel', override_reason: ' Confirmed with the DEO ' }, status),
        { overrideReason: 'Confirmed with the DEO' },
      );
    }
  });

  it('an override reason is ignored when the name matched', () => {
    assert.deepEqual(checkApproval(pending('auditor'), { role: 'auditor', override_reason: 'not needed' }, 'name_match'), { overrideReason: null });
  });

  it('refuses already-approved accounts and existing PACC accounts', () => {
    assert.throws(() => checkApproval({ role: null, approval_status: 'approved', requested_role: 'pacc' }, { role: 'pacc' }, 'name_match'), /already approved/);
    assert.throws(() => checkApproval({ role: 'pacc', approval_status: 'approved', requested_role: 'pacc' }, { role: 'pacc' }, 'name_match'), /managed from User Management/);
  });

  it('a declined PACC request can still be approved later', () => {
    assert.deepEqual(
      checkApproval({ role: null, approval_status: 'rejected', requested_role: 'pacc' }, { role: 'pacc', override_reason: 'Re-checked the ID' }, 'not_run'),
      { overrideReason: 'Re-checked the ID' },
    );
  });
});

describe('Gemini ID check route', () => {
  it('needs sign-in and a valid user id', async () => {
    assert.equal((await request(app).post(`/api/users/${ID}/identity-screening`)).status, 401);
    assert.equal((await request(app).post('/api/users/not-a-uuid/identity-screening')).status, 400);
  });

  it('is for the System Administrator only, not PACC or staff', () => {
    const guard = requireRole(ROLES.ADMIN);
    const run = (role) => {
      let error;
      guard({ user: { role, profile: { approval_status: 'approved' } } }, {}, (e) => { error = e; });
      return error?.status ?? 200;
    };
    assert.equal(run('admin'), 200);
    assert.equal(run('pacc'), 403);
    assert.equal(run('auditor'), 403);
    assert.equal(run('dpwh_personnel'), 403);
  });
});

describe('approval loopholes (2026-12-02 review)', () => {
  it('an account with no valid access request cannot be approved', () => {
    assert.throws(() => checkApproval({ role: null, approval_status: 'rejected', requested_role: null }, { role: 'admin' }, null), /no access request/);
  });
  it('a suspended or deactivated applicant must be reactivated first', () => {
    const base = { role: null, approval_status: 'pending', requested_role: 'auditor' };
    assert.throws(() => checkApproval({ ...base, is_active: false }, { role: 'auditor' }, 'name_match'), /Reactivate/);
    assert.throws(() => checkApproval({ ...base, suspended_at: '2026-12-01T00:00:00Z' }, { role: 'auditor' }, 'name_match'), /Reactivate/);
  });
  it('a role cannot be granted to an unapproved account through the edit endpoint', async () => {
    const { assertRoleEditAllowed } = await import('../controllers/usersController.js');
    assert.throws(() => assertRoleEditAllowed({ approval_status: 'pending' }, { role: 'admin' }), /Access requests/);
    assert.doesNotThrow(() => assertRoleEditAllowed({ approval_status: 'approved' }, { role: 'auditor' }));
    assert.doesNotThrow(() => assertRoleEditAllowed({ approval_status: 'pending' }, { position: 'Engineer' }));
  });
});

describe('Gemini failures say what went wrong', () => {
  const fail = (status, error) => async () => ({ ok: false, status, json: async () => ({ error }) });
  it('names the cause: bad key, blocked key, missing model', async () => {
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', fetchImpl: fail(400, { status: 'INVALID_ARGUMENT', message: 'API key not valid. Please pass a valid API key.' }) }), { status: 503, message: /API key on the server is not valid/ });
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', fetchImpl: fail(403, { status: 'PERMISSION_DENIED', message: 'denied' }) }), { status: 503, message: /not allowed to use the Gemini API/ });
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', model: 'old-model', fetchImpl: fail(404, { status: 'NOT_FOUND', message: 'models/old-model is not found' }) }), { status: 503, message: /"old-model" was not found/ });
  });
  it('tries a busy answer once more and succeeds', async () => {
    let calls = 0;
    const fetchImpl = async () => {
      calls += 1;
      if (calls === 1) return { ok: false, status: 503, json: async () => ({ error: { status: 'UNAVAILABLE', message: 'The model is overloaded.' } }) };
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ readable: true, is_identity_document: true, names: ['ANA CRUZ'] }) }] } }] }) };
    };
    const result = await readIdentityDocument(Buffer.from('x'), { apiKey: 'k', retryDelayMs: 0, fetchImpl });
    assert.equal(calls, 2);
    assert.deepEqual(result.names, ['ANA CRUZ']);
  });
  it('a refused server location points to the US relay, not to billing', async () => {
    await assert.rejects(
      readIdentityDocument(Buffer.from('x'), { apiKey: 'k', proxyUrl: '', fetchImpl: fail(400, { status: 'FAILED_PRECONDITION', message: 'User location is not supported for the API use.' }) }),
      { status: 503, message: /does not accept Gemini requests from the API server's location.*GEMINI_PROXY_URL/s },
    );
  });
  it('goes through the relay when GEMINI_PROXY_URL is set, and names the relay when it refuses', async () => {
    const calls = [];
    const fetchImpl = async (url, init) => {
      calls.push({ url, init });
      return { ok: true, status: 200, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify({ readable: true, is_identity_document: true, names: ['ANA CRUZ'] }) }] } }] }) };
    };
    const r = await readIdentityDocument(Buffer.from('x'), { apiKey: 'k', model: 'gemini-3.5-flash-lite', proxyUrl: 'https://relay.example/api/gemini-proxy', proxySecret: 'sec', fetchImpl });
    assert.deepEqual(r.names, ['ANA CRUZ']);
    assert.equal(calls[0].url, 'https://relay.example/api/gemini-proxy');
    assert.equal(calls[0].init.headers['x-proxy-secret'], 'sec');
    assert.equal(calls[0].init.headers['x-goog-api-key'], 'k');
    const sent = JSON.parse(calls[0].init.body);
    assert.equal(sent.model, 'gemini-3.5-flash-lite');
    assert.ok(sent.request.contents[0].parts[0].inline_data.data);
    await assert.rejects(
      readIdentityDocument(Buffer.from('x'), { apiKey: 'k', proxyUrl: 'https://relay.example/api/gemini-proxy', proxySecret: 'bad', fetchImpl: fail(401, { status: 'UNAUTHENTICATED', message: 'Gemini proxy: wrong or missing proxy secret.' }) }),
      { status: 503, message: /relay on Vercel refused the request \(wrong or missing proxy secret\)\./ },
    );
    await assert.rejects(readIdentityDocument(Buffer.from('x'), { apiKey: 'k', proxyUrl: 'https://relay.example', proxySecret: '' }), { status: 503, message: /GEMINI_PROXY_SECRET is not/ });
  });
  it('sends a smaller copy of a large ID photo to Gemini', async () => {
    const sharp = (await import('sharp')).default;
    const big = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#c0d0e0' } }).png().toBuffer();
    const small = await shrinkForGemini(big, 'image/png');
    const meta = await sharp(small.image).metadata();
    assert.equal(small.mimeType, 'image/webp');
    assert.ok(Math.max(meta.width, meta.height) <= GEMINI_IMAGE_SIDE);
    const notAnImage = Buffer.from('x');
    assert.equal((await shrinkForGemini(notAnImage, 'image/webp')).image, notAnImage);
  });
  it('a project with no free tier says how to fix it', async () => {
    await assert.rejects(
      readIdentityDocument(Buffer.from('x'), { apiKey: 'k', fetchImpl: fail(400, { status: 'FAILED_PRECONDITION', message: 'free tier is not available in your country' }) }),
      { status: 503, message: /no free tier.*Turn on billing/s },
    );
  });
  it('never puts the message text from Gemini in the Admin message', () => {
    const msg = geminiFailureMessage(400, { status: 'INVALID_ARGUMENT', message: 'secret-ish detail' }, 'm');
    assert.ok(!msg.includes('secret-ish detail'));
  });
});
