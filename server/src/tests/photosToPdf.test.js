// Signed copies as camera photos (052): page photos become one PDF the Auditor opens.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { photosToPdf } from '../services/photosToPdf.js';

const pageCount = (pdf) => (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length;
const photo = (w, h, format = 'jpeg', orientation) => {
  let img = sharp({ create: { width: w, height: h, channels: 3, background: { r: 240, g: 240, b: 230 } } });
  img = format === 'png' ? img.png() : format === 'webp' ? img.webp() : img.jpeg();
  if (orientation) img = img.withMetadata({ orientation });
  return img.toBuffer();
};

describe('photosToPdf', () => {
  it('puts each photo on its own page of one PDF, in order', async () => {
    const pdf = await photosToPdf([await photo(1200, 1600), await photo(800, 600, 'png'), await photo(900, 1200, 'webp', 6)]);
    assert.equal(pdf.subarray(0, 4).toString(), '%PDF');
    assert.equal(pageCount(pdf), 3);
  });

  it('keeps a 12-megapixel phone photo well under 15 MB', async () => {
    const pdf = await photosToPdf([await photo(4000, 3000)]);
    assert.ok(pdf.length < 15 * 1024 * 1024);
    assert.equal(pageCount(pdf), 1);
  });

  it('refuses bytes that are not a JPEG, PNG or WebP photo', async () => {
    await assert.rejects(photosToPdf([Buffer.from('hello, I am a text file')]), (e) => e.status === 400 && e.message === 'Attach a PDF, JPEG, PNG or WebP file.');
    await assert.rejects(photosToPdf([]), (e) => e.status === 400);
  });

  it('refuses when even the smaller pages do not fit the limit', async () => {
    await assert.rejects(photosToPdf([await photo(1000, 1000)], { maxBytes: 1000 }), (e) => e.status === 400 && e.message === 'The signed copy can be at most 15 MB.');
  });
});
