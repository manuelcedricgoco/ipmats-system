/**
 * "Take photo" in the 360° tab: a photo taken with the phone's ordinary camera, inside this system.
 *
 * The 360° checks want a 2:1 equirectangular image, GPS and a capture time. An ordinary photo has none of those
 * once a browser hands it over (browsers strip the GPS from camera photos), so the shot is taken here instead:
 *   - the phone's GPS fix and the time are read at the moment of the shot and sent with the photo
 *     (location_method 'camera'; the server counts them as the camera's own, see imageValidation.js);
 *   - the photo is placed in a 2:1 equirectangular frame at its true angle of view (about 67° across its long
 *     side), on a blurred copy of itself, so the 360° viewer shows it undistorted, straight ahead.
 */

/** Angle of view of a phone's main camera across the photo's longer side, in degrees. */
export const PHONE_FOV_DEG = 67;
/** Widest frame made: 5760 × 2880 stays under iOS Safari's 16.7 million pixel canvas limit. */
export const MAX_FRAME_WIDTH = 5760;
/** A GPS fix less accurate than this (in metres) is shown as weak. */
export const WEAK_GPS_M = 100;

/**
 * Where a `w` × `h` photo goes in its 2:1 frame. Pure.
 * The frame is as wide as the photo's own resolution allows (capped at `maxWidth`), so the photo is never enlarged.
 * @returns {{ width, height, x, y, w, h }} frame size, then the photo's place and size in it (pixels)
 */
export function frameLayout(w, h, { fovDeg = PHONE_FOV_DEG, maxWidth = MAX_FRAME_WIDTH } = {}) {
  const degPerPx = fovDeg / Math.max(w, h);
  const width = 2 * Math.round(Math.min(360 / degPerPx, maxWidth) / 2);
  const height = width / 2;
  const pxPerDeg = width / 360;
  const pw = Math.round(w * degPerPx * pxPerDeg);
  const ph = Math.round(h * degPerPx * pxPerDeg);
  return { width, height, x: Math.round((width - pw) / 2), y: Math.round((height - ph) / 2), w: pw, h: ph };
}

/** "photo-20261204-093012.jpg" for a shot taken at that local time. */
export function photoFileName(at = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `photo-${at.getFullYear()}${p(at.getMonth() + 1)}${p(at.getDate())}-${p(at.getHours())}${p(at.getMinutes())}${p(at.getSeconds())}.jpg`;
}

/**
 * Draws the current frame of `video` into a 2:1 frame and returns it as a JPEG File, with the frame's size.
 * @param {HTMLVideoElement} video a playing camera stream
 * @returns {Promise<{ file: File, width: number, height: number }>}
 */
export async function captureFrame(video, at = new Date()) {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  if (!vw || !vh) throw new Error('The camera is not ready yet.');
  const box = frameLayout(vw, vh);

  // background: the shot shrunk to a few pixels and stretched back over the whole frame, which blurs it
  const tiny = document.createElement('canvas');
  tiny.width = 48;
  tiny.height = 24;
  tiny.getContext('2d').drawImage(video, 0, 0, tiny.width, tiny.height);

  const canvas = document.createElement('canvas');
  canvas.width = box.width;
  canvas.height = box.height;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(tiny, 0, 0, box.width, box.height);
  ctx.fillStyle = 'rgba(15, 23, 42, 0.35)';
  ctx.fillRect(0, 0, box.width, box.height);
  ctx.drawImage(video, 0, 0, vw, vh, box.x, box.y, box.w, box.h);

  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('The photo could not be saved. Try again.'))), 'image/jpeg', 0.9);
  });
  return { file: new File([blob], photoFileName(at), { type: 'image/jpeg', lastModified: at.getTime() }), width: box.width, height: box.height };
}

/** A camera error in words the uploader can act on. */
export function cameraErrorMessage(err) {
  switch (err?.name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'Camera permission was denied. Allow the camera for this site in the browser settings, then try again.';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'No camera was found on this device.';
    case 'NotReadableError':
      return 'The camera is being used by another app. Close it and try again.';
    default:
      return 'The camera could not be opened. Try again, or upload a photo instead.';
  }
}

/** A GPS error in words the uploader can act on. */
export function gpsErrorMessage(err) {
  return err?.code === 1
    ? 'Location permission was denied. Allow location for this site in the browser, then try again.'
    : 'Could not get this phone\'s location. Turn on Location (GPS) and step outside if you can.';
}
