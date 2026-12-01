/**
 * Signed copies as camera photos (052): DPWH Personnel photograph each signed page with their phone; the
 * photos become one PDF (one A4 page per photo, in order) so the Auditor opens a single file, like a scan.
 * Each photo is checked by its bytes (JPEG / PNG / WebP), turned upright from its EXIF orientation and
 * scaled down; if the PDF is still over the limit, it is built once more with smaller pages.
 */
import PDFDocument from 'pdfkit';
import sharp from 'sharp';
import { detectImageFormat } from './imageFormat.js';
import { SIGNED_COPY_MAX_BYTES, SIGNED_FILE_MESSAGE, SIGNED_SIZE_MESSAGE } from './signedReports.js';
import { badRequest } from '../utils/httpError.js';

const MARGIN = 24;
const PASSES = [
  { side: 2000, quality: 80 },
  { side: 1400, quality: 60 },
];

function toPdf(images) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, autoFirstPage: false, info: { Title: 'Signed copy (photos)', Creator: 'IPMATS' } });
    const parts = [];
    doc.on('data', (c) => parts.push(c));
    doc.on('end', () => resolve(Buffer.concat(parts)));
    doc.on('error', reject);
    for (const img of images) {
      doc.addPage();
      const w = doc.page.width - MARGIN * 2;
      const h = doc.page.height - MARGIN * 2;
      doc.image(img, MARGIN, MARGIN, { fit: [w, h], align: 'center', valign: 'center' });
    }
    doc.end();
  });
}

/**
 * The photos as upright JPEG pages: one at a time (a 12 MP photo is ~36 MB of pixels, so never all at once),
 * transparency flattened onto white (a transparent PNG would otherwise turn black).
 * @returns {Promise<Buffer[]>}
 */
export async function pagesForPdf(buffers, { side = PASSES[0].side, quality = PASSES[0].quality } = {}) {
  const pages = [];
  for (const b of buffers) {
    try {
      pages.push(
        await sharp(b)
          .rotate()
          .resize({ width: side, height: side, fit: 'inside', withoutEnlargement: true })
          .flatten({ background: '#ffffff' })
          .jpeg({ quality })
          .toBuffer(),
      );
    } catch {
      throw badRequest(SIGNED_FILE_MESSAGE, [{ field: 'pages', message: SIGNED_FILE_MESSAGE }]);
    }
  }
  return pages;
}

/**
 * @param {Buffer[]} buffers the page photos, in page order
 * @param {{ maxBytes?: number }} [opts]
 * @returns {Promise<Buffer>} the PDF
 */
export async function photosToPdf(buffers, { maxBytes = SIGNED_COPY_MAX_BYTES } = {}) {
  if (!buffers?.length || buffers.some((b) => !detectImageFormat(b))) {
    throw badRequest(SIGNED_FILE_MESSAGE, [{ field: 'pages', message: SIGNED_FILE_MESSAGE }]);
  }
  for (const pass of PASSES) {
    const pdf = await toPdf(await pagesForPdf(buffers, pass));
    if (pdf.length <= maxBytes) return pdf;
  }
  throw badRequest(SIGNED_SIZE_MESSAGE, [{ field: 'pages', message: SIGNED_SIZE_MESSAGE }]);
}
