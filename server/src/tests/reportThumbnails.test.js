// Annex thumbnails: small JPEGs of the image files; PDFs, failures and the cap are marked, never thrown.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { loadThumbnails, thumbKey } from '../services/reportThumbnails.js';

const big = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: { r: 200, g: 180, b: 160 } } }).jpeg().toBuffer();
const store = { 'finance-receipts:a.jpg': big, 'progress-photos:b.jpg': big };
const download = async (bucket, path) => {
  const buf = store[`${bucket}:${path}`];
  if (!buf) throw new Error('not found');
  return buf;
};

describe('loadThumbnails', () => {
  it('images become small JPEGs; PDFs are marked; missing files are null', async () => {
    const files = [
      { bucket: 'finance-receipts', path: 'a.jpg', mime: 'image/jpeg' },
      { bucket: 'finance-receipts', path: 'r.pdf', mime: 'application/pdf' },
      { bucket: 'progress-photos', path: 'gone.jpg', mime: null },
    ];
    const thumbs = await loadThumbnails(files, { download });
    const t = thumbs.get(thumbKey(files[0]));
    const meta = await sharp(t).metadata();
    assert.equal(meta.format, 'jpeg');
    assert.ok(Math.max(meta.width, meta.height) <= 360);
    assert.equal(thumbs.get(thumbKey(files[1])), 'pdf');
    assert.equal(thumbs.get(thumbKey(files[2])), null);
  });

  it('beyond the limit the files are marked "limit" and not downloaded', async () => {
    let calls = 0;
    const counting = async (b, p) => { calls += 1; return download(b, p); };
    const files = [{ bucket: 'finance-receipts', path: 'a.jpg' }, { bucket: 'progress-photos', path: 'b.jpg' }];
    const thumbs = await loadThumbnails(files, { download: counting, limit: 1 });
    assert.ok(Buffer.isBuffer(thumbs.get(thumbKey(files[0]))));
    assert.equal(thumbs.get(thumbKey(files[1])), 'limit');
    assert.equal(calls, 1);
  });
});
