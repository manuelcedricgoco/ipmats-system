/**
 * Demo media for the demo seed (scripts/seed-demo.mjs): every picture and PDF the seed uploads.
 *
 *   panorama()        a 2:1 equirectangular "360°" image made from an ordinary site photo: the photo in front,
 *                     a mirrored copy behind, blurred sky and ground, with GPS + capture date in the EXIF
 *   sitePhoto()       a cropped, time-stamped site photo (checklist proof, material deliveries, citizen proof)
 *   receiptImage()    a photographed paper receipt of a fictional supplier
 *   signedScan()      a scanned, hand-signed report page with fictional signatories
 *   moaPdf()          a Memorandum of Agreement between the DPWH office and the LGU
 *   complaintPdf()    a complaint-affidavit summary for a PACC case
 *
 * Everything is marked SAMPLE / DEMO so it cannot pass as a real record: the receipts and scans carry a
 * diagonal "SAMPLE – DEMO DATA" watermark, the panoramas say so in the nadir (the ground under the camera).
 */
import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import piexif from 'piexifjs';
import sharp from 'sharp';
import { COLORS, Report, fmt } from '../src/services/pdfLayout.js';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PHOTO_DIR = process.env.DEMO_PHOTOS_DIR || join(HERE, 'assets', 'demo-site-photos');
export const SAMPLE_MARK = 'SAMPLE – DEMO DATA';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const peso = (n) => Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Small deterministic random numbers, so a run makes the same pictures for the same seed. */
export function rng(seed) {
  let s = (Number(seed) * 2654435761) % 4294967296 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const photoCache = new Map();
export async function loadPhoto(n) {
  if (!photoCache.has(n)) photoCache.set(n, await readFile(join(PHOTO_DIR, `${n}.jpg`)));
  return photoCache.get(n);
}

// ---------------------------------------------------------------- EXIF
const toRational = (deg) => {
  const a = Math.abs(deg);
  const d = Math.floor(a);
  const m = Math.floor((a - d) * 60);
  const s = Math.round(((a - d) * 60 - m) * 60 * 1000);
  return [[d, 1], [m, 1], [s, 1000]];
};

/** JPEG with Make/Model, DateTimeOriginal (local PH time 'YYYY-MM-DD HH:MM:SS') and GPS, like a 360° camera writes. */
export function withExif(jpeg, { latitude, longitude, capturedAt, make = 'IPMATS demo', model = 'Converted site photo (SAMPLE)' }) {
  const exif = { '0th': { [piexif.ImageIFD.Make]: make, [piexif.ImageIFD.Model]: model }, Exif: {}, GPS: {} };
  if (capturedAt) {
    const stamp = capturedAt.replace(/-/g, ':');
    exif.Exif[piexif.ExifIFD.DateTimeOriginal] = stamp;
    exif.Exif[piexif.ExifIFD.DateTimeDigitized] = stamp;
  }
  if (latitude != null && longitude != null) {
    exif.GPS[piexif.GPSIFD.GPSLatitudeRef] = latitude >= 0 ? 'N' : 'S';
    exif.GPS[piexif.GPSIFD.GPSLatitude] = toRational(latitude);
    exif.GPS[piexif.GPSIFD.GPSLongitudeRef] = longitude >= 0 ? 'E' : 'W';
    exif.GPS[piexif.GPSIFD.GPSLongitude] = toRational(longitude);
  }
  return Buffer.from(piexif.insert(piexif.dump(exif), jpeg.toString('binary')), 'binary');
}

// ---------------------------------------------------------------- 360° panorama
/**
 * A 2:1 equirectangular image from ordinary photos. `photos` is [front, back?]: the front photo sits at
 * `yaw` (0–1 of the width), the back photo (or the mirrored front) 180° behind it; the rest of the sphere is
 * a heavily blurred stretch of the same photos, so the viewer shows the real photo when looking ahead and a
 * soft continuation all around. `variant` changes the framing (crop, zoom, mirroring) so two panoramas of the
 * same site never look like the same file.
 */
export async function panorama({ photos, yaw = 0.5, variant = 0, latitude, longitude, capturedAt, label = '', width = 2048 }) {
  const W = width;
  const H = width / 2;
  const r = rng(variant + 17);
  const front = await loadPhoto(photos[0]);
  const back = await loadPhoto(photos[1] ?? photos[0]);

  // framing: crop a window of the photo (zoom 1–1.35) at a varying position, optionally mirrored
  const frame = async (buf, flip, zoomSeed) => {
    const meta = await sharp(buf).metadata();
    const zoom = 1 + zoomSeed * 0.35;
    const cw = Math.round(meta.width / zoom);
    const ch = Math.round(meta.height / zoom);
    const left = Math.round((meta.width - cw) * r());
    const top = Math.round((meta.height - ch) * r());
    let img = sharp(buf).extract({ left, top, width: cw, height: ch });
    if (flip) img = img.flop();
    const h = Math.round(H * 0.74);
    const w = Math.round((cw / ch) * h);
    return { buf: await img.resize(w, h, { kernel: 'lanczos3' }).modulate({ brightness: 0.96 + r() * 0.08 }).toBuffer(), w, h };
  };
  const f = await frame(front, variant % 2 === 1, r());
  const b = await frame(back, photos[1] == null ? variant % 2 === 0 : r() > 0.5, r());

  // background: the two photos stretched around the whole sphere and blurred
  const stretch = async (buf, flip) => {
    let img = sharp(buf).resize(Math.round(W / 2), H, { fit: 'fill' });
    if (flip) img = img.flop();
    return img.png().toBuffer();
  };
  const bgA = await stretch(front, false);
  const bgB = await stretch(back, true);
  // a periodic strip [A B A B A B] blurred as a whole, then a window of one full turn, so the blur has no
  // seam anywhere and photo A's blur sits behind the front photo (at `yaw`)
  const strip = await sharp({ create: { width: W * 3, height: H, channels: 3, background: '#8aa8c4' } })
    .composite([0, 1, 2].flatMap((k) => [
      { input: bgA, left: k * W, top: 0 },
      { input: bgB, left: k * W + W / 2, top: 0 },
    ]))
    .png()
    .toBuffer()
    .then((buf) => sharp(buf).blur(48).png().toBuffer());
  const offset = W + ((((W / 4 - yaw * W) % W) + W) % W);
  const rolled = await sharp(strip).extract({ left: Math.round(offset), top: 0, width: W, height: H }).png().toBuffer();

  // soft edges on the sharp photos so they melt into the blur
  const feather = async ({ buf, w, h }) => {
    const alpha = Buffer.alloc(w * h);
    const fx = w * 0.2;
    const fy = h * 0.16;
    const ease = (t) => (t >= 1 ? 1 : t * t * (3 - 2 * t));
    for (let y = 0; y < h; y += 1) {
      const ay = ease(Math.min(y, h - 1 - y) / fy);
      for (let x = 0; x < w; x += 1) alpha[y * w + x] = Math.round(255 * ay * ease(Math.min(x, w - 1 - x) / fx));
    }
    return sharp(buf).joinChannel(alpha, { raw: { width: w, height: h, channels: 1 } }).png().toBuffer();
  };
  const place = (img, centerX) => {
    const left = Math.round(((centerX % 1) + 1) % 1 * W - img.w / 2);
    const top = Math.round(H * 0.5 - img.h * 0.52);
    const pieces = [];
    // wrap around the 0°/360° seam
    if (left < 0) pieces.push({ x: left + W }, { x: left });
    else if (left + img.w > W) pieces.push({ x: left }, { x: left - W });
    else pieces.push({ x: left });
    return pieces.filter((p) => p.x < W && p.x + img.w > 0).map((p) => ({ ...p, top }));
  };
  const fA = { ...f, buf: await feather(f) };
  const bA = { ...b, buf: await feather(b) };
  const overlays = [];
  for (const [img, x] of [
    [bA, yaw + 0.5],
    [fA, yaw],
  ]) {
    for (const p of place(img, x)) {
      const cutLeft = Math.max(0, -p.x);
      const cutRight = Math.max(0, p.x + img.w - W);
      const piece = await sharp(img.buf).extract({ left: cutLeft, top: 0, width: img.w - cutLeft - cutRight, height: img.h }).toBuffer();
      overlays.push({ input: piece, left: Math.max(0, p.x), top: p.top });
    }
  }
  // nadir label (the ground right under the camera, as 360° cameras stamp their logo)
  const nadir = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
    <rect x="0" y="${H - 70}" width="${W}" height="70" fill="#1f2a33" fill-opacity="0.55"/>
    <text x="${W / 2}" y="${H - 28}" font-family="Arial, sans-serif" font-size="26" font-weight="700" fill="#ffffff" fill-opacity="0.85" text-anchor="middle">${esc(SAMPLE_MARK)} · 360° view converted from a site photo${label ? ` · ${esc(label)}` : ''}</text>
  </svg>`);
  overlays.push({ input: nadir, left: 0, top: 0 });
  const jpeg = await sharp(rolled).composite(overlays).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
  return withExif(jpeg, { latitude, longitude, capturedAt, model: 'Converted 360° view (SAMPLE)' });
}

// ---------------------------------------------------------------- site photos
/** A cropped site photo with a camera-style date stamp (bottom right) and a small SAMPLE tag. */
export async function sitePhoto({ photo, crop = 0, stamp = '', width = 1280, latitude, longitude, capturedAt }) {
  const buf = await loadPhoto(photo);
  const meta = await sharp(buf).metadata();
  const r = rng(photo * 31 + crop * 7);
  const zoom = 1.25 + r() * 0.6;
  const cw = Math.round(meta.width / zoom);
  const ch = Math.round(Math.min(meta.height, cw * 0.75));
  const left = Math.round((meta.width - cw) * r());
  const top = Math.round((meta.height - ch) * r());
  const height = Math.round(width * 0.75);
  let img = sharp(buf).extract({ left, top, width: cw, height: ch }).resize(width, height, { fit: 'cover', kernel: 'lanczos3' });
  if (crop % 3 === 2) img = img.flop();
  img = img.modulate({ brightness: 0.95 + r() * 0.1, saturation: 0.95 + r() * 0.15 }).sharpen();
  const overlay = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">
    <text x="${width - 24}" y="${height - 26}" font-family="Consolas, monospace" font-size="30" font-weight="700" fill="#ffb02e" stroke="#000" stroke-width="1" text-anchor="end">${esc(stamp)}</text>
    <text x="20" y="${height - 24}" font-family="Arial, sans-serif" font-size="20" fill="#ffffff" fill-opacity="0.8">${esc(SAMPLE_MARK)}</text>
  </svg>`);
  const jpeg = await img.composite([{ input: overlay, left: 0, top: 0 }]).jpeg({ quality: 82, mozjpeg: true }).toBuffer();
  return latitude != null || capturedAt ? withExif(jpeg, { latitude, longitude, capturedAt, make: 'IPMATS demo', model: 'Site camera (SAMPLE)' }) : jpeg;
}

// ---------------------------------------------------------------- signatures
const SIGNATURE_FONTS = ['Segoe Script', 'Ink Free', 'Brush Script MT', 'Freestyle Script'];
/** SVG <g> of a handwritten signature (name in a script font plus a flourish), drawn at (x, y). */
export function signatureSvg(name, x, y, seed = 1, size = 34) {
  const r = rng(seed);
  const font = SIGNATURE_FONTS[Math.floor(r() * SIGNATURE_FONTS.length)];
  const short = name.replace(/^(Engr\.|Atty\.|Hon\.|Dr\.)\s*/, '').split(/\s+/);
  const text = `${short[0][0]}. ${short[short.length - 1]}`;
  const rot = (r() - 0.5) * 8;
  const ink = r() > 0.4 ? '#1b2f8f' : '#111827';
  const w = text.length * size * 0.42;
  const flourish = `M${x - 6} ${y + 10} C ${x + w * 0.3} ${y + 22 + r() * 8}, ${x + w * 0.7} ${y - 4}, ${x + w + 18} ${y + 6 + r() * 10}`;
  return `<g transform="rotate(${rot.toFixed(1)} ${x} ${y})">
    <text x="${x}" y="${y}" font-family="${font}" font-size="${size}" fill="${ink}" fill-opacity="0.9">${esc(text)}</text>
    <path d="${flourish}" stroke="${ink}" stroke-width="2.2" fill="none" stroke-linecap="round" opacity="0.85"/>
  </g>`;
}

const watermark = (w, h, text = SAMPLE_MARK, size = 64) =>
  `<text x="${w / 2}" y="${h / 2}" font-family="Arial, sans-serif" font-size="${size}" font-weight="800" fill="#dc2626" fill-opacity="0.16" text-anchor="middle" transform="rotate(-28 ${w / 2} ${h / 2})">${esc(text)}</text>`;

/** Turn an SVG "paper" into a photographed / scanned JPEG: slight tilt, shadow, table or scanner-bed background. */
async function photographPaper(svg, { w, h, tilt = 0, bg = '#6b5a48', pad = 60, quality = 80 }) {
  const paper = await sharp(Buffer.from(svg)).png().toBuffer();
  const rotated = await sharp(paper).rotate(tilt, { background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
  const rm = await sharp(rotated).metadata();
  const W = rm.width + pad * 2;
  const H = rm.height + pad * 2;
  const shadow = await sharp(rotated).ensureAlpha().linear([0, 0, 0, 0.45], [0, 0, 0, 0]).blur(12).png().toBuffer();
  return sharp({ create: { width: W, height: H, channels: 3, background: bg } })
    .composite([
      { input: shadow, left: pad + 10, top: pad + 14 },
      { input: rotated, left: pad, top: pad },
    ])
    .modulate({ brightness: 0.97 })
    .jpeg({ quality, mozjpeg: true })
    .toBuffer();
}

// ---------------------------------------------------------------- receipts
/**
 * A photographed paper receipt (official receipt / sales invoice) of a fictional supplier.
 * @param {object} o { supplier: {name, address, tin}, docNo, date, payee, items: [{desc, qty, unit, price}], total, note, seed }
 */
export async function receiptImage({ supplier, docNo, date, payee, items, total, note = '', seed = 1, kind = 'SALES INVOICE' }) {
  const r = rng(seed);
  const w = 760;
  const lineH = 30;
  const h = 520 + items.length * lineH + (note ? 40 : 0);
  let y = 300;
  const rows = items
    .map((it) => {
      const amt = it.qty * it.price;
      const row = `<text x="40" y="${y}" font-size="19">${esc(String(it.qty))} ${esc(it.unit)}</text>
        <text x="170" y="${y}" font-size="19">${esc(it.desc.length > 34 ? `${it.desc.slice(0, 33)}…` : it.desc)}</text>
        <text x="${w - 40}" y="${y}" font-size="19" text-anchor="end">${peso(amt)}</text>`;
      y += lineH;
      return row;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="#fbf8ef"/>
    <g font-family="Consolas, 'Courier New', monospace" fill="#1f2937">
      <text x="${w / 2}" y="60" font-size="28" font-weight="700" text-anchor="middle">${esc(supplier.name.toUpperCase())}</text>
      <text x="${w / 2}" y="92" font-size="17" text-anchor="middle">${esc(supplier.address)}</text>
      <text x="${w / 2}" y="116" font-size="17" text-anchor="middle">VAT REG TIN ${esc(supplier.tin)} (SAMPLE)</text>
      <text x="${w / 2}" y="160" font-size="24" font-weight="700" text-anchor="middle">${esc(kind)}</text>
      <text x="40" y="200" font-size="19">No. ${esc(docNo)}</text>
      <text x="${w - 40}" y="200" font-size="19" text-anchor="end">Date: ${esc(date)}</text>
      <text x="40" y="230" font-size="19">Sold to: ${esc(payee)}</text>
      <line x1="30" y1="255" x2="${w - 30}" y2="255" stroke="#374151" stroke-dasharray="6 4"/>
      <text x="40" y="280" font-size="16" fill="#6b7280">QTY / UNIT</text><text x="170" y="280" font-size="16" fill="#6b7280">DESCRIPTION</text><text x="${w - 40}" y="280" font-size="16" fill="#6b7280" text-anchor="end">AMOUNT</text>
      ${rows}
      <line x1="30" y1="${y}" x2="${w - 30}" y2="${y}" stroke="#374151" stroke-dasharray="6 4"/>
      <text x="40" y="${y + 40}" font-size="24" font-weight="700">TOTAL</text>
      <text x="${w - 40}" y="${y + 40}" font-size="24" font-weight="700" text-anchor="end">PHP ${peso(total)}</text>
      ${note ? `<text x="40" y="${y + 80}" font-size="16" fill="#4b5563">${esc(note)}</text>` : ''}
      <text x="40" y="${h - 70}" font-size="16">Received by:</text>
      <line x1="170" y1="${h - 66}" x2="420" y2="${h - 66}" stroke="#374151"/>
      <text x="${w / 2}" y="${h - 28}" font-size="14" fill="#6b7280" text-anchor="middle">THIS DOCUMENT IS A SAMPLE FOR SYSTEM DEMONSTRATION. NOT VALID FOR CLAIM OF INPUT TAX.</text>
    </g>
    ${signatureSvg(payee === 'DPWH' ? 'R. Cashier' : supplier.name, 190, h - 74, seed + 3, 28)}
    <circle cx="${w - 130}" cy="${h - 120}" r="58" fill="none" stroke="#b91c1c" stroke-width="4" opacity="0.55"/>
    <text x="${w - 130}" y="${h - 126}" font-family="Arial" font-size="17" font-weight="700" fill="#b91c1c" opacity="0.6" text-anchor="middle">PAID</text>
    <text x="${w - 130}" y="${h - 104}" font-family="Arial" font-size="12" fill="#b91c1c" opacity="0.6" text-anchor="middle">${esc(date)}</text>
    ${watermark(w, h, SAMPLE_MARK, 58)}
  </svg>`;
  return photographPaper(svg, { w, h, tilt: (r() - 0.5) * 5, bg: r() > 0.5 ? '#6b5a48' : '#4b5563' });
}

// ---------------------------------------------------------------- wet-signed report scans
/**
 * A scanned signature page of a downloaded report, signed by hand.
 * @param {object} o { refNo, title, subtitle, date, signatories: [{label, name, title}], seed }
 */
export async function signedScan({ refNo, title, subtitle = '', date, signatories, seed = 1 }) {
  const r = rng(seed);
  const w = 1240;
  const h = 1754; // A4 at 150 dpi
  const blocks = signatories
    .map((s, i) => {
      const col = i % 2;
      const row = Math.floor(i / 2);
      const x = 120 + col * 540;
      const y = 1080 + row * 230;
      return `<text x="${x}" y="${y}" font-family="Arial" font-size="22" fill="#374151">${esc(s.label)}:</text>
        ${signatureSvg(s.name, x + 40, y + 88, seed * 13 + i, 44)}
        <line x1="${x}" y1="${y + 110}" x2="${x + 420}" y2="${y + 110}" stroke="#111827" stroke-width="1.5"/>
        <text x="${x}" y="${y + 140}" font-family="Arial" font-size="24" font-weight="700" fill="#111827">${esc(s.name.toUpperCase())}</text>
        <text x="${x}" y="${y + 170}" font-family="Arial" font-size="20" fill="#374151">${esc(s.title)}</text>
        <text x="${x + 330}" y="${y + 30}" font-family="Ink Free, Segoe Script" font-size="24" fill="#1b2f8f">${esc(date)}</text>`;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
    <rect width="${w}" height="${h}" fill="#fdfdfb"/>
    <rect x="80" y="70" width="${w - 160}" height="150" fill="#1d4f91"/>
    <text x="120" y="135" font-family="Arial" font-size="36" font-weight="700" fill="#fff">IPMATS · InfraWatch PH</text>
    <text x="120" y="180" font-family="Arial" font-size="22" fill="#dbeafe">DPWH Occidental Mindoro · Project monitoring report</text>
    <text x="${w - 120}" y="135" font-family="Arial" font-size="24" font-weight="700" fill="#fff" text-anchor="end">Ref. no. ${esc(refNo)}</text>
    <text x="120" y="300" font-family="Arial" font-size="38" font-weight="700" fill="#111827">${esc(title)}</text>
    <text x="120" y="345" font-family="Arial" font-size="24" fill="#374151">${esc(subtitle)}</text>
    ${Array.from({ length: 12 }, (_, i) => `<rect x="120" y="${420 + i * 46}" width="${700 + r() * 300}" height="16" rx="4" fill="#d1d5db"/>`).join('')}
    <text x="120" y="1000" font-family="Arial" font-size="24" font-weight="700" fill="#111827">Signatures</text>
    ${blocks}
    <text x="${w / 2}" y="${h - 70}" font-family="Arial" font-size="20" fill="#6b7280" text-anchor="middle">Page 1 of 1 · Ref. no. ${esc(refNo)} · signed copy scanned for upload</text>
    ${watermark(w, h, SAMPLE_MARK, 110)}
  </svg>`;
  // a flat-bed scan: light grey bed, tiny tilt, a bit of grain
  const scanned = await photographPaper(svg, { w, h, tilt: (r() - 0.5) * 1.6, bg: '#e5e7eb', pad: 24, quality: 78 });
  return sharp(scanned).greyscale(r() > 0.6).modulate({ brightness: 1.02 }).jpeg({ quality: 76 }).toBuffer();
}

// ---------------------------------------------------------------- PDFs
function toBuffer(report) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    report.doc.on('data', (c) => chunks.push(c));
    report.doc.on('end', () => resolve(Buffer.concat(chunks)));
    report.doc.on('error', reject);
    report.end();
  });
}
const WARNING = 'SAMPLE – DEMO DATA. Made up for the IPMATS demonstration: the people, offices\' signatories, amounts and terms are fictional. It is not an official DPWH, LGU or contractor document.';

/** Memorandum of Agreement between the DPWH office and the municipal government (fictional signatories). */
export async function moaPdf(p, { moaNo, date, mayor, engineer, witness }) {
  const r = new Report({
    title: p.name,
    docType: 'MEMORANDUM OF AGREEMENT (SAMPLE)',
    reference: moaNo,
    subtitle: `${p.barangay_name ? `Barangay ${p.barangay_name}, ` : ''}${p.municipality_name}, Occidental Mindoro`,
    generatedBy: 'IPMATS demo seed (seed:demo)',
    meta: [['Project ID', p.project_code], ['Document', 'Sample']],
  });
  r.note(WARNING);
  r.section('Parties');
  r.keyValue([
    ['First party', `${p.agency_name}, represented by ${engineer.name}, ${engineer.title}`],
    ['Second party', `Municipal Government of ${p.municipality_name}, represented by ${mayor.name}, Municipal Mayor`],
    ['Signed on', fmt.date(date)],
    ['Project cost', fmt.peso(p.contract_amount ?? p.approved_budget)],
  ], { columns: 1 });
  r.section('Purpose');
  r.paragraph(`The parties agree to work together on the "${p.name}" so that the works are built on schedule, the site is free of obstructions and the finished structure is turned over to and maintained by the Municipality.`);
  r.section('Duties of the DPWH office');
  r.paragraph('1. Prepare the plans, the Program of Work and the cost estimate, and procure the works under R.A. 12009. 2. Supervise the construction and report its progress in IPMATS with dated 360° site images. 3. Turn the completed works over to the Municipality.');
  r.section('Duties of the Municipality');
  r.paragraph('1. Deliver the road right-of-way and the site free of informal settlers and utilities. 2. Issue the barangay and municipal permits without delay. 3. Maintain the completed works and report damage to the District Engineering Office.');
  r.section('Effectivity');
  r.paragraph('This agreement takes effect on signing and remains in force until the works are turned over and accepted by the Municipality.');
  r.signatureBlock([
    { label: 'For the DPWH office', name: engineer.name },
    { label: 'For the Municipality', name: mayor.name },
    { label: 'Witness', name: witness.name },
  ]);
  return toBuffer(r);
}

/** A complaint-affidavit summary attached to a PACC case (fictional complainant). */
export async function complaintPdf(p, { caseRef, date, complainant, allegations }) {
  const r = new Report({
    title: p.name,
    docType: 'COMPLAINT-AFFIDAVIT SUMMARY (SAMPLE)',
    reference: caseRef,
    subtitle: `${p.municipality_name}, Occidental Mindoro`,
    generatedBy: 'IPMATS demo seed (seed:demo)',
    meta: [['Project ID', p.project_code], ['Document', 'Sample']],
  });
  r.note(WARNING);
  r.section('Complaint');
  r.keyValue([
    ['Complainant', complainant],
    ['Date received', fmt.date(date)],
    ['Respondent', p.contractor_name || 'To be identified'],
  ], { columns: 1 });
  r.section('Allegations');
  r.paragraph(allegations);
  r.signatureBlock([{ label: 'Subscribed and sworn', name: complainant }, { label: 'Administering officer', name: 'PACC Investigator (sample)' }]);
  return toBuffer(r);
}

export { COLORS };
