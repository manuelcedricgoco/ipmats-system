import { pageSkeleton } from '../skeletons/pageSkeletons.jsx';

const here = () => (typeof window === 'undefined' ? '' : window.location.pathname);

/**
 * Content-area skeleton while a page's code or first data loads (checklist #22; one skeleton per page since
 * 2026-12-02, components/skeletons/pageSkeletons.jsx). It is rendered INSIDE the layout, so the sidebar
 * (collapsed or not) and the top header stay real and visible; it is drawn like the page that arrives.
 */
export default function RouteSkeleton({ pathname, label = 'Loading…' }) {
  const { key, full: Body } = pageSkeleton(pathname ?? here());
  return (
    <div className="animate-fade-in" role="status" aria-live="polite" data-skeleton={key}>
      <span className="sr-only">{label}</span>
      <Body />
    </div>
  );
}

/** The part a page shows below its own header and filters while its data loads (PageLoader withHeader={false}). */
export function RegionSkeleton({ pathname, label = 'Loading…' }) {
  const { key, region: Body } = pageSkeleton(pathname ?? here());
  return (
    <div className="animate-fade-in" role="status" aria-live="polite" data-skeleton={`${key}-region`}>
      <span className="sr-only">{label}</span>
      <Body />
    </div>
  );
}

/** A project tab's content while it loads: the open tab's own skeleton. */
export function TabSkeleton({ label = 'Loading…' }) {
  return <RegionSkeleton label={label} />;
}
