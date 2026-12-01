import { ChevronLeft, ChevronRight, Download, ExternalLink, ImageOff, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { stepIndex } from '../../lib/imageViewer.js';

const barBtn = 'inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-semibold text-white/90 transition hover:bg-white/10 hover:text-white';
const navBtn = 'absolute top-1/2 z-10 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/50 text-white ring-1 ring-white/20 transition hover:bg-black/70';

/**
 * The viewer itself (no portal, no listeners): the top bar, the photo (click to zoom 2×, drag to pan while
 * zoomed), ‹ › and the thumbnail strip when there are several photos. Rendered by ImageViewer.
 */
export function ImageViewerPanel({ images, index, onIndex, onClose }) {
  const photo = images[index] || {};
  const many = images.length > 1;
  const [zoom, setZoom] = useState(false);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState(false);
  const drag = useRef(null);
  const dragged = useRef(false); // the click that ends a pan must not zoom out
  const touch = useRef(null);

  // a new photo starts unzoomed, centred and loading
  useEffect(() => {
    setZoom(false);
    setPan({ x: 0, y: 0 });
    setFailed(false);
  }, [index, photo.url]);

  const go = (dir) => onIndex(stepIndex(index, dir, images.length));
  const title = `Photo ${index + 1} of ${images.length}`;

  const onPointerDown = (e) => {
    if (!zoom) return;
    drag.current = { x: e.clientX, y: e.clientY, pan, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const d = drag.current;
    if (!d) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) d.moved = true;
    setPan({ x: d.pan.x + dx, y: d.pan.y + dy });
  };
  const onPointerUp = () => {
    dragged.current = Boolean(drag.current?.moved);
    drag.current = null;
  };
  const onImageClick = () => {
    if (dragged.current) {
      dragged.current = false;
      return;
    }
    setZoom((z) => !z);
    setPan({ x: 0, y: 0 });
  };
  // swipe left / right to change photo (not while zoomed: then a drag pans)
  const onTouchStart = (e) => {
    touch.current = e.touches[0]?.clientX ?? null;
  };
  const onTouchEnd = (e) => {
    const start = touch.current;
    touch.current = null;
    const end = e.changedTouches[0]?.clientX;
    if (zoom || !many || start == null || end == null) return;
    if (Math.abs(end - start) > 50) go(end < start ? 1 : -1);
  };

  return (
    <div className="flex h-full w-full flex-col">
      <div className="flex items-center gap-2 px-3 py-2 sm:px-5">
        <div className="min-w-0 flex-1 text-white">
          <p id="image-viewer-title" className="text-sm font-semibold">{many ? title : photo.alt || 'Photo'}</p>
          {photo.caption && <p className="truncate text-xs text-white/70">{photo.caption}</p>}
        </div>
        {!failed && (
          <button type="button" onClick={onImageClick} className={`${barBtn} hidden sm:inline-flex`} aria-label={zoom ? 'Zoom out' : 'Zoom in'}>
            {zoom ? <ZoomOut className="h-4 w-4" aria-hidden /> : <ZoomIn className="h-4 w-4" aria-hidden />}
          </button>
        )}
        <a href={photo.url} download className={barBtn} title="Download">
          <Download className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Download</span>
        </a>
        <a href={photo.url} target="_blank" rel="noopener noreferrer" className={barBtn} title="Open in new tab">
          <ExternalLink className="h-4 w-4" aria-hidden />
          <span className="hidden sm:inline">Open in new tab</span>
        </a>
        <button type="button" onClick={onClose} className={barBtn} aria-label="Close">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden px-2 sm:px-16"
        onMouseDown={(e) => e.target === e.currentTarget && onClose()}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
      >
        {many && (
          <button type="button" onClick={() => go(-1)} className={`${navBtn} left-2 sm:left-4`} aria-label="Previous photo">
            <ChevronLeft className="h-6 w-6" aria-hidden />
          </button>
        )}
        {failed ? (
          <div className="flex flex-col items-center gap-3 text-center text-white/80">
            <ImageOff className="h-10 w-10" aria-hidden />
            <p className="text-sm">Image not available. The link may have expired: reload the page, or open it in a new tab.</p>
          </div>
        ) : (
          <img
            key={photo.url}
            src={photo.url}
            alt={photo.alt || title}
            referrerPolicy="no-referrer"
            draggable={false}
            onError={() => setFailed(true)}
            onClick={onImageClick}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom ? 2 : 1})` }}
            className={`max-h-[78vh] max-w-full select-none rounded-md object-contain shadow-2xl transition-transform duration-150 ${zoom ? 'cursor-grab active:cursor-grabbing' : 'cursor-zoom-in'}`}
          />
        )}
        {many && (
          <button type="button" onClick={() => go(1)} className={`${navBtn} right-2 sm:right-4`} aria-label="Next photo">
            <ChevronRight className="h-6 w-6" aria-hidden />
          </button>
        )}
      </div>

      {many && (
        <div className="flex justify-center gap-2 overflow-x-auto px-3 py-3">
          {images.map((im, i) => (
            <button
              key={`${im.url}-${i}`}
              type="button"
              data-thumb
              onClick={() => onIndex(i)}
              aria-label={`Show photo ${i + 1}`}
              aria-current={i === index ? 'true' : undefined}
              className={`h-14 w-20 shrink-0 overflow-hidden rounded-md ring-2 transition ${i === index ? 'ring-white' : 'opacity-60 ring-transparent hover:opacity-100'}`}
            >
              <img src={im.url} alt="" referrerPolicy="no-referrer" loading="lazy" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * In-page image viewer (lightbox): photos open in the middle of the page instead of a new tab. Dark backdrop,
 * ‹ › / arrow keys / swipe between the photos of a group, click to zoom, Esc or a click outside closes.
 * It sits above any Modal (an ID image opened from the Approve dialog), and its Esc does not close that Modal.
 */
export default function ImageViewer({ images, index, onIndex, onClose }) {
  const open = Boolean(images?.length);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const state = useRef({ index, n: 0, onIndex });
  state.current = { index, n: images?.length || 0, onIndex };

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      const { index: i, n, onIndex: setIndex } = state.current;
      if (e.key === 'Escape') {
        e.stopImmediatePropagation();
        onCloseRef.current?.();
      } else if (e.key === 'ArrowRight' && n > 1) setIndex(stepIndex(i, 1, n));
      else if (e.key === 'ArrowLeft' && n > 1) setIndex(stepIndex(i, -1, n));
    };
    // capture: runs before an underlying Modal's Escape handler
    document.addEventListener('keydown', onKey, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  if (!open) return null;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-labelledby="image-viewer-title" className="fixed inset-0 z-[1600] animate-fade-in bg-slate-950/90 backdrop-blur-sm">
      <ImageViewerPanel images={images} index={index} onIndex={onIndex} onClose={() => onCloseRef.current?.()} />
    </div>,
    document.body,
  );
}
