import { createContext, useCallback, useContext, useMemo, useState } from 'react';
import ImageViewer from '../components/common/ImageViewer.jsx';
import { shouldOpenInViewer } from '../lib/imageViewer.js';

/** Without the provider (tests, isolated renders) a photo still opens, in a new tab as before. */
const fallback = {
  open: (images, index = 0) => {
    const url = images?.[index]?.url;
    if (url) window.open(url, '_blank', 'noopener');
  },
};
const ImageViewerContext = createContext(fallback);

/** One in-page image viewer for the whole app: useImageViewer().open([{ url, alt?, caption? }, …], index). */
export function ImageViewerProvider({ children }) {
  const [view, setView] = useState(null); // { images, index }
  const open = useCallback((images, index = 0) => {
    const list = (images || []).filter((im) => im?.url);
    if (!list.length) return;
    setView({ images: list, index: Math.min(Math.max(0, index), list.length - 1) });
  }, []);
  const value = useMemo(() => ({ open }), [open]);
  return (
    <ImageViewerContext.Provider value={value}>
      {children}
      <ImageViewer
        images={view?.images}
        index={view?.index ?? 0}
        onIndex={(i) => setView((v) => (v ? { ...v, index: i } : v))}
        onClose={() => setView(null)}
      />
    </ImageViewerContext.Provider>
  );
}

export const useImageViewer = () => useContext(ImageViewerContext);

/**
 * onClick for a photo link: a plain click opens the viewer at `index` of `images`; Ctrl / Cmd / middle click keep
 * the link's own new tab (the link keeps its href).
 */
export function viewerClick(viewer, images, index = 0) {
  return (e) => {
    if (!shouldOpenInViewer(e)) return;
    e.preventDefault();
    viewer.open(images, index);
  };
}

/**
 * A link to a photo that opens the in-page viewer (`images`, starting at `index`). It stays a real link to the
 * file, so Ctrl / Cmd / middle click and "open in new tab" still work. `enabled={false}` (a PDF in a mixed list)
 * keeps the plain new-tab link.
 */
export function ViewerLink({ images, index = 0, enabled = true, href, children, ...rest }) {
  const viewer = useImageViewer();
  const url = href ?? images?.[index]?.url;
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" onClick={enabled ? viewerClick(viewer, images, index) : undefined} {...rest}>
      {children}
    </a>
  );
}
