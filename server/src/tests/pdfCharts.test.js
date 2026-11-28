import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  arcPath,
  barLength,
  donutSegments,
  flagsByMunicipality,
  niceScale,
  percentOf,
  shortPeso,
  stackWidths,
  topBy,
  truncateText,
} from '../services/pdfCharts.js';

const finiteNumbers = (s) => (String(s).match(/-?\d+(\.\d+)?(e-?\d+)?|NaN|Infinity/g) || []).every((x) => Number.isFinite(Number(x)));

describe('chart geometry (pdfCharts)', () => {
  it('splits a donut by value, clockwise from the top, skipping zero and bad values', () => {
    const { total, segments } = donutSegments([
      { key: 'green', value: 2 },
      { key: 'yellow', value: 0 },
      { key: 'red', value: 2 },
      { key: 'x', value: 'abc' },
      { key: 'y', value: -3 },
    ]);
    assert.equal(total, 4);
    assert.deepEqual(segments.map((s) => s.key), ['green', 'red']);
    assert.equal(segments[0].fraction, 0.5);
    assert.ok(Math.abs(segments[0].start + Math.PI / 2) < 1e-9);
    assert.ok(Math.abs(segments[1].end - (segments[0].start + 2 * Math.PI)) < 1e-9);
  });

  it('gives no donut segments when every value is zero (no division by zero)', () => {
    assert.deepEqual(donutSegments([{ key: 'a', value: 0 }]), { total: 0, segments: [] });
    assert.deepEqual(donutSegments([]), { total: 0, segments: [] });
  });

  it('draws an arc path with finite numbers, also for a full circle', () => {
    const half = arcPath(50, 50, 40, 25, 0, Math.PI);
    assert.match(half, /^M /);
    assert.ok(finiteNumbers(half), half);
    const full = arcPath(50, 50, 40, 25, -Math.PI / 2, (3 * Math.PI) / 2);
    assert.ok(finiteNumbers(full), full);
    assert.equal((full.match(/ A /g) || []).length, 4, 'a full ring is drawn as two halves, outer and inner');
    assert.equal(arcPath(50, 50, 40, 25, 1, 1), '', 'an empty arc draws nothing');
  });

  it('scales bar lengths safely', () => {
    assert.equal(barLength(50, 100, 200), 100);
    assert.equal(barLength(5, 0, 200), 0);
    assert.equal(barLength(5, NaN, 200), 0);
    assert.equal(barLength(Infinity, 100, 200), 0);
    assert.equal(barLength(300, 100, 200), 200, 'never longer than the track');
    assert.equal(barLength(-5, 100, 200), 0);
  });

  it('splits a stacked bar into widths that add up, with gaps only between drawn segments', () => {
    const w = stackWidths([1, 0, 3], 4, 100, 2);
    assert.equal(w[1], 0);
    assert.ok(Math.abs(w[0] + w[2] + 2 - 100) < 1e-9);
    assert.deepEqual(stackWidths([0, 0], 0, 100, 2), [0, 0]);
    assert.deepEqual(stackWidths([1, 1], 4, 100, 2), [24, 24], 'half the track for a half-full total, less one gap');
  });

  it('makes a nice axis scale, also for zero', () => {
    assert.deepEqual(niceScale(0), { max: 1, step: 0.25, ticks: [0, 0.25, 0.5, 0.75, 1] });
    const s = niceScale(8_300_000);
    assert.equal(s.max, 10_000_000);
    assert.deepEqual(s.ticks, [0, 2_500_000, 5_000_000, 7_500_000, 10_000_000]);
    assert.ok(niceScale(NaN).ticks.every(Number.isFinite));
    assert.ok(niceScale(7).max >= 7);
  });

  it('percentages never divide by zero', () => {
    assert.equal(percentOf(1, 4), 25);
    assert.equal(percentOf(1, 0), 0);
    assert.equal(percentOf(null, undefined), 0);
  });

  it('writes short peso amounts for chart labels', () => {
    assert.equal(shortPeso(0), 'PHP 0');
    assert.equal(shortPeso(950), 'PHP 950');
    assert.equal(shortPeso(12_500), 'PHP 12.5K');
    assert.equal(shortPeso(1_250_000), 'PHP 1.25M');
    assert.equal(shortPeso(3_400_000_000), 'PHP 3.4B');
    assert.equal(shortPeso('x'), 'PHP 0');
  });

  it('truncates long labels to the width with an ellipsis', () => {
    const measure = (s) => s.length * 5;
    assert.equal(truncateText('Short', 100, measure), 'Short');
    const t = truncateText('Construction of the Mamburao–Paluan coastal road, phase two', 100, measure);
    assert.ok(measure(t) <= 100, t);
    assert.ok(t.endsWith('…'));
    assert.equal(truncateText('', 100, measure), '');
    assert.equal(truncateText('Anything', 2, measure), '');
  });

  it('keeps the top rows by a key', () => {
    const rows = [{ k: 1 }, { k: 5 }, { k: null }, { k: 3 }];
    assert.deepEqual(topBy(rows, (r) => r.k, 2).map((r) => r.k), [5, 3]);
  });

  it('counts flags per municipality, most flagged first', () => {
    const out = flagsByMunicipality([
      { municipality_name: 'Mamburao', current_flag: 'red' },
      { municipality_name: 'Mamburao', current_flag: 'yellow' },
      { municipality_name: 'Abra de Ilog', current_flag: 'green' },
      { municipality_name: null, current_flag: null },
    ]);
    assert.deepEqual(out[0], { label: 'Mamburao', green: 0, yellow: 1, red: 1, none: 0, total: 2 });
    assert.equal(out.length, 3);
    assert.equal(out.find((r) => r.label === 'Not set').none, 1);
  });
});
