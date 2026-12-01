import { ImageOff } from 'lucide-react';
import { pointsText } from '../../lib/progress.js';
import { ViewerLink } from '../../context/ImageViewerContext.jsx';

/** Photos of a progress report: open in the in-page image viewer (Ctrl / middle click: a new tab). */
export default function ReportPhotos({ photos = [], className = '', label = 'Reference photos' }) {
  if (!photos.length) return null;
  const withUrl = photos.map((p, i) => ({ ...p, n: i + 1 })).filter((p) => p.url);
  return (
    <ul className={`flex flex-wrap gap-2 ${className}`} aria-label={label}>
      {photos.map((ph, i) =>
        ph.url ? (
          <li key={ph.id}>
            <ViewerLink
              images={withUrl.map((x) => ({ url: x.url, alt: `${label} ${x.n}` }))}
              index={withUrl.findIndex((x) => x.id === ph.id)}
              className="block overflow-hidden rounded-lg ring-1 ring-slate-200 transition hover:ring-brand-400"
              title="View photo"
            >
              <img src={ph.url} alt={`${label} ${i + 1}`} loading="lazy" referrerPolicy="no-referrer" className="h-20 w-28 object-cover" />
            </ViewerLink>
          </li>
        ) : (
          <li key={ph.id} className="grid h-20 w-28 place-items-center rounded-lg bg-slate-100 text-center text-xs text-slate-500 ring-1 ring-slate-200">
            <span><ImageOff className="mx-auto mb-1 h-4 w-4" aria-hidden />Photo unavailable</span>
          </li>
        ),
      )}
    </ul>
  );
}

/**
 * What a progress report changed (035): each phase's points before → after, what was finished, and the
 * photos that prove it. Reports from before 035 have no phase changes: their photos are shown together.
 */
export function PhaseChanges({ changes = [], photos = [] }) {
  const loose = photos.filter((p) => !p.phase_id || !changes.some((c) => c.phase_id === p.phase_id));
  return (
    <div className="space-y-3">
      {changes.length > 0 && (
        <ul className="space-y-3" aria-label="Phases changed in this report">
          {changes.map((c) => (
            <li key={c.phase_id} className="rounded-md bg-white px-3 py-2.5 text-sm ring-1 ring-slate-200">
              <p className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-medium text-slate-900">{c.sequence_no}. {c.name}</span>
                <span className="tabular-nums text-slate-600">
                  {pointsText(c.from, c.weight)} → <strong className={c.to < c.from ? 'text-red-700' : 'text-emerald-700'}>{pointsText(c.to, c.weight)}</strong>
                </span>
              </p>
              {c.note && <p className="mt-1 whitespace-pre-line break-words text-slate-700">{c.note}</p>}
              <ReportPhotos photos={photos.filter((p) => p.phase_id === c.phase_id)} className="mt-2" label={`Photo of ${c.name}`} />
            </li>
          ))}
        </ul>
      )}
      {loose.length > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Reference photos</p>
          <ReportPhotos photos={loose} />
        </div>
      )}
    </div>
  );
}

/** The phases of a progress report as they were at that date: points done out of each weight. */
export function SnapshotBreakdown({ phases = [] }) {
  return (
    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3" aria-label="Phases at this date">
      {phases.map((s) => (
        <li key={s.phase_id || s.sequence_no} className="flex justify-between gap-2 rounded-md bg-white px-3 py-2 text-xs ring-1 ring-slate-200">
          <span className="truncate font-medium text-slate-800">{s.sequence_no}. {s.name}</span>
          <span className="shrink-0 tabular-nums font-semibold text-slate-900">{pointsText(snapshotPoints(s), s.weight)}</span>
        </li>
      ))}
    </ul>
  );
}

/** Points of a snapshot entry: `points` since 035, else from the % it had (rounded; below 100% stays below the weight). */
export function snapshotPoints(s) {
  if (s.points != null) return Number(s.points);
  const w = Number(s.weight) || 0;
  const pc = Number(s.accomplishment) || 0;
  return pc >= 100 ? w : Math.max(0, Math.min(Math.round((w * pc) / 100), w - 1));
}
