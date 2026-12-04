import { describe, expect, it } from 'vitest';
import { cameraErrorMessage, frameLayout, MAX_FRAME_WIDTH, photoFileName } from './cameraCapture.js';
import { isPanoramaShape } from './panoramaCheck.js';

describe('frameLayout', () => {
  it('makes a 2:1 frame that passes the 360° shape check', () => {
    for (const [w, h] of [[1920, 1080], [4032, 3024], [1080, 1920], [640, 480]]) {
      const f = frameLayout(w, h);
      expect(f.width).toBe(f.height * 2);
      expect(isPanoramaShape(f.width, f.height)).toBe(true);
    }
  });
  it('places the photo in the middle at its angle of view (67° across the long side)', () => {
    const f = frameLayout(1280, 720);
    expect(f.w / f.width).toBeCloseTo(67 / 360, 2);
    expect(f.w / f.h).toBeCloseTo(1280 / 720, 2);
    expect(f.x).toBe(Math.round((f.width - f.w) / 2));
    expect(f.y).toBe(Math.round((f.height - f.h) / 2));
  });
  it('keeps a portrait photo upright: its height spans 67°', () => {
    const f = frameLayout(1080, 1920);
    expect(f.h / (f.height / 180)).toBeCloseTo(67, 0);
  });
  it('never makes a frame wider than the limit, and never enlarges a small photo', () => {
    expect(frameLayout(4032, 3024).width).toBe(MAX_FRAME_WIDTH);
    const small = frameLayout(640, 480);
    expect(small.w).toBe(640);
    expect(small.width).toBeLessThan(MAX_FRAME_WIDTH);
  });
});

describe('photoFileName', () => {
  it('names the file after the local time of the shot', () => {
    expect(photoFileName(new Date(2026, 11, 4, 9, 30, 5))).toBe('photo-20261204-093005.jpg');
  });
});

describe('cameraErrorMessage', () => {
  it('tells the uploader what to do', () => {
    expect(cameraErrorMessage({ name: 'NotAllowedError' })).toMatch(/permission/);
    expect(cameraErrorMessage({ name: 'NotFoundError' })).toMatch(/No camera/);
    expect(cameraErrorMessage(null)).toMatch(/could not be opened/);
  });
});
