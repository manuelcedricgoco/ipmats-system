import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import sharp from 'sharp';
import { sanitizeIdentityDocument } from '../services/identityVerification.js';

describe('sanitizeIdentityDocument', () => {
  it('normalizes a readable ID image to WebP without changing its dimensions', async () => {
    const source = await sharp({ create: { width: 720, height: 450, channels: 3, background: '#e8eef7' } }).png().toBuffer();
    const result = await sanitizeIdentityDocument(source);
    const metadata = await sharp(result).metadata();
    assert.equal(metadata.format, 'webp');
    assert.equal(metadata.width, 720);
    assert.equal(metadata.height, 450);
  });

  it('rejects invalid bytes and images too small to read as an ID', async () => {
    await assert.rejects(sanitizeIdentityDocument(Buffer.from('not an image')), /JPEG, PNG or WebP/);
    const small = await sharp({ create: { width: 300, height: 200, channels: 3, background: '#fff' } }).png().toBuffer();
    await assert.rejects(sanitizeIdentityDocument(small), /at least 400/);
  });
});
