/**
 * Demo data for the presentation (npm run seed:demo): 14 new projects built from real site photos, and more
 * records on the projects that are already there. Everything goes through the IPMATS API, so validation,
 * automatic flagging, perceptual hashes, the 99% cap (030), sticky flag reviews (019), liquidation (031) and
 * wet-signed reports (050) behave exactly as in the app.
 *
 *   From the server folder, with the service-role key in server/.env:
 *     node --env-file=.env scripts/seed-demo.mjs --dry-run     # print the plan and write sample images, change nothing
 *     node --env-file=.env scripts/seed-demo.mjs               # write to the database in server/.env
 *     node --env-file=.env scripts/seed-demo.mjs --only=new    # only the new projects (or --only=old)
 *     node --env-file=.env scripts/seed-demo.mjs --only=new --project=1,7   # only some of the new projects
 *
 * The API runs inside this process (no separate `npm run dev`), signed in as the demo accounts
 * (personnel@, auditor@, pacc@dpwh360.local; SEED_PASSWORD overrides the password). The per-user upload limits
 * of the API are reset before each request so the seed is not throttled; every other check runs as usual.
 *
 * Safe to run again: a new project whose contract reference (26OM-DEMO-xx) already exists is skipped, and an
 * old project that already has the demo MOA is skipped.
 *
 * All people, suppliers and contractors are fictional. Receipts, signed copies, MOAs and panoramas are marked
 * "SAMPLE – DEMO DATA". The 360° images are ordinary site photos converted to 2:1 panoramas (scripts/demoMedia.mjs).
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { dHash, hammingDistance } from '../src/services/perceptualHash.js';
import { computePlannedProgress, planFromTemplate } from '../src/services/completion.js';
import * as media from './demoMedia.mjs';

const args = new Map(process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')).map(([k, v]) => [k, v ?? true]));
const DRY = args.has('dry-run');
const ONLY = args.get('only') || 'all';
const PART = args.has('old-part') ? String(args.get('old-part')).split('/').map(Number) : null; // --old-part=k/n: every n-th old project from k (parallel runs)
const NO_DECISIONS = args.has('no-decisions');
const PICK = args.has('project') ? new Set(String(args.get('project')).split(',').map(Number)) : null; // --project=1,2 (new projects only)
const PASSWORD = process.env.SEED_PASSWORD || 'Dpwh360!Demo2026';
const { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
  console.error('Run from the server folder: node --env-file=.env scripts/seed-demo.mjs (needs SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY).');
  process.exit(1);
}

// ------------------------------------------------------------------ dates (Philippine time)
const manilaToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Manila' }).format(new Date());
const TODAY = manilaToday();
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const daysAgo = (n) => addDays(TODAY, -n);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const minDate = (a, b) => (a < b ? a : b);
const maxDate = (a, b) => (a > b ? a : b);
const at = (date, hh = 9, mm = 30) => `${date} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00`;
const offset = (lat, lng, northM, eastM) => [lat + northM / 111320, lng + eastM / (111320 * Math.cos((lat * Math.PI) / 180))];
const round2 = (n) => Math.round(n * 100) / 100;

// ------------------------------------------------------------------ fictional cast
const CONTRACTORS = {
  calavite: { name: 'Calavite Builders & Supply Corp.', pcab_license_no: '41872 (SAMPLE)', classification: 'AAA', address: 'National Highway, Brgy. Harrison, Paluan, Occidental Mindoro', contact_person: 'Engr. Dominador Taguinod', contact_number: '0917-000-1101', email: 'projects@calavite-builders.example' },
  tayamaan: { name: 'Tayamaan Ridge Builders Inc.', pcab_license_no: '39410 (SAMPLE)', classification: 'AA', address: 'Brgy. Tayamaan, Mamburao, Occidental Mindoro', contact_person: 'Engr. Marites Lagdameo', contact_number: '0918-000-2202', email: 'office@tayamaan-ridge.example' },
  amnay: { name: 'Amnay River Construction Co.', pcab_license_no: '35126 (SAMPLE)', classification: 'A', address: 'Brgy. Poblacion, Sablayan, Occidental Mindoro', contact_person: 'Engr. Rogelio Cabahug', contact_number: '0919-000-3303', email: 'amnay.construction@example.com' },
  bagongpagasa: { name: 'Bagong Pag-asa Engineering Ent.', pcab_license_no: '30788 (SAMPLE)', classification: 'B', address: 'Brgy. Pitogo, Rizal, Occidental Mindoro', contact_person: 'Mr. Teodulo Saguinsin', contact_number: '0920-000-4404', email: 'bagongpagasa.eng@example.com' },
  earthworks: { name: 'Mamburao Earthworks Inc.', pcab_license_no: '37755 (SAMPLE)', classification: 'A', address: 'Brgy. San Luis, Mamburao, Occidental Mindoro', contact_person: 'Engr. Celestino Abaya', contact_number: '0921-000-5505', email: 'earthworks.mamburao@example.com' },
};
const SUPPLIERS = [
  { name: 'Sablayan Hardware & Construction Supply', address: 'Rizal St., Brgy. Poblacion, Sablayan, Occ. Mindoro', tin: '000-410-221-000' },
  { name: 'San Jose Aggregates & Trading', address: 'Brgy. Bubog, San Jose, Occ. Mindoro', tin: '000-512-778-000' },
  { name: 'Mamburao Steel & Cement Center', address: 'National Rd., Brgy. Payompon, Mamburao, Occ. Mindoro', tin: '000-623-104-000' },
  { name: 'Calintaan Quarry & Boulders Supply', address: 'Brgy. Iriron, Calintaan, Occ. Mindoro', tin: '000-734-559-000' },
];
const SIGNERS = {
  checked: { name: 'Engr. Lorna Villaflor', title: 'Chief, Construction Section (sample)' },
  approved: { name: 'Engr. Ramon Bautista', title: 'District Engineer (sample)' },
  noted: { name: 'Atty. Felicidad Manansala', title: 'Resident Auditor (sample)' },
};
const MAYORS = { 1: 'Hon. Gilbert Dimasupil', 2: 'Hon. Rosario Ventura', 4: 'Hon. Arnel Villacarlos', 5: 'Hon. Juanito Paguirigan', 6: 'Hon. Elmer Sagisi', 7: 'Hon. Corazon Labitoria', 8: 'Hon. Benjamin Solomon', 9: 'Hon. Ernesto Dimaculangan', 10: 'Hon. Marivic Andaya', 11: 'Hon. Rodolfo Agcaoili', 3: 'Hon. Nestor Balmores' };

// ------------------------------------------------------------------ the 14 new projects (one per photo)
// scenario: green | yellow_slip | yellow_outdated | red_slip | red_overdue | red_finance |
//           done_verified (Auditor + PACC → 100%) | done_auditor (Auditor only) | done_awaiting (nobody yet)
const NEW_PROJECTS = [
  { n: 1, photo: 1, name: 'Construction of Gabion Revetment along Lumintao River, Brgy. Batong Buhay', type: 'flood_control', muni: 9, brgy: 87, lat: 12.8590, lng: 120.8030, c: 'calavite', abc: 42_500_000, bid: 0.962, ntp: 150, days: 300, scenario: 'green' },
  { n: 2, photo: 2, name: 'Construction of Flood Control Dike along Busuanga River (Phase II), Brgy. Bubog', type: 'flood_control', muni: 10, brgy: 111, lat: 12.3550, lng: 121.0750, c: 'calavite', abc: 96_000_000, bid: 0.955, ntp: 330, days: 300, scenario: 'done_verified' },
  { n: 3, photo: 3, name: 'Construction of Concrete Revetment along Iriron River, Brgy. Iriron', type: 'flood_control', muni: 2, brgy: 16, lat: 12.5800, lng: 120.9450, c: 'amnay', abc: 38_700_000, bid: 0.971, ntp: 160, days: 280, scenario: 'yellow_slip' },
  { n: 4, photo: 4, name: 'Construction of Riverbank Protection with Access Ramp, Mamburao River, Brgy. Tayamaan', type: 'flood_control', muni: 6, brgy: 54, lat: 13.2280, lng: 120.5990, c: 'earthworks', abc: 55_200_000, bid: 0.948, ntp: 140, days: 330, scenario: 'yellow_outdated' },
  { n: 5, photo: 5, name: 'Construction of Coastal Road with Slope Protection, Brgy. Caminawit', type: 'road', muni: 10, brgy: 110, lat: 12.3580, lng: 121.0900, c: 'tayamaan', abc: 64_800_000, bid: 0.958, ntp: 320, days: 290, scenario: 'done_auditor' },
  { n: 6, photo: 6, name: 'Construction of Flood Control Dike along Pandurucan River, Brgy. Pitogo', type: 'flood_control', muni: 8, brgy: 76, lat: 12.4700, lng: 120.9780, c: 'bagongpagasa', abc: 71_000_000, bid: 0.94, ntp: 200, days: 330, scenario: 'red_slip' },
  { n: 7, photo: 7, name: 'Rehabilitation of Alacaak–Barahan Road with Tree Line Preservation, Brgy. Alacaak', type: 'road', muni: 11, brgy: 122, lat: 13.0750, lng: 120.7300, c: 'tayamaan', abc: 18_400_000, bid: 0.967, ntp: 100, days: 210, scenario: 'green' },
  { n: 8, photo: 8, name: 'Construction of River Dike with Bike Lane and Solar Street Lights, Brgy. San Luis', type: 'flood_control', muni: 6, brgy: 52, lat: 13.2400, lng: 120.6150, c: 'calavite', abc: 88_300_000, bid: 0.951, ntp: 345, days: 300, scenario: 'done_verified' },
  { n: 9, photo: 9, name: 'Construction of Revetment along Bugsanga River, Brgy. Paclolo', type: 'flood_control', muni: 5, brgy: 41, lat: 12.3300, lng: 121.1380, c: 'amnay', abc: 47_600_000, bid: 0.963, ntp: 180, days: 320, scenario: 'yellow_slip' },
  { n: 10, photo: 10, name: 'Construction of Dike Road along Amnay River, Brgy. Balao', type: 'flood_control', muni: 1, brgy: 8, lat: 13.4300, lng: 120.7350, c: 'amnay', abc: 59_900_000, bid: 0.957, ntp: 300, days: 270, scenario: 'done_awaiting' },
  { n: 11, photo: 11, name: 'Construction of Flood Control Structure along Mompong River, Brgy. Tuban', type: 'flood_control', muni: 9, brgy: 84, lat: 12.8400, lng: 120.7900, c: 'bagongpagasa', abc: 66_500_000, bid: 0.945, ntp: 400, days: 330, scenario: 'red_overdue' },
  { n: 12, photo: 12, name: 'Improvement of Paluan–Mananao Mountain Coastal Road, Brgy. Mananao', type: 'road', muni: 7, brgy: 68, lat: 13.4100, lng: 120.4750, c: 'calavite', abc: 124_000_000, bid: 0.952, ntp: 210, days: 420, scenario: 'green' },
  { n: 13, photo: 13, name: 'Concreting of Tagbac–Vigo Coastal Road, Brgy. Tagbac', type: 'road', muni: 4, brgy: 37, lat: 13.8300, lng: 120.1350, c: 'earthworks', abc: 33_900_000, bid: 0.969, ntp: 120, days: 260, scenario: 'green' },
  { n: 14, photo: 14, name: 'Construction of Slope Protection along Abra de Ilog–Mamburao Road, Brgy. Udalo', type: 'road', muni: 1, brgy: 2, lat: 13.4200, lng: 120.7300, c: 'bagongpagasa', abc: 41_300_000, bid: 0.949, ntp: 170, days: 300, scenario: 'red_finance' },
];
const DONE = ['done_verified', 'done_auditor', 'done_awaiting'];

const MATERIALS = {
  flood_control: [
    [{ name: 'Gabion box, galvanized', specification: '2 m x 1 m x 1 m', unit: 'pcs', qty: 420, price: 2850 }, { name: 'Boulders for gabion fill', specification: '6–10 in. size', unit: 'cu.m', qty: 860, price: 1450 }],
    [{ name: 'Ready-mix concrete', specification: 'Class A, 3,000 psi', unit: 'cu.m', qty: 640, price: 5650 }, { name: 'Deformed steel bar', specification: '16 mm x 6 m, Grade 40', unit: 'pcs', qty: 1800, price: 385.5 }],
    [{ name: 'Portland cement', specification: 'Type 1, 40 kg', unit: 'bags', qty: 2600, price: 265 }, { name: 'Filter cloth (geotextile)', specification: 'Non-woven, 200 gsm', unit: 'sq.m', qty: 1500, price: 92 }],
  ],
  road: [
    [{ name: 'Aggregate base course', specification: 'Item 200, 1 1/2 in. max', unit: 'cu.m', qty: 1450, price: 1180 }, { name: 'Embankment fill', specification: 'Item 104, selected borrow', unit: 'cu.m', qty: 2200, price: 520 }],
    [{ name: 'Reinforced concrete pipe culvert', specification: '910 mm dia.', unit: 'pcs', qty: 48, price: 9800 }, { name: 'Portland cement', specification: 'Type 1, 40 kg', unit: 'bags', qty: 2400, price: 265 }],
    [{ name: 'Ready-mix concrete (PCCP)', specification: '3,500 psi, 0.23 m thick', unit: 'cu.m', qty: 1300, price: 5850 }, { name: 'Dowel bars', specification: '16 mm x 0.45 m', unit: 'pcs', qty: 3200, price: 95 }],
  ],
};
MATERIALS.bridge = MATERIALS.flood_control;
MATERIALS.building = MATERIALS.road;

// ------------------------------------------------------------------ in-process API
const { createApp } = await import('../src/app.js');
const limits = await import('../src/middleware/rateLimits.js');
const anon = await import('../src/middleware/anonymousLimits.js');
let API = null;
let server = null;
const db = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } }); // reads only

const users = {};
async function signIn(key, email) {
  const r = await fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD }),
  }).then((x) => x.json());
  if (!r.access_token) throw new Error(`Sign-in failed for ${email}: ${r.error_description || r.msg || 'unknown error'}`);
  users[key] = { token: r.access_token, id: r.user.id, email };
  const me = await call(key, 'GET', '/me');
  users[key].name = me.data?.full_name ?? me.data?.profile?.full_name ?? email;
}

const LOCAL_IPS = ['127.0.0.1', '::ffff:127.0.0.1', '::1'];
async function resetLimits(userKey) {
  const keys = [...LOCAL_IPS];
  if (userKey && users[userKey]) keys.push(`u:${users[userKey].id}`);
  for (const k of keys) {
    for (const l of [limits.ipLimiter, limits.userLimiter, limits.uploadLimiter, limits.reportLimiter]) await l.resetKey(k);
  }
  for (const ip of LOCAL_IPS) {
    const a = anon.anonKey({ ip });
    for (const l of [anon.reportSubmitLimiter, anon.trackingLookupLimiter]) await l.resetKey(a);
  }
}

/** One API request as `userKey` (null = anonymous). `form` is a plain object; Buffers become files. */
async function call(userKey, method, path, { json, form, files = [], quiet = false } = {}) {
  await resetLimits(userKey);
  const headers = userKey ? { Authorization: `Bearer ${users[userKey].token}` } : {};
  let body;
  if (json) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  } else if (form || files.length) {
    body = new FormData();
    for (const [k, v] of Object.entries(form || {})) if (v != null) body.append(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
    for (const f of files) body.append(f.field, new Blob([f.buffer], { type: f.type || 'image/jpeg' }), f.name);
  }
  const res = await fetch(`${API}${path}`, { method, headers, body });
  const text = await res.text();
  let out = {};
  try {
    out = text ? JSON.parse(text) : {};
  } catch {
    out = { raw: text };
  }
  if (!res.ok) {
    const detail = out.error?.details?.map?.((d) => `${d.field}: ${d.message}`).join('; ');
    const err = new Error(`${method} ${path} → ${res.status} ${out.error?.message || text.slice(0, 200)}${detail ? ` (${detail})` : ''}`);
    err.status = res.status;
    if (!quiet) console.log(`   ✗ ${err.message}`);
    throw err;
  }
  return out;
}
/** Same as call() but logs and returns null on an error, so one refused step does not stop the seed. */
const tryCall = (...a) => call(...a).catch(() => null);

// ------------------------------------------------------------------ helpers
const usedHashes = [];
async function loadExistingHashes() {
  const { data } = await db.from('site_images').select('phash');
  for (const r of data ?? []) if (r.phash) usedHashes.push(r.phash);
}
/** A panorama whose perceptual hash is far from every other one (so the reuse checks do not fire). */
async function distinctPanorama(o) {
  for (let v = o.variant ?? 0; v < (o.variant ?? 0) + 40; v += 1) {
    const buf = await media.panorama({ ...o, variant: v, yaw: ((o.yaw ?? 0.5) + v * 0.137) % 1 });
    const h = await dHash(buf);
    if (usedHashes.every((u) => hammingDistance(u, h) > 12)) {
      usedHashes.push(h);
      return buf;
    }
  }
  throw new Error(`No distinct panorama for photo ${o.photos.join('+')}`);
}

let photoSeq = 0;
const proof = (photo, date, extra = {}) => media.sitePhoto({ photo, crop: (photoSeq += 1), stamp: `${date} ${String(8 + (photoSeq % 8)).padStart(2, '0')}:${String((photoSeq * 7) % 60).padStart(2, '0')}`, ...extra });
const jpg = (buffer, field, name) => ({ field, buffer, name, type: 'image/jpeg' });

async function uploadPanorama(p, { photos, date, final = false, captureShift = 0, northM = 18, caption, variant = 0 }) {
  const [lat, lng] = offset(p.latitude, p.longitude, northM, 12);
  const buf = await distinctPanorama({ photos, variant: variant + p.n * 3, latitude: lat, longitude: lng, capturedAt: at(addDays(date, captureShift), 9 + (variant % 5)), label: p.project_code });
  const r = await tryCall('personnel', 'POST', `/projects/${p.id}/images`, {
    form: { inspection_date: date, is_final: final ? 'true' : 'false', caption: caption || (final ? 'Final as-built 360° view (sample, converted from a site photo)' : 'Site inspection 360° view (sample, converted from a site photo)') },
    files: [jpg(buf, 'file', `${p.project_code}_${date}_360.jpg`)],
  });
  if (r) console.log(`   360° ${date}${final ? ' (final)' : ''} → flag ${r.data?.evaluation?.flag ?? '?'}`);
  return r;
}

async function uploadMoa(p, signedOn) {
  const mayor = { name: MAYORS[p.municipality_id] || 'Hon. Municipal Mayor (sample)' };
  const pdf = await media.moaPdf(p, { moaNo: `MOA-${p.project_code}-LGU`, date: signedOn, mayor, engineer: SIGNERS.approved, witness: { name: 'Liza Manalastas (sample)' } });
  return tryCall('personnel', 'POST', `/projects/${p.id}/documents`, {
    form: { title: MOA_TITLE, doc_type: 'contract', description: `Memorandum of Agreement with the Municipal Government of ${p.municipality_name} on right-of-way, permits and maintenance. SAMPLE – demo data, not an official document.`, document_date: signedOn },
    files: [{ field: 'file', buffer: pdf, name: `${p.project_code}-moa-lgu-sample.pdf`, type: 'application/pdf' }],
  });
}
const MOA_TITLE = 'Memorandum of Agreement with the LGU (SAMPLE)';

async function addFinance(p, record) {
  const r = await tryCall('personnel', 'POST', `/projects/${p.id}/finance`, { json: record });
  return r?.data?.record ?? null;
}

let receiptSeq = 100;
/** Upload a receipt image for a disbursement or expense, then let the Auditor decide (accept | return | leave). */
async function receipt(p, record, { date, items, supplier, decision = 'accept', returnNote, payee, materials = null }) {
  receiptSeq += 1;
  const total = round2(items.reduce((s, it) => s + it.qty * it.price, 0));
  const image = await media.receiptImage({
    supplier,
    docNo: `${record.record_type === 'disbursement' ? 'OR' : 'SI'}-${String(receiptSeq).padStart(6, '0')}`,
    date,
    payee,
    items,
    total,
    kind: record.record_type === 'disbursement' ? 'OFFICIAL RECEIPT' : 'SALES INVOICE',
    note: record.record_type === 'disbursement' ? `Payment for ${record.description || 'progress billing'} · ${p.project_code}` : `Delivered to site · ${p.project_code}`,
    seed: receiptSeq,
  });
  const form = { amount: total.toFixed(2), receipt_date: date, description: items.map((i) => i.desc).join(', ').slice(0, 480), includes_materials: materials ? 'true' : 'false' };
  if (materials) form.items = materials;
  const up = await tryCall('personnel', 'POST', `/projects/${p.id}/finance/${record.id}/receipts`, { form, files: [jpg(image, 'file', `receipt-${receiptSeq}.jpg`)] });
  const id = up?.data?.id;
  if (!id) return null;
  if (decision === 'accept') await tryCall('auditor', 'POST', `/finance/receipts/${id}/accept`);
  if (decision === 'return') await tryCall('auditor', 'POST', `/finance/receipts/${id}/return`, { json: { note: returnNote || 'The receipt is unreadable at the total; upload a clearer copy.' } });
  return id;
}

const signers = () => [
  { label: 'Prepared by', name: users.personnel.name, title: 'Project Engineer' },
  { label: 'Checked by', ...SIGNERS.checked },
  { label: 'Approved by', ...SIGNERS.approved },
  { label: 'Noted by', ...SIGNERS.noted },
];
/** Download a report for signing, upload the wet-signed scan, and let the Auditor decide. */
async function wetSigned({ type, project = null, filters, outcome }) {
  const body = { report_type: type, ...(project && { project_id: project.id }), ...(filters && { filters }) };
  const s = await tryCall('personnel', 'POST', '/reports/signings', { json: body });
  const signing = s?.data;
  if (!signing || outcome === 'awaiting') return signing;
  const title = { project_audit: 'Project audit report', flagged: 'Flagged projects report', financial: 'Financial report' }[type];
  const scan = (seed) => media.signedScan({ refNo: signing.ref_no, title, subtitle: project ? `${project.project_code} · ${project.name}` : 'Occidental Mindoro · all projects', date: daysAgo(2 + (seed % 5)), signatories: signers(), seed });
  const upload = async (seed) => (await tryCall('personnel', 'POST', `/reports/signings/${signing.id}/copies`, { files: [jpg(await scan(seed), 'file', `${signing.ref_no}-signed.jpg`)] }))?.data;
  const copy = await upload(Number(String(signing.ref_no).replace(/\D/g, '')) || 1);
  const copyId = copy?.id ?? copy?.copies?.[0]?.id ?? copy?.copy?.id;
  if (!copyId) return signing;
  if (outcome === 'accepted') await tryCall('auditor', 'POST', `/reports/signed-copies/${copyId}/accept`);
  if (outcome === 'returned' || outcome === 'returned_then_resubmitted') {
    await tryCall('auditor', 'POST', `/reports/signed-copies/${copyId}/return`, { json: { note: 'The "Approved by" signature is missing the date. Please have it dated and scan again.' } });
    if (outcome === 'returned_then_resubmitted') await upload(7 + copyId.length);
  }
  console.log(`   wet-signed ${type}${project ? ` ${project.project_code}` : ''}: ${signing.ref_no} → ${outcome}`);
  return signing;
}

async function citizenReport(p, category, description, photos) {
  const files = [];
  for (const ph of photos) files.push(jpg(await proof(ph, daysAgo(3)), 'proof', 'proof.jpg'));
  await resetLimits(null);
  for (const ip of LOCAL_IPS) await anon.reportProjectLimiter.resetKey(`${anon.anonKey({ ip })}:${p.id}`);
  const r = await tryCall(null, 'POST', `/public/projects/${p.id}/reports`, { form: { category, description }, files });
  return r ? (await db.from('citizen_reports').select('id').eq('project_id', p.id).order('created_at', { ascending: false }).limit(1)).data?.[0]?.id : null;
}

async function flagReview(p, decision, reason, finalFlag, auditStatus = 'verified') {
  // never replace a decision an Auditor already made on this project (it is sticky until the flag changes)
  const { data } = await db.from('projects').select('flag_review_status').eq('id', p.id).maybeSingle();
  if (['confirmed', 'overridden'].includes(data?.flag_review_status)) return null;
  return tryCall('auditor', 'POST', `/projects/${p.id}/flags/review`, { form: { decision, reason, ...(finalFlag && { final_flag: finalFlag }), audit_status: auditStatus } });
}

// ------------------------------------------------------------------ new projects
async function ensureContractors() {
  const list = (await call('personnel', 'GET', '/contractors')).data ?? [];
  const ids = {};
  for (const [key, c] of Object.entries(CONTRACTORS)) {
    const found = list.find((x) => x.name === c.name);
    ids[key] = found?.id ?? (await call('personnel', 'POST', '/contractors', { json: c })).data.id;
  }
  return ids;
}

/** Progress plan: which checklist items to tick (in order) and on what dates, to reach `targetPoints`. */
function tickPlan(checklist, phases, targetPoints, startDate, endDate) {
  const items = [];
  for (const ph of checklist) for (const it of ph.items) if (!it.checked_at && !it.is_legacy) items.push({ ...it, phase: ph });
  const chosen = [];
  let sum = 0;
  for (const it of items) {
    if (chosen.length && sum + it.points > targetPoints + 1) break; // never overshoot: the slippage is the scenario
    chosen.push(it);
    sum += it.points;
    if (sum >= targetPoints) break;
  }
  const span = Math.max(chosen.length, daysBetween(startDate, endDate));
  return chosen.map((it, i) => ({ ...it, date: addDays(startDate, Math.round(((i + 1) / chosen.length) * span)) }));
}

async function seedNewProject(def, contractorIds, agencyId) {
  const ref = `26OM-DEMO-${String(def.n).padStart(2, '0')}`;
  const existing = (await db.from('projects').select('id, project_code').eq('contract_ref_no', ref).maybeSingle()).data;
  if (existing) {
    await topUpMaterials({ ...def, ...existing });
    console.log(`• ${existing.project_code} (${ref}) already exists — skipped`);
    return { ...def, id: existing.id, project_code: existing.project_code, skipped: true };
  }
  const ntp = daysAgo(def.ntp);
  const contract = Math.round(def.abc * def.bid);
  const created = await call('personnel', 'POST', '/projects', {
    json: {
      name: def.name,
      description: `${def.name}, ${''}Occidental Mindoro. Demo project for the IPMATS presentation (SAMPLE – fictional contractor, amounts and people).`,
      project_type: def.type,
      agency_id: def.muni === 10 || def.muni === 5 || def.muni === 8 ? 6 : def.muni === 4 ? 7 : agencyId,
      contractor_id: contractorIds[def.c],
      contract_ref_no: ref,
      municipality_id: def.muni,
      barangay_id: def.brgy,
      latitude: def.lat,
      longitude: def.lng,
      approved_budget: def.abc,
      contract_amount: contract,
      notice_to_proceed: ntp,
      duration_days: def.days,
      fund_source: `GAA 2026 – Flood Control and Local Roads (sample)`,
    },
  });
  const p = { ...def, ...(await call('personnel', 'GET', `/projects/${created.data.id}`)).data, n: def.n };
  console.log(`\n• ${p.project_code}  ${p.name}  [${def.scenario}]`);
  const target = p.target_completion_date;

  // phases (the project type's template) and their default checklists
  const plan = planFromTemplate(def.type, ntp, def.days);
  await call('personnel', 'PUT', `/projects/${p.id}/phases`, { json: { phases: plan } });
  const phases = (await call('personnel', 'GET', `/projects/${p.id}/phases`)).data.phases ?? (await call('personnel', 'GET', `/projects/${p.id}/phases`)).data;
  const checklist = (await call('personnel', 'GET', `/projects/${p.id}/checklist`)).data.phases;

  // how far along: planned progress today minus the scenario's slippage
  const done = DONE.includes(def.scenario);
  const planned = computePlannedProgress({ ...p, notice_to_proceed: ntp, target_completion_date: target }, phases, new Date(`${TODAY}T12:00:00+08:00`));
  const slip = { green: 1, red_finance: 2, yellow_outdated: 2, yellow_slip: 10, red_slip: 24 }[def.scenario] ?? 0;
  const targetPoints = done ? 100 : def.scenario === 'red_overdue' ? 81 : Math.max(5, Math.round(planned - slip));
  const lastTick = done ? addDays(target, -(8 + def.n)) : def.scenario === 'red_overdue' ? daysAgo(40) : daysAgo(4);
  const ticks = tickPlan(checklist, phases, targetPoints, addDays(ntp, 6), lastTick);
  console.log(`   planned ${planned}% → reporting ${ticks.reduce((s, t) => s + t.points, 0)} pts in ${ticks.length} checklist ticks`);

  // materials for three phases, created before their phase is finished
  const mats = MATERIALS[def.type] ?? MATERIALS.road;
  const matPhases = [1, 2, 3].map((i) => checklist[i]).filter(Boolean);
  const materialIds = []; // { id, phaseId, unit price, name }
  for (const [i, ph] of matPhases.entries()) {
    for (const m of mats[i]) {
      const r = await tryCall('personnel', 'POST', `/projects/${p.id}/materials`, { json: { phase_id: ph.id, name: m.name, specification: m.specification, unit: m.unit, planned_quantity: m.qty } });
      const mid = r?.data?.material?.id ?? r?.data?.id;
      if (mid) materialIds.push({ ...m, id: mid, phaseId: ph.id });
    }
  }

  // finance: obligation + advance payment at the start
  const obligation = await addFinance(p, { record_type: 'obligation', amount: contract, record_date: addDays(ntp, -3), reference_no: `ORS-${p.project_code}-01`, description: 'Obligation of the contract amount (ORS)' });
  const advance = await addFinance(p, { record_type: 'disbursement', amount: round2(contract * 0.15), record_date: addDays(ntp, 12), reference_no: `DV-${p.project_code}-01`, description: '15% advance payment (with surety bond)' });
  const contractor = CONTRACTORS[def.c];
  if (advance) await receipt(p, advance, { date: addDays(ntp, 14), supplier: contractor, payee: 'DPWH Occidental Mindoro DEO', items: [{ desc: '15% advance payment', qty: 1, unit: 'lot', price: advance.amount }], decision: 'accept' });
  void obligation;

  // ticks, with material deliveries / usage before each tick of a phase that has materials
  let pts = 0;
  let billed = 0.15;
  const billingAt = def.scenario === 'red_finance' ? [0.1, 0.25, 0.4] : [0.3, 0.55, 0.8, 1.0];
  let billingNo = 1;
  let expenseNo = 0;
  for (const [i, t] of ticks.entries()) {
    const phaseMats = materialIds.filter((m) => m.phaseId === t.phase.id);
    for (const m of phaseMats) {
      const qty = Math.max(1, Math.round((m.qty / Math.max(1, t.phase.items.length)) * 1000) / 1000);
      const photos = [jpg(await proof(def.photo, t.date), 'photos', 'delivery.jpg')];
      await tryCall('personnel', 'POST', `/projects/${p.id}/materials/${m.id}/entries`, {
        form: { entry_date: addDays(t.date, -1), entry_type: 'usage', quantity: String(qty), note: `${m.name} installed (${t.phase.name})` },
        files: photos,
      });
    }
    // one material purchase (expense) with an itemized receipt per material phase, on its first tick
    if (phaseMats.length && t.phase.items[0]?.id === t.id) {
      expenseNo += 1;
      const lines = phaseMats.map((m) => ({ m, qty: Math.round(m.qty * 0.5), price: m.price }));
      const amount = round2(lines.reduce((s, l) => s + l.qty * l.price, 0));
      const exp = await addFinance(p, { record_type: 'expense', amount, record_date: addDays(t.date, -3), reference_no: `PO-${p.project_code}-${expenseNo}`, description: `Materials for ${t.phase.name} (partial delivery)` });
      if (exp) {
        const decision = def.scenario === 'red_finance' && expenseNo === 2 ? 'return' : def.scenario === 'yellow_slip' && expenseNo === 2 ? 'submitted' : 'accept';
        await receipt(p, exp, {
          date: addDays(t.date, -2),
          supplier: SUPPLIERS[(def.n + expenseNo) % SUPPLIERS.length],
          payee: contractor.name,
          items: lines.map((l) => ({ desc: `${l.m.name}, ${l.m.specification}`, qty: l.qty, unit: l.m.unit, price: l.price })),
          materials: lines.map((l) => ({ phase_material_id: l.m.id, purchase_quantity: l.qty, unit_price: l.price })),
          decision,
          returnNote: 'The quantity on the receipt does not match the delivery receipt for the boulders. Attach the delivery receipt.',
        });
      }
    }
    const photos = [];
    for (let k = 0; k < 1 + ((i + def.n) % 3); k += 1) photos.push(jpg(await proof(def.photo, t.date), 'photos', `proof-${k + 1}.jpg`));
    const tick = await tryCall('personnel', 'POST', `/projects/${p.id}/checklist/${t.id}/check`, { form: { report_date: t.date, note: `Done: ${t.description.slice(0, 120)}` }, files: photos });
    if (!tick) continue;
    pts += t.points;
    // progress billings as the work passes each milestone (red_finance: paid ahead of the work)
    while (billingNo <= billingAt.length && pts / 100 >= billingAt[billingNo - 1] - (def.scenario === 'red_finance' ? 0.1 : 0)) {
      const pct = def.scenario === 'red_finance' ? [0.3, 0.25, 0.2][billingNo - 1] : Math.max(0, billingAt[billingNo - 1] - billed - 0.05);
      billingNo += 1;
      if (pct <= 0.01) continue;
      billed += pct;
      const d = await addFinance(p, { record_type: 'disbursement', amount: round2(contract * pct), record_date: addDays(t.date, 9), reference_no: `DV-${p.project_code}-${String(billingNo).padStart(2, '0')}`, description: `Progress billing no. ${billingNo - 1}` });
      const decision = def.scenario === 'red_finance' ? (billingNo === 3 ? 'return' : 'submitted') : billingNo === billingAt.length + 1 && !done ? 'submitted' : 'accept';
      if (d && addDays(t.date, 11) <= TODAY) await receipt(p, d, { date: minDate(addDays(t.date, 11), TODAY), supplier: contractor, payee: 'DPWH Occidental Mindoro DEO', items: [{ desc: `Progress billing no. ${billingNo - 1}`, qty: 1, unit: 'lot', price: d.amount }], decision, returnNote: 'The official receipt amount does not match the disbursement voucher. Please check and re-upload.' });
    }
  }

  // 360° images: an early one and a recent one (or the final as-built for finished works)
  const early = maxDate(addDays(ntp, 20), addDays(lastTick, -70));
  await uploadPanorama(p, { photos: [def.photo, ((def.photo + 4) % 14) + 1], date: early, variant: 1 });
  if (done) {
    await uploadPanorama(p, { photos: [def.photo], date: lastTick, final: true, variant: 2 });
  } else if (def.scenario === 'yellow_outdated') {
    await uploadPanorama(p, { photos: [def.photo], date: daysAgo(46), variant: 2 });
  } else {
    await uploadPanorama(p, { photos: [def.photo], date: daysAgo(2 + (def.n % 6)), variant: 2 });
  }

  // documents: the MOA with the LGU
  await uploadMoa(p, addDays(ntp, -20));
  return p;
}

/** An existing demo project whose materials have no entries yet: add usage entries (with photos) and one
 *  itemized materials purchase on each phase that is not finished. */
async function topUpMaterials(p) {
  const list = (await tryCall('personnel', 'GET', `/projects/${p.id}/materials`))?.data;
  const phases = (await tryCall('personnel', 'GET', `/projects/${p.id}/checklist`))?.data?.phases ?? [];
  const mats = (Array.isArray(list) ? list : list?.materials ?? list?.phases?.flatMap((ph) => ph.materials ?? []) ?? []);
  if (!mats.length || mats.some((m) => m.entries?.length)) return;
  const contractor = CONTRACTORS[p.c];
  let k = 0;
  for (const ph of phases.filter((x) => !x.complete)) {
    const here = mats.filter((m) => m.phase_id === ph.id);
    if (!here.length) continue;
    k += 1;
    const lines = here.map((m) => ({ m, qty: Math.round(Number(m.planned_quantity) * 0.4), price: (MATERIALS[p.type] ?? MATERIALS.road).flat().find((x) => x.name === m.name)?.price ?? 500 }));
    const date = daysAgo(18 + k * 5);
    const exp = await addFinance(p, { record_type: 'expense', amount: round2(lines.reduce((s, l) => s + l.qty * l.price, 0)), record_date: date, reference_no: `PO-${p.project_code}-${k}`, description: `Materials for ${ph.name} (partial delivery)` });
    if (exp) await receipt(p, exp, { date: addDays(date, 1), supplier: SUPPLIERS[(p.n + k) % SUPPLIERS.length], payee: contractor.name, items: lines.map((l) => ({ desc: `${l.m.name}, ${l.m.specification}`, qty: l.qty, unit: l.m.unit, price: l.price })), materials: lines.map((l) => ({ phase_material_id: l.m.id, purchase_quantity: l.qty, unit_price: l.price })), decision: k === 1 ? 'accept' : 'submitted' });
    for (const m of here) {
      for (const d of [addDays(date, 3), addDays(date, 12)]) {
        await tryCall('personnel', 'POST', `/projects/${p.id}/materials/${m.id}/entries`, {
          form: { entry_date: d, entry_type: 'usage', quantity: String(Math.round(Number(m.planned_quantity) * 0.15)), note: `${m.name} installed (${ph.name})` },
          files: [jpg(await proof(p.photo, d), 'photos', 'delivery.jpg')],
        });
      }
    }
    console.log(`   materials topped up on "${ph.name}"`);
  }
}

// ------------------------------------------------------------------ old projects (added to, never removed)
const OLD_PHOTOS = { road: [7, 12, 13, 5, 14], bridge: [9, 10, 2, 11], flood_control: [4, 6, 3, 1, 8], building: [8, 5], other: [7] };
async function seedOldProject(p, i) {
  const docs = (await tryCall('personnel', 'GET', `/projects/${p.id}/documents`))?.data ?? [];
  if (docs.some((d) => d.title === MOA_TITLE)) {
    console.log(`• ${p.project_code} already has the demo data — skipped`);
    return p;
  }
  console.log(`\n• ${p.project_code}  ${p.name}  (existing, ${p.current_flag})`);
  const list = OLD_PHOTOS[p.project_type] ?? OLD_PHOTOS.other;
  const photo = list[i % list.length];
  const second = list[(i + 1) % list.length];
  const completed = p.status === 'completed';
  const ntp = p.notice_to_proceed;

  // a real-photo 360° view, keeping the project's own scenario (26OM0141 far from the site, 26OM0219 outdated,
  // 26OM0138 camera date off) so the flags they demonstrate stay as they are
  if (ntp && ntp <= TODAY) {
    const date = completed ? p.actual_completion_date || daysAgo(30) : p.project_code === '26OM0219' ? daysAgo(45) : maxDate(ntp, daysAgo(3 + (i % 5)));
    await uploadPanorama({ ...p, n: 40 + i }, {
      photos: [photo, second],
      date,
      northM: p.project_code === '26OM0141' ? 900 : 18,
      captureShift: p.project_code === '26OM0138' ? -15 : 0,
      variant: 5 + i,
      caption: completed ? 'As-built 360° view (sample, converted from a site photo)' : undefined,
    });
  }

  // materials with delivery photos on the phase under way
  if (!completed && ntp && ntp <= TODAY) {
    const checklist = (await tryCall('personnel', 'GET', `/projects/${p.id}/checklist`))?.data?.phases ?? [];
    const open = checklist.find((ph) => Number(ph.points ?? 0) < Number(ph.weight)) ?? null;
    if (open) {
      const mats = (MATERIALS[p.project_type] ?? MATERIALS.road)[i % 3];
      for (const m of mats) {
        const r = await tryCall('personnel', 'POST', `/projects/${p.id}/materials`, { json: { phase_id: open.id, name: m.name, specification: m.specification, unit: m.unit, planned_quantity: Math.round(m.qty * 0.6) } });
        const mid = r?.data?.material?.id ?? r?.data?.id;
        if (!mid) continue;
        for (const k of [0, 1]) {
          const d = maxDate(ntp, daysAgo(20 - k * 12));
          await tryCall('personnel', 'POST', `/projects/${p.id}/materials/${mid}/entries`, {
            form: { entry_date: d, entry_type: 'usage', quantity: String(Math.round(m.qty * 0.12)), note: `${m.name} delivered and installed (${open.name})` },
            files: [jpg(await proof(photo, d), 'photos', 'delivery.jpg')],
          });
        }
      }
      console.log(`   materials added to phase "${open.name}"`);
    }
  }

  // receipts with images on its disbursements and expenses that have none yet
  const fin = (await tryCall('personnel', 'GET', `/projects/${p.id}/finance`))?.data ?? [];
  const records = (Array.isArray(fin) ? fin : fin.records ?? []).filter((r) => ['disbursement', 'expense'].includes(r.record_type) && !(r.receipts?.length));
  const contractorName = p.contractor_name || 'Contractor (sample)';
  for (const [k, r] of records.slice(0, 3).entries()) {
    const supplier = r.record_type === 'disbursement' ? { name: contractorName, address: `${p.municipality_name}, Occidental Mindoro`, tin: '000-000-000-000' } : SUPPLIERS[(i + k) % SUPPLIERS.length];
    const decision = ['accept', 'accept', 'submitted', 'return'][(i + k) % 4];
    await receipt(p, r, {
      date: minDate(addDays(r.record_date, 2), TODAY),
      supplier,
      payee: r.record_type === 'disbursement' ? 'DPWH Occidental Mindoro DEO' : contractorName,
      items: [{ desc: r.description || (r.record_type === 'disbursement' ? 'Progress billing' : 'Construction materials'), qty: 1, unit: 'lot', price: Number(r.amount) }],
      decision,
    });
  }
  if (records.length) console.log(`   ${Math.min(3, records.length)} receipt(s) with images`);

  await uploadMoa(p, ntp ? addDays(ntp, -20) : daysAgo(30));
  return p;
}

// ------------------------------------------------------------------ main
async function main() {
  if (DRY) {
    const out = join(process.cwd(), 'demo-preview');
    await mkdir(out, { recursive: true });
    console.log(`Dry run: no data is written. Sample images go to ${out}\n`);
    for (const d of NEW_PROJECTS) {
      console.log(`${String(d.n).padStart(2)}. ${d.scenario.padEnd(16)} ${CONTRACTORS[d.c].name.padEnd(34)} ${d.name}`);
      await writeFile(join(out, `pano-${d.n}.jpg`), await media.panorama({ photos: [d.photo, ((d.photo + 4) % 14) + 1], variant: d.n, latitude: d.lat, longitude: d.lng, capturedAt: at(TODAY) }));
    }
    await writeFile(join(out, 'site-photo.jpg'), await proof(3, TODAY));
    await writeFile(join(out, 'receipt.jpg'), await media.receiptImage({ supplier: SUPPLIERS[0], docNo: 'SI-000001', date: TODAY, payee: CONTRACTORS.calavite.name, items: [{ desc: 'Portland cement Type 1, 40 kg', qty: 400, unit: 'bags', price: 265 }], total: 106000, seed: 1 }));
    await writeFile(join(out, 'signed-scan.jpg'), await media.signedScan({ refNo: 'SR-DRY-RUN', title: 'Project audit report', subtitle: 'Dry run', date: TODAY, signatories: [{ label: 'Prepared by', name: 'Engr. Jose Reyes', title: 'Project Engineer' }, { label: 'Checked by', ...SIGNERS.checked }, { label: 'Approved by', ...SIGNERS.approved }], seed: 1 }));
    return;
  }

  server = createApp().listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  API = `http://127.0.0.1:${server.address().port}/api`;
  const health = await fetch(`${API}/health`).then((r) => r.json());
  if (!health.writes) throw new Error('The API is read-only: put SUPABASE_SERVICE_ROLE_KEY in server/.env.');
  console.log(`Seeding ${SUPABASE_URL} (today ${TODAY}) …`);

  await signIn('personnel', process.env.SEED_PERSONNEL || 'personnel@dpwh360.local');
  await signIn('auditor', process.env.SEED_AUDITOR || 'auditor@dpwh360.local');
  await signIn('pacc', process.env.SEED_PACC || 'pacc@dpwh360.local');
  await loadExistingHashes();

  const byN = {};
  if (ONLY !== 'old') {
    const contractorIds = await ensureContractors();
    for (const def of NEW_PROJECTS.filter((d) => !PICK || PICK.has(d.n))) {
      try {
        byN[def.n] = await seedNewProject(def, contractorIds, 2);
      } catch (err) {
        console.log(`   ✗ project ${def.n} stopped: ${err.message}`);
      }
    }
  }

  let old = [];
  if (ONLY !== 'new') {
    const { data } = await db.from('v_project_summary').select('*').order('project_code');
    old = (data ?? []).filter((p) => !String(p.contract_ref_no ?? '').startsWith('26OM-DEMO-'));
    for (const [i, p] of old.entries()) {
      if (PART && i % PART[1] !== PART[0]) continue;
      try {
        await seedOldProject(p, i);
      } catch (err) {
        console.log(`   ✗ ${p.project_code} stopped: ${err.message}`);
      }
    }
  }

  const fresh = Object.values(byN).filter((p) => p && !p.skipped);
  if (fresh.length) await reviewsCasesAndSignatures(byN);
  if (ONLY !== 'new' && old.length && !NO_DECISIONS) await oldProjectDecisions(old);

  console.log('\nDone. Open the Admin, DPWH, Auditor, PACC and public portals to see the demo data.');
}

/** After all uploads: completion verifications, PACC cases and reports, flag reviews and wet-signed reports. */
async function reviewsCasesAndSignatures(byN) {
  console.log('\n— Completion verification, PACC, flag reviews, wet-signed reports —');
  const P = (n) => (byN[n] && !byN[n].skipped ? byN[n] : null);
  // completion: 2 and 8 verified by both (→ 100%), 5 by the Auditor only, 10 awaiting
  for (const n of [2, 8]) {
    if (!P(n)) continue;
    await tryCall('auditor', 'POST', `/projects/${P(n).id}/completion-verification`, { json: { decision: 'verified', note: 'Joint inspection done; works complete per plans and the punch list is cleared.' } });
    await tryCall('pacc', 'POST', `/pacc/projects/${P(n).id}/completion-verification`, { json: { decision: 'verified', note: 'No open complaints; site validated against the 360° as-built view.' } });
  }
  if (P(5)) {
    await tryCall('auditor', 'POST', `/projects/${P(5).id}/completion-verification`, { json: { decision: 'verified', note: 'Completion validated during the final inspection.' } });
    await tryCall('pacc', 'POST', `/pacc/projects/${P(5).id}/completion-verification`, { json: { decision: 'not_yet', note: 'Waiting for the barangay certificate of completion before PACC signs off.' } });
  }

  // citizen reports and PACC cases
  const reports = {};
  const report = async (n, category, text, photos) => {
    if (!P(n)) return;
    const id = await citizenReport(P(n), category, text, photos);
    if (id) (reports[n] ??= []).push(id);
  };
  await report(6, 'work_not_done', 'Halos walang trabaho sa dike nitong nakaraang dalawang buwan. Nakatengga lang ang backhoe at kakaunti ang tauhan sa site.', [6, 3]);
  await report(6, 'substandard_materials', 'Mukhang manipis ang concrete sa slope at may mga bitak na agad kahit bago pa lang ibinuhos. Pakisuri po.', [6]);
  await report(11, 'work_not_done', 'Lampas na sa target date pero hindi pa tapos ang flood control. Nagbaha ulit sa Tuban noong nakaraang bagyo.', [11]);
  await report(14, 'overpricing_or_ghost', 'Nakalagay sa billboard na malaki na ang nabayaran pero kalahati pa lang ng slope protection ang nagagawa.', [14]);
  await report(3, 'photo_mismatch', 'Ang larawan sa portal ay parang hindi tugma sa itsura ng site ngayon; may bahaging wala pang revetment.', [3]);
  await report(7, 'other', 'Sana po ay maglagay ng warning signs sa may kurbada habang inaayos ang kalsada; madilim sa gabi.', [7]);
  await report(12, 'substandard_materials', 'May mga gumuguhong bato sa gilid ng bagong kalsada sa Mananao pagkatapos ng ulan.', [12]);

  // PACC reviews projects 6, 11, 14, 3, 12 (their received reports become "under review")
  for (const n of [6, 11, 14, 3, 12]) if (P(n)) await tryCall('pacc', 'GET', `/pacc/projects/${P(n).id}`);
  // 7 stays "received" (not opened yet)

  const caseDoc = async (caseId, p, text) => {
    const pdf = await media.complaintPdf(p, { caseRef: `PACC-${p.project_code}`, date: daysAgo(12), complainant: 'Concerned residents of the barangay (names withheld, sample)', allegations: text });
    await tryCall('pacc', 'POST', `/pacc/cases/${caseId}/documents`, { form: { title: 'Complaint-affidavit summary (SAMPLE)' }, files: [{ field: 'file', buffer: pdf, name: `complaint-${p.project_code}-sample.pdf`, type: 'application/pdf' }] });
  };
  if (P(6)) {
    const cs = (await tryCall('pacc', 'POST', `/pacc/projects/${P(6).id}/cases`, { json: { contractor_id: P(6).contractor_id, charges: 'Severe slippage (24 points behind) with idle equipment and thin concrete on the dike slope reported by residents. Possible violation of the contract and of R.A. 3019 Sec. 3(e).', report_ids: reports[6] ?? [] } }))?.data;
    if (cs) {
      await tryCall('pacc', 'POST', `/pacc/cases/${cs.id}/notes`, { json: { body: 'Site validation scheduled with the DEO project engineer. Requested the contractor\'s manpower and equipment logs.' } });
      await caseDoc(cs.id, P(6), 'Residents report that works on the dike stopped for about two months while the backhoe stayed idle, and that newly poured slope concrete already shows cracks.');
      console.log(`   PACC case on ${P(6).project_code}: under investigation`);
    }
  }
  if (P(11)) {
    const cs = (await tryCall('pacc', 'POST', `/pacc/projects/${P(11).id}/cases`, { json: { contractor_id: P(11).contractor_id, charges: 'Failure to complete the flood control structure by the target date; the area flooded again during the last typhoon. Possible gross neglect and breach of contract.', report_ids: reports[11] ?? [] } }))?.data;
    if (cs) {
      await tryCall('pacc', 'PATCH', `/pacc/cases/${cs.id}`, { json: { status: 'case_filed', show_public: true } });
      await tryCall('pacc', 'POST', `/pacc/cases/${cs.id}/notes`, { json: { body: 'Complaint filed with the Office of the Ombudsman (sample docket no. OMB-DEMO-2026-0112).' } });
      await caseDoc(cs.id, P(11), 'The structure was due weeks ago but remains unfinished; flooding returned to Brgy. Tuban during the last typhoon.');
      console.log(`   PACC case on ${P(11).project_code}: case filed (shown to the public)`);
    }
  }
  if (P(14)) {
    const cs = (await tryCall('pacc', 'POST', `/pacc/projects/${P(14).id}/cases`, { json: { contractor_id: P(14).contractor_id, charges: 'Payments released well ahead of the physical accomplishment of the slope protection works.', report_ids: reports[14] ?? [] } }))?.data;
    if (cs) {
      await tryCall('pacc', 'PATCH', `/pacc/cases/${cs.id}`, { json: { status: 'case_filed' } });
      await tryCall('pacc', 'POST', `/pacc/cases/${cs.id}/notes`, { json: { body: 'The DEO withheld the next billing and the contractor submitted a catch-up schedule. Refund of the excess payment confirmed by the cashier.' } });
      await tryCall('pacc', 'PATCH', `/pacc/cases/${cs.id}`, { json: { status: 'resolved' } });
      console.log(`   PACC case on ${P(14).project_code}: resolved (closed)`);
    }
  }
  // close the two reviewed reports that are not part of a case
  for (const [n, outcome] of [[12, 'invalid'], [3, 'valid']]) {
    for (const id of reports[n] ?? []) await tryCall('pacc', 'POST', `/pacc/reports/${id}/close`, { json: { outcome } });
  }

  // flag reviews by the Auditor (some left pending on purpose: 3, 13, 9)
  const review = async (n, decision, reason, finalFlag) => P(n) && (await flagReview(P(n), decision, reason, finalFlag));
  await review(1, 'confirm', 'On schedule; 360° views and checklist photos match the site. Receipts liquidated.');
  await review(7, 'confirm', 'Validated on site: road works on track and documented.');
  await review(12, 'confirm', 'On track. Slope erosion reported by a resident was checked and is outside the project limits.');
  await review(6, 'confirm', 'Severe slippage confirmed during the site visit; referred to PACC.');
  await review(11, 'confirm', 'Target date passed without completion; confirmed Red.');
  await review(14, 'confirm', 'Disbursements far ahead of the physical accomplishment; confirmed Red pending the refund.');
  await review(4, 'confirm', 'The latest 360° view is more than 30 days old. The project engineer was told to upload a new view at the next inspection.');

  // wet-signed reports
  const plan = [
    [1, 'accepted'], [2, 'accepted'], [8, 'accepted'], [5, 'accepted'], [7, 'accepted'],
    [6, 'returned'], [11, 'returned_then_resubmitted'], [3, 'submitted'], [10, 'submitted'], [12, 'awaiting'], [13, 'awaiting'],
  ];
  for (const [n, outcome] of plan) if (P(n)) await wetSigned({ type: 'project_audit', project: P(n), outcome });
  if (!PICK) {
    await wetSigned({ type: 'flagged', filters: { flag: 'flagged' }, outcome: 'accepted' });
    await wetSigned({ type: 'financial', filters: {}, outcome: 'submitted' });
  }
}

async function oldProjectDecisions(old) {
  console.log('\n— Existing projects: completion, flag reviews, wet-signed reports —');
  const by = Object.fromEntries(old.map((p) => [p.project_code, p]));
  if (by['25OM0214']) {
    await tryCall('auditor', 'POST', `/projects/${by['25OM0214'].id}/completion-verification`, { json: { decision: 'verified', note: 'Bridge load test passed; as-built matches the plans.' } });
    await tryCall('pacc', 'POST', `/pacc/projects/${by['25OM0214'].id}/completion-verification`, { json: { decision: 'verified', note: 'No complaints on record; verified.' } });
  }
  if (by['25OM0405']) await tryCall('auditor', 'POST', `/projects/${by['25OM0405'].id}/completion-verification`, { json: { decision: 'verified', note: 'Evacuation center inspected and accepted.' } });
  for (const code of ['26OM0308', '26OM0315']) if (by[code]) await flagReview(by[code], 'confirm', 'Site and documents checked; progress matches the reported accomplishment.');
  for (const code of ['26OM0141', '26OM0130']) if (by[code]) await flagReview(by[code], 'confirm', 'Photo problems confirmed on review; the project engineer was asked to re-shoot on site.');
  if (by['26OM0219']) {
    const id = await citizenReport(by['26OM0219'], 'photo_mismatch', 'Matagal nang walang bagong larawan ang Dayap Bridge sa portal pero may ginagawa naman sa site.', [9]);
    if (id) {
      await tryCall('pacc', 'GET', `/pacc/projects/${by['26OM0219'].id}`);
      await tryCall('pacc', 'POST', `/pacc/reports/${id}/close`, { json: { outcome: 'duplicate' } });
    }
  }
  const signPlan = [['25OM0214', 'accepted'], ['26OM0308', 'accepted'], ['26OM0115', 'returned'], ['26OM0315', 'submitted'], ['26OM0207', 'awaiting']];
  for (const [code, outcome] of signPlan) if (by[code]) await wetSigned({ type: 'project_audit', project: by[code], outcome });
}

try {
  await main();
} finally {
  server?.close();
}
process.exit(0);
