import 'pannellum/build/pannellum.css';
import 'pannellum/build/pannellum.js';
import { ImageOff, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';

/**
 * Interactive 360° viewer (Pannellum) for an equirectangular panorama.
 * Shows a clear notice when no image is available (spec §5). When the image cannot be loaded (an expired link, a
 * removed file, no connection), a plain message with "Try again" covers the viewer: Pannellum's own error text is
 * replaced, since it repeats the file's link as raw HTML.
 */
export const LOAD_ERROR_MESSAGE = 'This 360° image could not be loaded. Try again, or reload the page to get a new link.';
export default function PanoramaViewer({
  url,
  title,
  className = 'h-72',
  autoRotate = true,
  compact = false,
  emptyHint = 'No panoramic site image has been uploaded for this project yet. Projects without documentation are flagged Yellow.',
}) {
  const el = useRef(null);
  const viewer = useRef(null);
  const [error, setError] = useState(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setError(null);
    if (!url || !el.current || !window.pannellum) return undefined;
    viewer.current = window.pannellum.viewer(el.current, {
      type: 'equirectangular',
      panorama: url,
      autoLoad: true,
      autoRotate: autoRotate ? -2 : 0,
      autoRotateInactivityDelay: 4000,
      compass: !compact,
      showZoomCtrl: !compact,
      showFullscreenCtrl: true,
      hfov: 105,
      ...(compact || !title ? {} : { title }),
      crossOrigin: 'anonymous',
      // No %s: Pannellum would put the signed link into the message as HTML.
      strings: { loadingLabel: 'Loading 360° image…', fileAccessError: LOAD_ERROR_MESSAGE, malformedURLError: LOAD_ERROR_MESSAGE, unknownError: LOAD_ERROR_MESSAGE },
    });
    viewer.current.on('error', () => setError(LOAD_ERROR_MESSAGE));
    return () => {
      try {
        viewer.current?.destroy();
      } catch {
        /* already destroyed */
      }
      viewer.current = null;
    };
  }, [url, title, autoRotate, compact, attempt]);

  if (!url) {
    return (
      <div className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 bg-slate-100 px-6 text-center ${className}`}>
        <ImageOff className="h-7 w-7 text-slate-400" aria-hidden />
        <p className="text-sm font-semibold text-slate-700">No 360° image available</p>
        <p className="max-w-xs text-xs text-slate-500">{emptyHint}</p>
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden rounded-lg bg-slate-900 ${className}`}>
      <div ref={el} className="h-full w-full" role="img" aria-label={`360° site image${title ? ` – ${title}` : ''}. Drag to look around.`} />
      {error && (
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-slate-900 p-4 text-center text-sm text-white" role="alert">
          <ImageOff className="h-6 w-6 text-slate-400" aria-hidden />
          <p className="max-w-xs">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="inline-flex items-center gap-1.5 rounded-md bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20">
            <RefreshCw className="h-3.5 w-3.5" aria-hidden /> Try again
          </button>
        </div>
      )}
    </div>
  );
}
