import { Menu, PanelLeftClose, PanelLeftOpen, X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import ErrorBoundary from '../common/ErrorBoundary.jsx';
import RouteSkeleton from '../common/RouteSkeleton.jsx';
import { routeKey } from '../../lib/routeSkeleton.js';
import Logo from './Logo.jsx';
import PortalLogos from './PortalLogos.jsx';
import UserMenu from './UserMenu.jsx';

function readSidebarPreference() {
  try {
    return typeof window !== 'undefined' && window.localStorage.getItem('ipmats-sidebar-collapsed') === 'true';
  } catch {
    return false;
  }
}

/**
 * Shared frame for every signed-in area (staff workspace and public portal):
 * a floating sidebar with rounded corners, a floating top bar and the page area.
 *
 * sections: [{ title, items: [{ to, label, icon, end?, badge? }] }]
 * footerLinks: [{ to, label, icon }]
 */
function SidebarPanel({ homeTo, tag, logoSet, sections, footerLinks, onNavigate, onClose, collapsed = false, onToggleCollapse }) {
  const compact = collapsed && !onClose;
  const [tooltip, setTooltip] = useState(null);
  const tooltipTimer = useRef(null);
  const showTooltip = (event, label, Icon) => {
    if (!compact) return;
    clearTimeout(tooltipTimer.current);
    const rect = event.currentTarget.getBoundingClientRect();
    setTooltip({ label, Icon, top: rect.top + rect.height / 2 });
  };
  const hideTooltip = () => {
    clearTimeout(tooltipTimer.current);
    tooltipTimer.current = setTimeout(() => setTooltip(null), 250);
  };
  useEffect(() => () => clearTimeout(tooltipTimer.current), []);
  let n = 0; // running index for the staggered entrance
  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-r-2xl bg-gradient-to-b from-brand-900 via-brand-900 to-brand-950 text-white shadow-panel">
      {/* soft light in the corner */}
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-brand-500/25 blur-3xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-20 -left-10 h-44 w-44 rounded-full bg-accent-500/10 blur-3xl" aria-hidden />

      {logoSet && !compact ? (
        // 2026-12-02: the portal's seals with InfraWatch (DPWH, COA, PACC, the province), then the name and portal tag
        <div className="relative shrink-0 border-b border-white/10 px-5 pb-3 pt-3.5">
          <div className="flex items-start justify-between gap-2">
            <Link to={homeTo} aria-label="InfraWatch PH home" className="rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-400">
              <PortalLogos set={logoSet} size="sm" className="text-white" />
            </Link>
            {onClose ? (
              <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-white transition-all duration-200 hover:rotate-90 hover:bg-white/10" aria-label="Close navigation">
                <X className="h-5 w-5" />
              </button>
            ) : <button
              type="button"
              onClick={onToggleCollapse}
              className={`rounded-lg p-1.5 text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-400 ${compact ? 'self-center' : ''}`}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            >
              {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
            </button>}
          </div>
          <p className="mt-2 flex items-center gap-2">
            <span className="text-base font-bold tracking-tight text-white">InfraWatch PH</span>
            {tag && !onClose && <span className="rounded-full bg-brand-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-300">{tag}</span>}
          </p>
        </div>
      ) : (
        <div className={`relative flex shrink-0 border-b border-white/10 ${compact ? 'h-20 flex-col items-center justify-center gap-1 px-2' : 'h-16 items-center justify-between gap-2 px-5'}`}>
          <Logo to={homeTo} light subtitle={false} compact={compact} />
          {onClose ? (
            <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-white transition-all duration-200 hover:rotate-90 hover:bg-white/10" aria-label="Close navigation">
              <X className="h-5 w-5" />
            </button>
          ) : <button
            type="button"
            onClick={onToggleCollapse}
            className={`rounded-lg p-1.5 text-white transition-colors hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent-400 ${compact ? 'self-center' : ''}`}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" aria-hidden /> : <PanelLeftClose className="h-4 w-4" aria-hidden />}
          </button>}
          {!compact && !onClose && tag && <span className="absolute bottom-0 right-5 translate-y-1/2 rounded-full bg-brand-800 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-accent-300">{tag}</span>}
        </div>
      )}

      <nav className={`relative flex-1 space-y-5 overflow-y-auto py-4 [scrollbar-width:thin] ${compact ? 'px-2' : 'px-3'}`} aria-label="Main">
        {sections.map((section) =>
          section.items.length ? (
            <div key={section.title}>
              {!compact && <p className="px-3 text-[11px] font-semibold uppercase tracking-wider text-brand-300">{section.title}</p>}
              <ul className="mt-1.5 space-y-0.5">
                {section.items.map(({ to, label, icon: Icon, end, badge }) => (
                  <li key={to} className="animate-nav-in" style={{ animationDelay: `${60 + n++ * 35}ms` }}>
                    <NavLink
                      to={to}
                      end={end}
                      onClick={onNavigate}
                      onMouseEnter={(event) => showTooltip(event, label, Icon)}
                      onMouseLeave={() => compact && hideTooltip()}
                      onFocus={(event) => showTooltip(event, label, Icon)}
                      onBlur={() => compact && hideTooltip()}
                      className={({ isActive }) =>
                        `group relative flex items-center rounded-xl py-1 text-sm font-medium outline-none transition-all duration-300 ease-out focus-visible:ring-2 focus-visible:ring-accent-400 ${compact ? 'justify-center px-2' : 'gap-3 px-3'} ${
                          isActive ? 'bg-white/[0.12] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]' : 'text-brand-100 hover:translate-x-1 hover:bg-white/[0.06] hover:text-white'
                        }`
                      }
                      aria-label={compact ? label : undefined}
                    >
                      {({ isActive }) => (
                        <>
                          <span
                            className={`absolute ${compact ? '-left-2' : '-left-3'} top-1/2 h-6 w-1 -translate-y-1/2 rounded-r-full bg-accent-400 transition-transform duration-300 ease-out ${isActive ? 'scale-y-100' : 'scale-y-0'}`}
                            aria-hidden
                          />
                          <span
                            className={`grid h-7 w-7 shrink-0 place-items-center rounded-lg transition-all duration-300 ${
                              isActive ? 'bg-accent-400 text-brand-950 shadow-[0_6px_16px_-6px_rgba(246,185,43,0.7)]' : 'bg-white/[0.06] text-brand-100 group-hover:bg-white/10 group-hover:text-white'
                            }`}
                          >
                            <Icon className="h-4 w-4 transition-transform duration-300 group-hover:scale-110" aria-hidden />
                          </span>
                          {!compact && <span className="truncate">{label}</span>}
                          {badge > 0 && (
                            <span className={`${compact ? 'absolute -right-1 -top-1' : 'ml-auto'} animate-pop-in rounded-full bg-accent-400 px-1.5 text-[11px] font-bold text-brand-950`} aria-label={`${badge} pending`}>
                              {badge}
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </nav>

      {footerLinks?.length > 0 && (
        <div className={`relative space-y-0.5 border-t border-white/10 ${compact ? 'p-2' : 'p-2.5'}`}>
          {footerLinks.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              onClick={onNavigate}
              className={({ isActive }) =>
                `group flex items-center rounded-xl py-2 text-sm font-medium transition-all duration-300 hover:translate-x-1 ${compact ? 'justify-center px-2' : 'gap-3 px-3'} ${isActive ? 'bg-white/[0.12] text-white' : 'text-brand-100 hover:bg-white/[0.06] hover:text-white'}`
              }
              aria-label={compact ? label : undefined}
              onMouseEnter={(event) => showTooltip(event, label, Icon)}
              onMouseLeave={() => compact && hideTooltip()}
              onFocus={(event) => showTooltip(event, label, Icon)}
              onBlur={() => compact && hideTooltip()}
            >
              <Icon className="h-4 w-4 transition-transform duration-300 group-hover:scale-110" aria-hidden /> {!compact && label}
            </NavLink>
          ))}
        </div>
      )}
      {compact && tooltip && (
        createPortal(
          <div
            role="tooltip"
            className="fixed z-[2000] flex -translate-y-1/2 items-center gap-2 rounded-lg border border-white/10 bg-brand-950 px-2.5 py-2 text-sm font-semibold text-white shadow-xl shadow-slate-950/30 ring-1 ring-accent-400/25 animate-fade-in"
            style={{ left: '4.75rem', top: tooltip.top }}
            onMouseEnter={() => clearTimeout(tooltipTimer.current)}
            onMouseLeave={hideTooltip}
          >
            <span className="grid h-6 w-6 shrink-0 place-items-center rounded-md bg-accent-400 text-brand-950">
              <tooltip.Icon className="h-3.5 w-3.5" aria-hidden />
            </span>
            {tooltip.label}
          </div>,
          document.body,
        )
      )}
    </div>
  );
}

/** The sidebar slides in once per page load, not again when the shell remounts (e.g. after sign-in is restored). */
let sidebarEntered = false;

export default function WorkspaceShell({ homeTo, tag, logoSet, sections, footerLinks = [], headerLeft, headerExtra, contentBefore, pageFooter, topNavigation, content }) {
  const [slideIn] = useState(() => !sidebarEntered);
  useEffect(() => {
    sidebarEntered = true;
  }, []);
  const { pathname } = useLocation();
  const [drawer, setDrawer] = useState('closed'); // closed | open | closing
  const [sidebarCollapsed, setSidebarCollapsed] = useState(readSidebarPreference);
  const closeTimer = useRef(null);

  const close = useCallback(() => {
    setDrawer((d) => (d === 'open' ? 'closing' : d));
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setDrawer('closed'), 220);
  }, []);

  useEffect(() => close(), [pathname, close]);
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  useEffect(() => {
    try {
      window.localStorage.setItem('ipmats-sidebar-collapsed', String(sidebarCollapsed));
    } catch {
      // The sidebar remains usable when browser storage is unavailable.
    }
  }, [sidebarCollapsed]);
  useEffect(() => {
    if (drawer !== 'open') return undefined;
    const onKey = (e) => e.key === 'Escape' && close();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [drawer, close]);

  const contentKey = routeKey(pathname);
  const panel = (onNavigate, onClose) => <SidebarPanel homeTo={homeTo} tag={tag} logoSet={logoSet} sections={sections} footerLinks={footerLinks} onNavigate={onNavigate} onClose={onClose} collapsed={sidebarCollapsed} onToggleCollapse={() => setSidebarCollapsed((value) => !value)} />;
  const closing = drawer === 'closing';

  return (
    <div className={`min-h-screen ${topNavigation ? 'bg-slate-50' : 'bg-slate-100/70'}`}>
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-[3000] focus:rounded focus:bg-white focus:px-3 focus:py-2">
        Skip to content
      </a>

      {/* desktop: full-height sidebar on the left edge, right corners rounded */}
      {!topNavigation && <aside className={`fixed inset-y-0 left-0 z-[1000] hidden ${slideIn ? 'animate-slide-in-left' : ''} transition-[width] duration-200 lg:block ${sidebarCollapsed ? 'w-[4.5rem]' : 'w-64'}`}>{panel(undefined)}</aside>}

      {/* phones / tablets: the same sidebar as a drawer that slides in and out */}
      {drawer !== 'closed' && (
        <div className="fixed inset-0 z-[1300] lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <div className={`absolute inset-0 bg-slate-900/60 backdrop-blur-[2px] ${closing ? 'animate-fade-out' : 'animate-fade-in'}`} onClick={close} />
          <div className={`absolute inset-y-0 left-0 w-72 max-w-[85vw] ${closing ? 'animate-slide-out-left' : 'animate-slide-in-left'}`}>
            {panel(close, close)}
          </div>
        </div>
      )}

      <div className={`${topNavigation ? '' : `transition-[padding] duration-200 ${sidebarCollapsed ? 'lg:pl-[4.5rem]' : 'lg:pl-64'}`}`}>
        {/* top bar: a normal flat bar across the page (no rounded corners) */}
        <header className="sticky top-0 z-[900]">
          {topNavigation && (
            <div className="border-b border-brand-800 bg-brand-950 text-brand-100">
              <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-1.5 text-[11px] font-medium tracking-wide sm:px-6">
                <span>Occidental Mindoro · MIMAROPA</span>
                <span className="hidden sm:inline">Public Infrastructure Project Portal</span>
              </div>
            </div>
          )}
          <div className={topNavigation ? 'border-b border-slate-200 bg-white shadow-sm' : ''}>
            <div className={`${topNavigation ? 'mx-auto grid h-16 max-w-7xl grid-cols-[1fr_auto] items-center gap-3 bg-white/95 px-4 backdrop-blur-md sm:px-6 lg:grid-cols-[1fr_auto_1fr]' : 'flex h-16 items-center justify-between gap-3 bg-white/95 px-4 backdrop-blur-md sm:px-6'}`}>
              {topNavigation ? (
                <>
                  <Logo to={homeTo} className={`shrink-0 lg:hidden`} />
                  <Logo to={homeTo} className={`hidden shrink-0 lg:flex ${logoSet ? 'xl:hidden' : ''}`} />
                  {logoSet && (
                    // wide screens: every partner seal with InfraWatch (2026-12-02)
                    <Link to={homeTo} className="hidden shrink-0 items-center gap-3 rounded focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700 xl:flex">
                      <PortalLogos set={logoSet} size="sm" className="text-slate-400" />
                      <span className="text-base font-bold tracking-tight text-brand-900">InfraWatch PH</span>
                    </Link>
                  )}
                  <nav aria-label="Public portal" className="hidden items-center justify-self-center gap-1 lg:col-start-2 lg:row-start-1 lg:flex">
                    {topNavigation.map(({ to, label, end }) => (
                      <NavLink
                        key={to}
                        to={to}
                        end={end}
                        className={({ isActive }) => `rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-600 ${isActive ? 'bg-brand-50 text-brand-800' : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'}`}
                      >
                        {label}
                      </NavLink>
                    ))}
                  </nav>
                  <div className="col-start-2 row-start-1 flex shrink-0 items-center justify-self-end gap-2 lg:col-start-3">
                    <button
                      type="button"
                      className="rounded-lg p-2 text-slate-600 transition-all duration-200 hover:bg-slate-100 active:scale-95 lg:hidden"
                      onClick={() => setDrawer('open')}
                      aria-label="Open navigation"
                      aria-expanded={drawer === 'open'}
                    ><Menu className="h-5 w-5" /></button>
                    {headerExtra}
                    <UserMenu />
                  </div>
                </>
              ) : (
                <>
                  <div className="flex min-w-0 items-center gap-3">
                    <button
                      type="button"
                      className="rounded-lg p-2 text-slate-600 transition-all duration-200 hover:bg-slate-100 active:scale-95 lg:hidden"
                      onClick={() => setDrawer('open')}
                      aria-label="Open navigation"
                      aria-expanded={drawer === 'open'}
                    ><Menu className="h-5 w-5" /></button>
                    <div className="min-w-0 text-sm">{headerLeft}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {headerExtra}
                    <UserMenu />
                  </div>
                </>
              )}
            </div>
          </div>
        </header>
        <main id="main" className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
          {contentBefore}
          {/* The page loads INSIDE the frame (checklist #22): the sidebar and top bar stay put and only this area
              shows a skeleton shaped like the page that is opening. A project's tabs share one key (routeKey), so a
              tab switch keeps the project header; ProjectLayout has its own boundary for the tab. */}
          <ErrorBoundary key={contentKey}>
            <div key={contentKey} className="animate-page-in">
              {content ?? (
                <Suspense fallback={<RouteSkeleton pathname={pathname} />}>
                  <Outlet />
                </Suspense>
              )}
            </div>
          </ErrorBoundary>
        </main>
        {pageFooter && (topNavigation ? (
          <footer className="mt-12 border-t-4 border-accent-400 bg-brand-950 text-brand-100">
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6">{pageFooter}</div>
            <div className="border-t border-white/10">
              <p className="mx-auto max-w-7xl px-4 py-3 text-xs text-brand-200 sm:px-6">InfraWatch PH · Infrastructure Project Monitoring and Transparency System (IPMATS) · Occidental Mindoro</p>
            </div>
          </footer>
        ) : <footer className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">{pageFooter}</footer>)}
      </div>
    </div>
  );
}

