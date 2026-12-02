import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Select, { SEARCH_THRESHOLD } from './Select.jsx';

const options = (n) => [<option key="all" value="">All</option>, ...Array.from({ length: n - 1 }, (_, i) => <option key={i} value={String(i)}>Option {i}</option>)];
const render = (n, extra = {}) => renderToStaticMarkup(<Select value="" onChange={() => {}} aria-label="Filter" {...extra}>{options(n)}</Select>);
const typeable = (html) => /<input[^>]*type="text"|<input(?![^>]*type=)[^>]*>/.test(html);

describe('Select: when you can type to search (2026-12-02)', () => {
  it('is a plain dropdown up to 15 options (e.g. the 11 municipalities)', () => {
    expect(SEARCH_THRESHOLD).toBe(15);
    expect(typeable(render(11))).toBe(false);
    expect(typeable(render(15))).toBe(false);
  });
  it('is searchable above 15 options (barangays, contractors, offices)', () => {
    expect(typeable(render(16))).toBe(true);
    expect(typeable(render(160))).toBe(true);
  });
  it('a page can still force either behaviour', () => {
    expect(typeable(render(11, { searchable: true }))).toBe(true);
    expect(typeable(render(40, { searchable: false }))).toBe(false);
  });
});
