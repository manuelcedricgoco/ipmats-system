import { Skeleton } from '../common/Skeleton.jsx';

/**
 * Skeleton building blocks (2026-12-02), sized like the real components (PageHeader, StatCard, Card, tables, maps),
 * so a page's loading state has the same layout as the page that arrives. Only the content area ever uses them:
 * the sidebar and the top header are never drawn as skeletons.
 */
export const box = 'rounded-xl border border-slate-200/80 bg-white shadow-card';
const S = Skeleton;

/** PageHeader: eyebrow, title, description, and `actions` buttons on the right. `back`: the "All projects" link above. */
export function SkHeader({ actions = 0, back = false, eyebrow = true, extra = null }) {
  return (
    <>
      {back && <S className="mb-4 h-4 w-28" />}
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4" data-sk="header" data-actions={actions}>
        <div className="min-w-0 flex-1 space-y-2">
          {eyebrow && <S className="h-3 w-28" />}
          <S className="h-7 w-80 max-w-full" />
          <S className="h-4 w-[32rem] max-w-full" />
        </div>
        {extra}
        {actions > 0 && (
          <div className="flex gap-2">
            {Array.from({ length: actions }, (_, i) => <S key={i} className="h-9 w-32 rounded-lg" />)}
          </div>
        )}
      </div>
    </>
  );
}

/** `n` StatCards. */
export function SkStats({ n = 4, cols = 'grid-cols-2 lg:grid-cols-4', className = 'mb-6' }) {
  return (
    <div className={`grid gap-4 ${cols} ${className}`} data-sk="stats" data-n={n}>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className={`${box} space-y-2.5 p-4`}>
          <S className="h-3 w-24" />
          <S className="h-7 w-20" />
          <S className="h-3 w-28" />
        </div>
      ))}
    </div>
  );
}

/** A filter Card with `controls` inputs laid out in `cols`. `search`: a full-width search row first. */
export function SkFilters({ controls = 3, cols = 'sm:grid-cols-3', search = false, width = '', className = 'mb-4' }) {
  return (
    <div className={`${box} p-4 ${width} ${className}`} data-sk="filters" data-controls={controls + (search ? 1 : 0)}>
      {search && <S className="mb-3 h-10 w-full rounded-lg" />}
      <div className={`grid grid-cols-1 gap-3 ${cols}`}>
        {Array.from({ length: controls }, (_, i) => <S key={i} className="h-10 w-full rounded-lg" />)}
      </div>
    </div>
  );
}

/** A table Card: head strip with `cols` columns, `rows` rows, optional header bar and pagination. */
export function SkTable({ cols = 6, rows = 8, title = false, footer = false, pagination = false, className = '' }) {
  const widths = ['w-2/3', 'w-1/2', 'w-1/3', 'w-2/5', 'w-1/4', 'w-1/2', 'w-1/3', 'w-2/5', 'w-1/4'];
  return (
    <div className={`${box} overflow-hidden ${className}`} data-sk="table" data-cols={cols}>
      {title && (
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="space-y-2">
            <S className="h-4 w-40" />
            <S className="h-3 w-64 max-w-full" />
          </div>
          <S className="h-8 w-28 rounded-lg" />
        </div>
      )}
      <div className="grid gap-4 bg-slate-50 px-4 py-3" style={{ gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)` }}>
        {Array.from({ length: cols }, (_, i) => <S key={i} className="h-3 w-16" />)}
      </div>
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="grid items-center gap-4 px-4 py-3.5" style={{ gridTemplateColumns: `2fr repeat(${cols - 1}, 1fr)` }}>
            <div className="space-y-1.5">
              <S className="h-4 w-3/4" />
              <S className="h-3 w-1/3" />
            </div>
            {Array.from({ length: cols - 1 }, (_, c) => <S key={c} className={`h-3.5 ${widths[(c + r) % widths.length]}`} />)}
          </div>
        ))}
      </div>
      {footer && <div className="border-t border-slate-200 bg-slate-50 px-4 py-3"><S className="h-4 w-1/3" /></div>}
      {pagination && <SkPagination />}
    </div>
  );
}

export function SkPagination() {
  return (
    <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3">
      <S className="h-3 w-32" />
      <div className="flex gap-2"><S className="h-8 w-8 rounded-md" /><S className="h-8 w-8 rounded-md" /></div>
    </div>
  );
}

/** A Card holding a list of rows (`dot`: timeline dots; `bar`: a progress bar on the right). */
export function SkList({ rows = 6, dot = false, bar = false, avatar = false, pagination = false, title = false, className = '' }) {
  return (
    <div className={`${box} overflow-hidden ${className}`}>
      {title && <div className="border-b border-slate-100 px-5 py-4"><S className="h-4 w-40" /></div>}
      <div className="divide-y divide-slate-100">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center gap-4 px-5 py-4">
            {(dot || avatar) && <S className={`${dot ? 'h-3 w-3' : 'h-9 w-9'} shrink-0 rounded-full`} />}
            <div className="min-w-0 flex-1 space-y-2">
              <S className="h-4 w-2/3" />
              <S className="h-3 w-1/2" />
            </div>
            {bar && <S className="hidden h-2 w-64 sm:block" />}
            {!bar && <S className="h-6 w-16 rounded-full" />}
          </div>
        ))}
      </div>
      {pagination && <SkPagination />}
    </div>
  );
}

/** A grid of project cards like ProjectCard: code and status pill, title, three detail lines, a progress bar and a link. */
export function SkCardGrid({ n = 6, cols = 'sm:grid-cols-2 lg:grid-cols-3', pagination = false }) {
  return (
    <>
      <div className={`grid grid-cols-1 gap-4 ${cols}`} data-sk="cards">
        {Array.from({ length: n }, (_, i) => (
          <div key={i} className={`${box} space-y-3 p-4`}>
            <div className="flex items-start justify-between gap-3">
              <S className="h-3 w-24" />
              <div className="space-y-1.5"><S className="h-5 w-16 rounded-full" /><S className="h-5 w-14 rounded-full" /></div>
            </div>
            <S className="h-4 w-11/12" />
            <S className="h-4 w-2/3" />
            <div className="space-y-2 pt-1">{[0, 1, 2].map((l) => <S key={l} className="h-3 w-3/5" />)}</div>
            <div className="flex justify-between pt-2"><S className="h-3 w-28" /><S className="h-3 w-16" /></div>
            <S className="h-1.5 w-full rounded-full" />
            <S className="h-3 w-12" />
            <S className="h-3 w-24" />
          </div>
        ))}
      </div>
      {pagination && <div className="mt-4 flex justify-end gap-2"><S className="h-8 w-8 rounded-md" /><S className="h-8 w-8 rounded-md" /></div>}
    </>
  );
}

/** A Card with a title and `lines` text lines (or `fields` form fields in `cols`). */
export function SkCard({ lines = 4, fields = 0, cols = 'sm:grid-cols-2', title = true, button = false, className = '', children = null }) {
  return (
    <div className={`${box} p-5 ${className}`}>
      {title && <S className="mb-4 h-4 w-40" />}
      {fields > 0 ? (
        <div className={`grid grid-cols-1 gap-4 ${cols}`}>
          {Array.from({ length: fields }, (_, i) => (
            <div key={i} className="space-y-2"><S className="h-3 w-24" /><S className="h-10 w-full rounded-lg" /></div>
          ))}
        </div>
      ) : (
        <div className="space-y-2.5">
          {Array.from({ length: lines }, (_, i) => <S key={i} className={`h-3.5 ${['w-full', 'w-11/12', 'w-4/5', 'w-2/3'][i % 4]}`} />)}
        </div>
      )}
      {children}
      {button && <div className="mt-5 flex justify-end"><S className="h-9 w-32 rounded-lg" /></div>}
    </div>
  );
}

/** A map panel of the given height class, with the legend row below when `legend`. */
export function SkMap({ height = 'h-[60vh]', legend = true, className = '' }) {
  return (
    <div className={className} data-sk="map">
      <div className={`${box} relative overflow-hidden ${height}`}>
        <S className="absolute inset-0 h-full w-full rounded-none" />
      </div>
      {legend && <div className="mt-3 flex flex-wrap gap-4">{[0, 1, 2, 3].map((i) => <S key={i} className="h-3 w-24" />)}</div>}
    </div>
  );
}

/** A row of `n` tabs (`pill`: a segmented control). */
export function SkTabs({ n = 6, pill = false, className = 'mb-6' }) {
  return pill ? (
    <div className={`inline-flex gap-1 rounded-lg bg-slate-100 p-1 ${className}`} data-sk="tabs" data-n={n}>
      {Array.from({ length: n }, (_, i) => <S key={i} className="h-8 w-24 rounded-md" />)}
    </div>
  ) : (
    <div className={`flex gap-6 border-b border-slate-200 pb-3 ${className}`} data-sk="tabs" data-n={n}>
      {Array.from({ length: n }, (_, i) => <S key={i} className="h-4 w-20" />)}
    </div>
  );
}

/** A chart Card: `bar` (columns), `donut` (circle and legend) or `text` (label/value lines). */
export function SkChart({ kind = 'bar', className = '', height = 'h-56' }) {
  return (
    <div className={`${box} p-5 ${className}`}>
      <S className="mb-4 h-4 w-44" />
      {kind === 'bar' && (
        <div className={`flex items-end gap-3 ${height}`}>
          {['h-1/3', 'h-2/3', 'h-1/2', 'h-full', 'h-3/4', 'h-2/5', 'h-1/2', 'h-4/5'].map((h, i) => <S key={i} className={`w-full ${h}`} />)}
        </div>
      )}
      {kind === 'donut' && (
        <div className="flex items-center gap-6">
          <S className="h-36 w-36 shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">{[0, 1, 2, 3].map((i) => <S key={i} className="h-3 w-full" />)}</div>
        </div>
      )}
      {kind === 'text' && <div className="space-y-4">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="flex justify-between"><S className="h-3 w-28" /><S className="h-3 w-16" /></div>)}</div>}
    </div>
  );
}

/** Badge pills (project header). */
export function SkBadges({ n = 5, bar = true }) {
  return (
    <div className="-mt-3 mb-5 flex flex-wrap items-center gap-3">
      {Array.from({ length: n }, (_, i) => <S key={i} className="h-6 w-20 rounded-full" />)}
      {bar && <S className="h-2 w-48" />}
    </div>
  );
}
