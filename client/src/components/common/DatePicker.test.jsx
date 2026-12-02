import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Calendar } from './DatePicker.jsx';
import { clampMonth, monthInRange, yearsBetween } from '../../lib/dateUtils.js';

const today = new Date(2026, 11, 2);
const render = (props = {}) => renderToStaticMarkup(<Calendar today={today} selected={null} minDate={null} maxDate={null} onPick={() => {}} {...props} />);

describe('DatePicker: month and year (2026-12-02)', () => {
  it('has no native <select> for the month or year any more', () => {
    expect(render()).not.toMatch(/<select/);
  });
  it('the header month and year are buttons that open their grid', () => {
    const html = render({ selected: new Date(2026, 2, 14) });
    expect(html).toMatch(/aria-label="Choose month, March"[^>]*aria-expanded="false"/);
    expect(html).toMatch(/aria-label="Choose year, 2026"[^>]*aria-expanded="false"/);
  });
  it('opens on the saved date, or on today when empty', () => {
    expect(render({ selected: new Date(2019, 6, 4) })).toContain('Choose month, July');
    expect(render()).toContain('Choose month, December');
  });
  it('opens inside min/max even when the saved date is outside them', () => {
    const html = render({ selected: new Date(2030, 0, 1), maxDate: new Date(2026, 5, 30) });
    expect(html).toContain('Choose month, June');
    expect(html).toContain('Choose year, 2026');
  });
});

describe('dateUtils month/year range helpers', () => {
  const start = new Date(2024, 3, 10);
  const end = new Date(2026, 1, 5);
  it('monthInRange compares by month, ignoring the day', () => {
    expect(monthInRange(2024, 3, start, end)).toBe(true);
    expect(monthInRange(2024, 2, start, end)).toBe(false);
    expect(monthInRange(2026, 1, start, end)).toBe(true);
    expect(monthInRange(2026, 2, start, end)).toBe(false);
  });
  it('clampMonth moves a month into the range, on the 1st', () => {
    expect(clampMonth(new Date(2020, 5, 9), start, end)).toEqual(new Date(2024, 3, 1));
    expect(clampMonth(new Date(2030, 5, 9), start, end)).toEqual(new Date(2026, 1, 1));
    expect(clampMonth(new Date(2025, 7, 20), start, end)).toEqual(new Date(2025, 7, 1));
  });
  it('yearsBetween lists every year of the range', () => {
    expect(yearsBetween(start, end)).toEqual([2024, 2025, 2026]);
  });
});
