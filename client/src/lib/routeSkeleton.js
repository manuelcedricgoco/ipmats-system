/**
 * Which skeleton the content area shows while a page's code loads (checklist #22). The sidebar or top
 * navigation and the top bar stay where they are; only the content area shows the skeleton, shaped like
 * the page that is opening (components/common/RouteSkeleton.jsx).
 *   dashboard  header, counters and charts        /app, /pacc, /
 *   map        header and one large map panel      /app/map, /pacc/map, /map
 *   project    project header, badges and tabs     /app/projects/:id(/tab), /pacc/projects/:id
 *   form       header and form fields              /app/projects/new, …/edit, /app/account, /app/settings,
 *                                                  /pacc/account, /report-status
 *   detail     header and a few content cards      /pacc/cases/:caseId
 *   list       header, filters and table rows      everything else (projects, contractors, users, logs …)
 */
export const ROUTE_SKELETONS = Object.freeze(['dashboard', 'list', 'map', 'project', 'form', 'detail']);

const RULES = [
  [/^\/(app|pacc)?\/?$/, 'dashboard'],
  [/^\/((app|pacc)\/)?map\/?$/, 'map'],
  [/^\/app\/projects\/new\/?$/, 'form'],
  [/^\/app\/projects\/[^/]+\/edit\/?$/, 'form'],
  [/^\/app\/projects\/[^/]+(\/[^/]+)?\/?$/, 'project'],
  [/^\/pacc\/projects\/[^/]+\/?$/, 'project'],
  [/^\/pacc\/cases\/[^/]+\/?$/, 'detail'],
  [/^\/(app|pacc)\/(account|settings)\/?$/, 'form'],
  [/^\/report-status\/?$/, 'form'],
];

/** The skeleton kind for a pathname (default: list). */
export function skeletonFor(pathname = '') {
  const path = pathname.split(/[?#]/)[0];
  for (const [re, kind] of RULES) if (re.test(path)) return kind;
  return 'list';
}

/**
 * The key the layout remounts its content by. A project page and its tabs share one key
 * (/app/projects/:id), so switching tabs keeps the project header and tabs and loads only the tab;
 * every other address is its own page. The project form (/app/projects/new, …/edit) is a page of its own.
 */
export function routeKey(pathname = '') {
  const path = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  const m = path.match(/^\/app\/projects\/([^/]+)(\/([^/]+))?$/);
  if (m && m[1] !== 'new' && m[3] !== 'edit') return `/app/projects/${m[1]}`;
  return path;
}
