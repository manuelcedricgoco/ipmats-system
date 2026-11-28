import { skeletonFor } from '../../lib/routeSkeleton.js';
import { Skeleton } from './Skeleton.jsx';

/**
 * Content-area skeleton shown while a page's code loads (checklist #22): rendered by the Suspense
 * boundary INSIDE the layout, so the sidebar / top navigation and the top bar never disappear or
 * re-animate on a page switch. `kind` overrides the shape picked from `pathname` (lib/routeSkeleton.js).
 */
export default function RouteSkeleton({ pathname = '', kind, label = 'Loading…' }) {
  const shape = kind || skeletonFor(pathname);
  const Body = SHAPES[shape] || ListShape;
  return (
    <div className="animate-fade-in space-y-6" role="status" aria-live="polite" data-skeleton={shape}>
      <span className="sr-only">{label}</span>
      <Body />
    </div>
  );
}

const box = 'rounded-xl border border-slate-200/80 bg-white';

function Header({ actions = true }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-2">
        <Skeleton className="h-3 w-28" />
        <Skeleton className="h-7 w-72 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      {actions && <Skeleton className="h-9 w-36 rounded-lg" />}
    </div>
  );
}

function Rows({ n = 6 }) {
  return (
    <div className={`${box} divide-y divide-slate-100`}>
      <div className="flex gap-6 bg-slate-50 px-5 py-3">
        {['w-24', 'w-20', 'w-16', 'w-20'].map((w, i) => <Skeleton key={i} className={`h-3 ${w}`} />)}
      </div>
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-3.5">
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-3 w-1/3" />
          </div>
          <Skeleton className="hidden h-3 w-24 sm:block" />
          <Skeleton className="hidden h-2 w-32 md:block" />
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
      ))}
    </div>
  );
}

function DashboardShape() {
  return (
    <>
      <Header actions={false} />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className={`${box} space-y-3 p-4`}>
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-7 w-16" />
            <Skeleton className="h-3 w-20" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* bar chart */}
        <div className={`${box} space-y-4 p-5`}>
          <Skeleton className="h-4 w-40" />
          <div className="flex h-40 items-end gap-3">
            {['h-1/3', 'h-2/3', 'h-1/2', 'h-full', 'h-3/4', 'h-2/5'].map((h, i) => <Skeleton key={i} className={`w-full ${h}`} />)}
          </div>
        </div>
        {/* donut */}
        <div className={`${box} flex items-center gap-6 p-5`}>
          <Skeleton className="h-36 w-36 shrink-0 rounded-full" />
          <div className="flex-1 space-y-3">
            {[0, 1, 2].map((i) => <Skeleton key={i} className="h-3 w-3/4" />)}
          </div>
        </div>
      </div>
    </>
  );
}

function ListShape() {
  return (
    <>
      <Header />
      <div className="flex flex-wrap gap-3">
        <Skeleton className="h-9 w-64 max-w-full rounded-lg" />
        <Skeleton className="h-9 w-36 rounded-lg" />
        <Skeleton className="h-9 w-36 rounded-lg" />
      </div>
      <Rows />
    </>
  );
}

function MapShape() {
  return (
    <>
      <Header actions={false} />
      <div className="flex flex-wrap gap-3">
        {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-9 w-32 rounded-lg" />)}
      </div>
      <Skeleton className="h-[60vh] min-h-[320px] w-full rounded-xl" />
    </>
  );
}

function ProjectShape() {
  return (
    <>
      <Header />
      <div className="-mt-3 flex flex-wrap gap-2">
        {['w-20', 'w-24', 'w-16', 'w-40'].map((w, i) => <Skeleton key={i} className={`h-6 ${w} rounded-full`} />)}
      </div>
      <TabsShape />
    </>
  );
}

/** The project tabs bar and a tab's content. */
function TabsShape({ withTabs = true }) {
  return (
    <>
      {withTabs && (
        <div className="flex gap-4 border-b border-slate-200 pb-2.5">
          {[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="h-4 w-20" />)}
        </div>
      )}
      <TabContent />
    </>
  );
}

function TabContent() {
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div className={`${box} space-y-3 p-5 lg:col-span-2`}>
        <Skeleton className="h-4 w-40" />
        {[0, 1, 2, 3, 4].map((i) => <Skeleton key={i} className="h-3 w-full" />)}
        <Skeleton className="h-3 w-2/3" />
      </div>
      <div className={`${box} space-y-3 p-5`}>
        <Skeleton className="h-4 w-28" />
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="flex justify-between gap-4">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-24" />
          </div>
        ))}
      </div>
    </div>
  );
}

/** Skeleton of one project tab's content (the project header and tabs stay on screen). */
export function TabSkeleton({ label = 'Loading…' }) {
  return (
    <div className="animate-fade-in" role="status" aria-live="polite" data-skeleton="tab">
      <span className="sr-only">{label}</span>
      <TabContent />
    </div>
  );
}

function FormShape() {
  return (
    <>
      <Header actions={false} />
      <div className={`${box} space-y-5 p-6`}>
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-10 w-full rounded-lg" />
            </div>
          ))}
        </div>
        <div className="space-y-2">
          <Skeleton className="h-3 w-24" />
          <Skeleton className="h-24 w-full rounded-lg" />
        </div>
        <div className="flex justify-end gap-3">
          <Skeleton className="h-9 w-24 rounded-lg" />
          <Skeleton className="h-9 w-28 rounded-lg" />
        </div>
      </div>
    </>
  );
}

function DetailShape() {
  return (
    <>
      <Header />
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {[0, 1].map((i) => (
            <div key={i} className={`${box} space-y-3 p-5`}>
              <Skeleton className="h-4 w-40" />
              {[0, 1, 2].map((j) => <Skeleton key={j} className="h-3 w-full" />)}
            </div>
          ))}
        </div>
        <div className={`${box} space-y-3 p-5`}>
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-3 w-3/4" />)}
        </div>
      </div>
    </>
  );
}

const SHAPES = { dashboard: DashboardShape, list: ListShape, map: MapShape, project: ProjectShape, form: FormShape, detail: DetailShape };
