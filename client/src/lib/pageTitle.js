/**
 * The browser tab title (and the title search engines show) for an address. The public portal pages get their own
 * titles; the signed-in workspaces share one each.
 */
export const SITE_NAME = 'InfraWatch PH';
export const HOME_TITLE = `${SITE_NAME} · Infrastructure Project Monitoring, Occidental Mindoro`;

const TITLES = [
  [/^\/$/, HOME_TITLE],
  [/^\/projects\/?$/, 'Infrastructure projects in Occidental Mindoro'],
  [/^\/map\/?$/, 'Project map of Occidental Mindoro'],
  [/^\/about\/?$/, 'About this system'],
  [/^\/guide\/?$/, 'Public user guide'],
  [/^\/report-status\/?$/, 'Check a citizen report'],
  [/^\/login\/?$/, 'Sign in'],
  [/^\/register\/?$/, 'Request an account'],
  [/^\/(account-pending|set-password)\/?$/, 'My account'],
  [/^\/app(\/|$)/, 'Staff workspace'],
  [/^\/pacc(\/|$)/, 'PACC portal'],
];

export function titleFor(pathname = '/') {
  const path = String(pathname).split(/[?#]/)[0] || '/';
  for (const [re, title] of TITLES) if (re.test(path)) return title === HOME_TITLE ? title : `${title} · ${SITE_NAME}`;
  return SITE_NAME;
}
