import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { pageSkeleton } from './pageSkeletons.jsx';

const html = (path, part = 'full') => {
  const { [part]: Body } = pageSkeleton(path);
  return renderToStaticMarkup(<Body />);
};
const attr = (h, sk, name) => [...h.matchAll(new RegExp(`data-sk="${sk}"[^>]*data-${name}="([0-9]+)"`, 'g'))].map((m) => Number(m[1]));
const has = (h, sk) => h.includes(`data-sk="${sk}"`);

describe('each page has its own skeleton, shaped like the page (2026-12-02)', () => {
  it('Projects: a register button, search + 6 filters, a 7-column table', () => {
    const h = html('/app/projects');
    expect(attr(h, 'header', 'actions')).toEqual([1]);
    expect(attr(h, 'filters', 'controls')).toEqual([7]);
    expect(attr(h, 'table', 'cols')).toEqual([7]);
  });
  it('the public project list is a card grid, not a table, with no header button', () => {
    const h = html('/projects');
    expect(has(h, 'cards')).toBe(true);
    expect(has(h, 'table')).toBe(false);
    expect(attr(h, 'header', 'actions')).toEqual([0]);
  });
  it('Offices & Agencies and PACC Members have no filter bar', () => {
    expect(has(html('/app/agencies'), 'filters')).toBe(false);
    expect(has(html('/pacc/members'), 'filters')).toBe(false);
  });
  it('the PACC project page has no badges or tabs; a staff project page has 6 tabs', () => {
    expect(has(html('/pacc/projects/abc'), 'tabs')).toBe(false);
    expect(attr(html('/app/projects/abc'), 'tabs', 'n')).toEqual([6]);
  });
  it('System Settings has 2 header buttons; Finance has 4 stat cards and an 8-column table', () => {
    expect(attr(html('/app/settings'), 'header', 'actions')).toEqual([2]);
    const f = html('/app/finance');
    expect(attr(f, 'stats', 'n')).toEqual([4]);
    expect(attr(f, 'table', 'cols')).toEqual([8]);
  });
  it('the public map has no filter bar; the staff map has 7 filters', () => {
    expect(has(html('/map'), 'filters')).toBe(false);
    expect(attr(html('/app/map'), 'filters', 'controls')).toEqual([7]);
  });
  it('a region skeleton is the part below the page header (no second header)', () => {
    expect(has(html('/app/projects', 'region'), 'header')).toBe(false);
    expect(has(html('/pacc/inbox', 'region'), 'stats')).toBe(true);
    expect(pageSkeleton('/app/projects/abc/liquidation').key).toBe('project-liquidation');
  });
});
