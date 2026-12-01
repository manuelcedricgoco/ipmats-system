/** In-page image viewer helpers: which files open in the viewer, and how it steps through a group of photos. */

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|avif)$/i;

/** True for an image: its mime type when known, else the extension of the URL path (query string ignored). */
export function isImageFile({ mime, url, name } = {}) {
  if (mime) return String(mime).toLowerCase().startsWith('image/');
  const path = String(url || name || '').split(/[?#]/)[0];
  return IMAGE_EXT.test(path);
}

/** The next index in a group of `n` photos, wrapping around both ends. */
export function stepIndex(i, dir, n) {
  if (!n) return 0;
  return (((i + dir) % n) + n) % n;
}

/** A plain left click opens the viewer; Ctrl / Cmd / Shift / Alt or a middle click keep the link's new tab. */
export function shouldOpenInViewer(e) {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}
