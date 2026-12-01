/**
 * Phone photos of signed pages are 3–12 MB each. Before sending, they are scaled down in the browser to at most
 * 2000 px on the long side (JPEG, quality 0.85): plenty to read handwriting and signatures, about 10× smaller on
 * mobile data, and well under the proxy's body limit. The server still checks and converts every page.
 */
export const PHOTO_MAX_SIDE = 2000;

/** Width and height scaled so the long side is at most `max` (never enlarged). */
export function fitWithin(width, height, max = PHOTO_MAX_SIDE) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

/**
 * A smaller JPEG copy of `file` (upright, as the browser shows it), or the file itself when it is already small
 * or the browser cannot draw it (the server then does the work).
 * @param {File} file
 * @returns {Promise<File>}
 */
export async function shrinkPhoto(file, { max = PHOTO_MAX_SIDE, quality = 0.85 } = {}) {
  if (typeof createImageBitmap !== 'function' || typeof document === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const { width, height } = fitWithin(bitmap.width, bitmap.height, max);
    if (width === bitmap.width && file.size < 1.5 * 1024 * 1024) {
      bitmap.close?.();
      return file;
    }
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff'; // transparent PNGs become white, not black
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (!blob || blob.size >= file.size) return file;
    const name = file.name.replace(/\.[^.]+$/, '') || 'photo';
    return new File([blob], `${name}.jpg`, { type: 'image/jpeg', lastModified: Date.now() });
  } catch {
    return file;
  }
}
