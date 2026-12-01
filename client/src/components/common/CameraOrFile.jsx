import { ArrowDown, ArrowUp, Camera, FileUp, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import Button from './Button.jsx';
import { shrinkPhoto } from '../../lib/shrinkPhoto.js';

const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp';

/** The pages with the one at `index` moved by `dir` (-1 up, +1 down); unchanged at the ends. */
export function movePage(pages, index, dir) {
  const to = index + dir;
  if (to < 0 || to >= pages.length) return pages;
  const next = [...pages];
  [next[index], next[to]] = [next[to], next[index]];
  return next;
}

const sizeText = (b) => (b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

/**
 * Wet signatures (052): pick a file, or take photos with the phone camera. Two choices:
 *   Upload file   one file from the device (`accept`)
 *   Take photos   the camera opens (on a phone; a picker for images elsewhere). With `multiplePhotos`, one photo
 *                 per signed page, up to `maxPages`, in order (move up / down, remove); otherwise one photo.
 * onChange({ kind: 'file', file }) | onChange({ kind: 'photos', pages: File[] }) | onChange(null)
 */
export default function CameraOrFile({ accept, multiplePhotos = true, maxPages = 10, onChange, disabled = false, invalid = false, id }) {
  const [mode, setMode] = useState('file');
  const [file, setFile] = useState(null);
  const [pages, setPages] = useState([]); // [{ file, url }]
  const [shrinking, setShrinking] = useState(false);
  const fileRef = useRef(null);
  const cameraRef = useRef(null);
  const pagesRef = useRef(pages);
  pagesRef.current = pages;

  // release the thumbnails when the picker goes away
  useEffect(() => () => pagesRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  const emitPages = (next) => {
    setPages(next);
    onChange?.(next.length ? { kind: 'photos', pages: next.map((p) => p.file) } : null);
  };
  const choose = (next) => {
    if (next === mode) return;
    setMode(next);
    setFile(null);
    pages.forEach((p) => URL.revokeObjectURL(p.url));
    setPages([]);
    onChange?.(null);
  };
  const pickFile = (e) => {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    onChange?.(f ? { kind: 'file', file: f } : null);
  };
  const addPhotos = async (e) => {
    const picked = [...(e.target.files || [])];
    e.target.value = ''; // the same photo can be taken again
    if (!picked.length) return;
    setShrinking(true);
    // scaled down in the browser first: phone photos are several MB each (see lib/shrinkPhoto.js)
    const small = await Promise.all(picked.map((f) => shrinkPhoto(f)));
    setShrinking(false);
    const added = small.map((f) => ({ file: f, url: URL.createObjectURL(f) }));
    if (!multiplePhotos) {
      pages.forEach((p) => URL.revokeObjectURL(p.url));
      emitPages(added.slice(0, 1));
      return;
    }
    emitPages([...pages, ...added]);
  };
  const remove = (i) => {
    URL.revokeObjectURL(pages[i].url);
    emitPages(pages.filter((_, j) => j !== i));
  };

  const tab = (value, Icon, label) => (
    <button
      type="button"
      role="tab"
      aria-selected={mode === value}
      disabled={disabled}
      onClick={() => choose(value)}
      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors disabled:opacity-50 ${
        mode === value ? 'bg-white text-brand-800 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900'
      }`}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
  const photoLabel = multiplePhotos ? 'Take photos' : 'Take photo';
  const full = multiplePhotos && pages.length >= maxPages;

  return (
    <div className={`space-y-3 rounded-lg p-1 ${invalid ? 'ring-1 ring-red-300' : ''}`}>
      <div role="tablist" aria-label="How to add the file" className="flex gap-1 rounded-lg bg-slate-100 p-1">
        {tab('file', FileUp, 'Upload file')}
        {tab('photos', Camera, photoLabel)}
      </div>

      {mode === 'file' ? (
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} id={id} type="file" accept={accept} onChange={pickFile} disabled={disabled} className="sr-only" />
          <Button type="button" variant="secondary" size="sm" icon={FileUp} disabled={disabled} onClick={() => fileRef.current?.click()}>Choose file</Button>
          <span className="min-w-0 truncate text-sm text-slate-600">{file ? `${file.name} (${sizeText(file.size)})` : 'No file chosen'}</span>
        </div>
      ) : (
        <div className="space-y-3">
          <input ref={cameraRef} id={id} type="file" accept={PHOTO_ACCEPT} capture="environment" multiple={multiplePhotos} onChange={addPhotos} disabled={disabled || full} className="sr-only" />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" variant="secondary" size="sm" icon={Camera} loading={shrinking} disabled={disabled || full} onClick={() => cameraRef.current?.click()}>
              {pages.length && multiplePhotos ? 'Add another page' : photoLabel}
            </Button>
            <span className="text-xs text-slate-500">
              {multiplePhotos
                ? `One clear photo per signed page, in order. ${pages.length}/${maxPages} page(s).`
                : 'Take a clear photo of the document.'}
            </span>
          </div>
          {pages.length > 0 && (
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              {pages.map((p, i) => (
                <li key={p.url} className="overflow-hidden rounded-lg bg-white ring-1 ring-slate-200">
                  <img src={p.url} alt={`Page ${i + 1}`} className="h-28 w-full object-cover" />
                  <div className="flex items-center justify-between gap-1 px-2 py-1 text-xs">
                    <span className="font-semibold text-slate-700">{multiplePhotos ? `Page ${i + 1}` : sizeText(p.file.size)}</span>
                    <span className="flex items-center">
                      {multiplePhotos && (
                        <>
                          <button type="button" onClick={() => emitPages(movePage(pages, i, -1))} disabled={i === 0} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move page ${i + 1} up`}>
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button type="button" onClick={() => emitPages(movePage(pages, i, 1))} disabled={i === pages.length - 1} className="rounded p-1 text-slate-500 hover:bg-slate-100 disabled:opacity-30" aria-label={`Move page ${i + 1} down`}>
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </>
                      )}
                      <button type="button" onClick={() => remove(i)} className="rounded p-1 text-slate-500 hover:bg-red-50 hover:text-red-700" aria-label={`Remove page ${i + 1}`}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
