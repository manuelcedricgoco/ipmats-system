import { describe, expect, it } from 'vitest';
import { askLocation, cameraErrorMessage, frameLayout, gpsBlockedMessage, inAppBrowser, MAX_FRAME_WIDTH, photoFileName } from './cameraCapture.js';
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

describe('inAppBrowser / gpsBlockedMessage', () => {
  const messenger = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 [FB_IAB/Orca-Android;FBAV/489.0]';
  const facebook = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36 [FB_IAB/FB4A;FBAV/489.0]';
  const chrome = 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
  it('recognises Messenger and Facebook, not Chrome', () => {
    expect(inAppBrowser(messenger)).toBe('Messenger');
    expect(inAppBrowser(facebook)).toBe('Facebook');
    expect(inAppBrowser(chrome)).toBe(null);
  });
  it('says to open Chrome inside Messenger, and to allow location elsewhere', () => {
    expect(gpsBlockedMessage(messenger)).toMatch(/Open in Chrome/);
    expect(gpsBlockedMessage(chrome)).toMatch(/You blocked the GPS/);
  });
});

describe('askLocation', () => {
  const geo = (err) => ({ getCurrentPosition: (ok, fail) => (err ? fail(err) : ok({ coords: {} })) });
  it('resolves when the location is allowed, even if no fix came yet', async () => {
    await expect(askLocation(geo(null), null)).resolves.toBeUndefined();
    await expect(askLocation(geo({ code: 3 }), null)).resolves.toBeUndefined();
  });
  it('rejects with code 1 when refused, or already blocked, without asking', async () => {
    await expect(askLocation(geo({ code: 1 }), null)).rejects.toMatchObject({ code: 1 });
    let asked = false;
    const never = { getCurrentPosition: () => { asked = true; } };
    await expect(askLocation(never, { query: async () => ({ state: 'denied' }) })).rejects.toMatchObject({ code: 1 });
    expect(asked).toBe(false);
  });
  it('rejects with code 0 when the browser has no location at all', async () => {
    await expect(askLocation(null, null)).rejects.toMatchObject({ code: 0 });
  });
});
