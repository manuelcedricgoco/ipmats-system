import { describe, expect, it } from 'vitest';
import { isImageFile, shouldOpenInViewer, stepIndex } from './imageViewer.js';

describe('isImageFile', () => {
  it('trusts the mime type first', () => {
    expect(isImageFile({ mime: 'image/png', url: 'https://x/a' })).toBe(true);
    expect(isImageFile({ mime: 'application/pdf', url: 'https://x/a.jpg' })).toBe(false);
  });
  it('falls back to the extension of the URL path, ignoring the query', () => {
    expect(isImageFile({ url: 'https://x/obj/sign/b/a.JPG?token=x.pdf' })).toBe(true);
    expect(isImageFile({ url: 'https://x/obj/sign/b/a.pdf?token=x' })).toBe(false);
    expect(isImageFile({ url: null })).toBe(false);
  });
});

describe('stepIndex', () => {
  it('wraps around both ends', () => {
    expect(stepIndex(2, 1, 3)).toBe(0);
    expect(stepIndex(0, -1, 3)).toBe(2);
    expect(stepIndex(1, 1, 3)).toBe(2);
  });
});

describe('shouldOpenInViewer', () => {
  it('opens on a plain left click only; modified or middle clicks keep the new tab', () => {
    expect(shouldOpenInViewer({ button: 0 })).toBe(true);
    expect(shouldOpenInViewer({ button: 0, ctrlKey: true })).toBe(false);
    expect(shouldOpenInViewer({ button: 0, metaKey: true })).toBe(false);
    expect(shouldOpenInViewer({ button: 1 })).toBe(false);
  });
});
