import { describe, expect, it } from 'vitest';
import { fromExif, isPanoramaShape, shapeLabel, summarizePanorama } from './panoramaCheck.js';

describe('isPanoramaShape', () => {
  it('accepts a 2:1 panorama and refuses an ordinary photo', () => {
    expect(isPanoramaShape(5760, 2880)).toBe(true);
    expect(isPanoramaShape(2048, 1536)).toBe(false); // 4:3
    expect(isPanoramaShape(null, null)).toBe(false);
  });
});

describe('fromExif', () => {
  it('reads GPS, the capture date and the projection', () => {
    const m = fromExif({ latitude: 13.2, longitude: 120.6, DateTimeOriginal: new Date('2026-12-04T09:00:00Z'), GPano: { ProjectionType: 'equirectangular' } });
    expect(m).toEqual({ latitude: 13.2, longitude: 120.6, capturedAt: '2026-12-04T09:00:00.000Z', projection: 'equirectangular' });
  });
  it('treats a photo without metadata as missing everything', () => {
    expect(fromExif(undefined)).toEqual({ latitude: null, longitude: null, capturedAt: null, projection: null });
    expect(fromExif({ DateTimeOriginal: new Date('nope') }).capturedAt).toBe(null);
  });
});

describe('summarizePanorama', () => {
  it('passes a 360° photo straight from the camera app', () => {
    const r = summarizePanorama({ width: 5760, height: 2880, latitude: 13.2, longitude: 120.6, capturedAt: '2026-12-04T09:00:00Z' });
    expect(r.allOk).toBe(true);
    expect(r.strippedLikely).toBe(false);
  });
  it('flags the photo that went through Messenger: 2048 px, 4:3, no GPS, no date', () => {
    const r = summarizePanorama({ width: 2048, height: 1536, latitude: null, longitude: null, capturedAt: null });
    expect(r.shape.ok).toBe(false);
    expect(r.gps.ok).toBe(false);
    expect(r.date.ok).toBe(false);
    expect(r.strippedLikely).toBe(true);
    expect(r.allOk).toBe(false);
  });
  it('flags a 2048 px wide panorama even when it kept its shape', () => {
    expect(summarizePanorama({ width: 2048, height: 1024, latitude: 13, longitude: 120, capturedAt: 'x' }).strippedLikely).toBe(true);
  });
});

describe('shapeLabel', () => {
  it('names common photo shapes', () => {
    expect(shapeLabel(2048 / 1536)).toBe('4:3');
    expect(shapeLabel(1920 / 1080)).toBe('16:9');
    expect(shapeLabel(2)).toBe('2:1');
    expect(shapeLabel(2.35)).toBe('2.35:1');
    expect(shapeLabel(null)).toBe('?');
  });
});
