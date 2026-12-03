/**
 * Pre-upload check of a 360° photo, run in the browser the moment a file is chosen.
 * It reads the same things the server checks (server/src/services/imageValidation.js) so the uploader
 * sees a problem on site, before the photo is sent:
 *   - shape: a 360° panorama is 2:1 (equirectangular), e.g. 5760 × 2880
 *   - GPS saved in the photo (EXIF)
 *   - capture date saved in the photo (EXIF)
 * Messenger / Facebook shrink a photo to 2048 px and erase its GPS and date, which is the usual cause
 * when both are missing.
 */

/** Same tolerance as the server's aspect-ratio check. */
export const RATIO_TOLERANCE = 0.02;
/** Messenger / Facebook resize photos so the longest side is this many pixels. */
const CHAT_APP_SIDE = 2048;

export const isPanoramaShape = (width, height) => Boolean(width && height) && Math.abs(width / height - 2) < RATIO_TOLERANCE;

const COMMON_SHAPES = [[2, '2:1'], [16 / 9, '16:9'], [3 / 2, '3:2'], [4 / 3, '4:3'], [1, '1:1'], [3 / 4, '3:4'], [9 / 16, '9:16']];
/** A width ÷ height ratio in words: 1.333 → "4:3"; an unusual one as "2.35:1". */
export function shapeLabel(ratio) {
  if (!ratio) return '?';
  const hit = COMMON_SHAPES.find(([r]) => Math.abs(ratio - r) < RATIO_TOLERANCE);
  return hit ? hit[1] : `${ratio.toFixed(2)}:1`;
}

/** The parts of exifr's output the checks use (exifr returns undefined when a photo has no metadata at all). */
export function fromExif(exif) {
  const lat = Number.isFinite(exif?.latitude) ? exif.latitude : null;
  const lng = Number.isFinite(exif?.longitude) ? exif.longitude : null;
  const date = exif?.DateTimeOriginal || exif?.CreateDate || null;
  return {
    latitude: lat,
    longitude: lng,
    capturedAt: date instanceof Date && !Number.isNaN(date.getTime()) ? date.toISOString() : null,
    projection: exif?.ProjectionType || exif?.GPano?.ProjectionType || null,
  };
}

/**
 * The checklist shown under the chosen photo. Pure: `{ width, height, latitude, longitude, capturedAt }` in,
 * `{ shape, gps, date, strippedLikely, allOk }` out, each check `{ ok, ... }`.
 */
export function summarizePanorama({ width, height, latitude, longitude, capturedAt }) {
  const shapeOk = isPanoramaShape(width, height);
  const gpsOk = latitude != null && longitude != null;
  const dateOk = Boolean(capturedAt);
  const ratio = width && height ? width / height : null;
  return {
    shape: { ok: shapeOk, width: width ?? null, height: height ?? null, ratio },
    gps: { ok: gpsOk, latitude: gpsOk ? latitude : null, longitude: gpsOk ? longitude : null },
    date: { ok: dateOk, capturedAt: dateOk ? capturedAt : null },
    // GPS and date both gone, or the long side cut to exactly 2048 px: the photo was most likely sent through a chat app.
    strippedLikely: (!gpsOk && !dateOk) || Math.max(width || 0, height || 0) === CHAT_APP_SIDE,
    allOk: shapeOk && gpsOk && dateOk,
  };
}

function imageSize(file) {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve({ width: img.naturalWidth || null, height: img.naturalHeight || null });
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      resolve({ width: null, height: null });
    };
    img.src = url;
  });
}

/** Reads the chosen file and returns `summarizePanorama`'s result. Never throws: unreadable parts count as missing. */
export async function checkPanoramaFile(file) {
  const [size, exif] = await Promise.all([
    imageSize(file),
    import('exifr')
      .then(({ default: exifr }) => exifr.parse(file, { gps: true, xmp: true, tiff: true, exif: true }))
      .catch(() => null),
  ]);
  const meta = fromExif(exif);
  return { ...summarizePanorama({ ...size, ...meta }), projection: meta.projection };
}
