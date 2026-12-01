/**
 * Thumbnails for the project audit report annex (2026-12-02). Each image file becomes a small JPEG (360 px on the
 * long side, quality 65, transparency on white) so dozens fit in a printable PDF. Nothing here throws:
 *   Buffer   the thumbnail
 *   'pdf'    a PDF file (listed, no thumbnail)
 *   'limit'  past the cap (listed, no thumbnail)
 *   null     the file could not be read or is not an image
 */
import sharp from 'sharp';
import { detectImageFormat } from './imageFormat.js';

export const THUMB_LIMIT = 150;
export const thumbKey = (f) => `${f.bucket}:${f.path}`;

const isPdf = (f) => f.mime === 'application/pdf' || String(f.path).toLowerCase().endsWith('.pdf');

/**
 * @param {{ bucket: string, path: string, mime?: string|null }[]} files
 * @param {{ download: (bucket: string, path: string) => Promise<Buffer>, limit?: number, concurrency?: number }} opts
 * @returns {Promise<Map<string, Buffer|'pdf'|'limit'|null>>}
 */
export async function loadThumbnails(files, { download, limit = THUMB_LIMIT, concurrency = 6 }) {
  const out = new Map();
  const todo = [];
  for (const f of files) {
    const key = thumbKey(f);
    if (out.has(key)) continue;
    if (isPdf(f)) out.set(key, 'pdf');
    else if (todo.length >= limit) out.set(key, 'limit');
    else {
      out.set(key, null);
      todo.push(f);
    }
  }
  let next = 0;
  const worker = async () => {
    while (next < todo.length) {
      const f = todo[next++];
      try {
        const buf = await download(f.bucket, f.path);
        if (detectImageFormat(buf)) {
          out.set(
            thumbKey(f),
            await sharp(buf).rotate().resize({ width: 360, height: 360, fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 65 }).toBuffer(),
          );
        } else if (buf?.subarray?.(0, 4).toString('latin1') === '%PDF') out.set(thumbKey(f), 'pdf');
      } catch {
        // left as null: "file not available"
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, todo.length) }, worker));
  return out;
}
