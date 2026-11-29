import { describe, expect, it } from 'vitest';
import { ROUTE_SKELETONS, routeKey, skeletonFor } from './routeSkeleton.js';

describe('skeletonFor (checklist #22: the skeleton is shaped like the page that opens)', () => {
  it.each([
    ['/app', 'dashboard'],
    ['/app/', 'dashboard'],
    ['/', 'dashboard'],
    ['/app/map', 'map'],
    ['/map', 'map'],
    ['/app/projects', 'list'],
    ['/app/contractors', 'list'],
    ['/app/users', 'list'],
    ['/app/activity', 'list'],
    ['/projects', 'list'],
    ['/pacc', 'dashboard'],
    ['/pacc/map', 'map'],
    ['/pacc/projects', 'list'],
    ['/pacc/inbox', 'list'],
    ['/pacc/cases', 'list'],
    ['/app/projects/new', 'form'],
    ['/app/projects/abc/edit', 'form'],
    ['/app/account', 'form'],
    ['/app/settings', 'form'],
    ['/pacc/account', 'form'],
    ['/report-status', 'form'],
    ['/app/projects/abc', 'project'],
    ['/app/projects/abc/finance', 'project'],
    ['/pacc/projects/abc', 'project'],
    ['/pacc/cases/abc', 'detail'],
    ['/app/somewhere-new', 'list'],
  ])('%s → %s', (path, kind) => {
    expect(skeletonFor(path)).toBe(kind);
  });
  it('ignores a query or hash, and every kind is known', () => {
    expect(skeletonFor('/app/map?flag=red')).toBe('map');
    expect(skeletonFor()).toBe('list');
    for (const p of ['/app', '/map', '/app/projects', '/app/projects/new', '/app/projects/x', '/pacc/cases/x']) expect(ROUTE_SKELETONS).toContain(skeletonFor(p));
  });
});

describe('routeKey (a project and its tabs are one page; everything else its own)', () => {
  it('a project page and its tabs share the key, so a tab switch keeps the header and tabs', () => {
    expect(routeKey('/app/projects/abc')).toBe('/app/projects/abc');
    expect(routeKey('/app/projects/abc/')).toBe('/app/projects/abc');
    expect(routeKey('/app/projects/abc/finance')).toBe('/app/projects/abc');
    expect(routeKey('/app/projects/abc/images?x=1')).toBe('/app/projects/abc');
  });
  it('another project, the form and other pages get their own key', () => {
    expect(routeKey('/app/projects/def/finance')).toBe('/app/projects/def');
    expect(routeKey('/app/projects/new')).toBe('/app/projects/new');
    expect(routeKey('/app/projects/abc/edit')).toBe('/app/projects/abc/edit');
    expect(routeKey('/app/projects')).toBe('/app/projects');
    expect(routeKey('/app/contractors')).toBe('/app/contractors');
    expect(routeKey('/pacc/projects/abc')).toBe('/pacc/projects/abc');
    expect(routeKey('/')).toBe('/');
  });
});
