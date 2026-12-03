import dotenv from 'dotenv';

// server/.env is read by the app, never by the test suite. `node --test` runs each test file with
// NODE_TEST_CONTEXT set; the tests stand in for the database themselves, and a developer's real .env
// (with the live Supabase URL and service key) would otherwise change their results and let them reach
// the live project.
if (!process.env.NODE_TEST_CONTEXT) dotenv.config();

function list(value, fallback) {
  return (value || fallback)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** Proxy hops in front of Express. A typo must not become NaN or true. */
export function parseTrustProxy(value) {
  if (value == null || String(value).trim() === '') return 1;
  const n = Number(value);
  return Number.isInteger(n) && n >= 0 ? n : 1;
}

export const env = Object.freeze({
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  supabaseUrl: process.env.SUPABASE_URL || '',
  supabaseAnonKey: process.env.SUPABASE_ANON_KEY || '',
  supabaseServiceKey: process.env.SUPABASE_SERVICE_ROLE_KEY || '',
  corsOrigins: list(process.env.CORS_ORIGINS, 'http://localhost:5173'),
  // Week 3: daily automatic flag check (01:15 Philippine time)
  dailyFlagCheckCron: process.env.DAILY_FLAG_CHECK_CRON || '15 1 * * *',
  // Browser -> Vercel -> Render -> Express: raise by 1 if req.ip shows a proxy address
  trustProxy: parseTrustProxy(process.env.TRUST_PROXY),
  debugProxy: process.env.DEBUG_PROXY === '1',
  timezone: process.env.TZ_NAME || 'Asia/Manila',
  // Google Gemini (server only): reads applicant ID images on the Admin's request. Never sent to the browser.
  geminiApiKey: process.env.GEMINI_API_KEY || '',
  geminiModel: process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite',
  // Optional US relay for the Gemini call (client/api/gemini-proxy.js on Vercel): Google refuses Gemini
  // requests from this server's location. Both set: the check goes through it; blank: straight to Google.
  geminiProxyUrl: process.env.GEMINI_PROXY_URL || '',
  geminiProxySecret: process.env.GEMINI_PROXY_SECRET || '',
});

export function assertEnv() {
  const missing = [];
  if (!env.supabaseUrl) missing.push('SUPABASE_URL');
  if (!env.supabaseAnonKey) missing.push('SUPABASE_ANON_KEY');
  if (missing.length) throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  if (!env.supabaseServiceKey) {
    console.warn('[config] SUPABASE_SERVICE_ROLE_KEY is not set: the API runs READ-ONLY (writes return 503).');
  }
}
