import { describe, expect, it } from 'vitest';
import { FLAG_META } from './constants.js';
import { NOT_EVALUATED, PUBLIC_FLAG_LEGEND, publicFlagMarker } from './publicFlag.js';

describe('publicFlagMarker', () => {
  it('uses the flag colour right away, reviewed or not (052)', () => {
    expect(publicFlagMarker({ public_flag: 'red' })).toEqual({ color: FLAG_META.red.color, label: 'Red · For investigation' });
    expect(publicFlagMarker({ public_flag: 'green' }).color).toBe(FLAG_META.green.color);
    expect(publicFlagMarker({ public_flag: 'yellow' }).label).toBe('Yellow · Needs attention');
  });
  it('a project with no flag yet is gray "Not yet evaluated", never "Under review"', () => {
    expect(publicFlagMarker({ public_flag: null })).toEqual({ color: NOT_EVALUATED.color, label: 'Not yet evaluated' });
    expect(publicFlagMarker({})).toEqual({ color: NOT_EVALUATED.color, label: 'Not yet evaluated' });
  });
  it('never falls back to the status colour', () => {
    expect(publicFlagMarker({ status: 'delayed', public_flag: null }).label).toBe('Not yet evaluated');
  });
  it('the legend lists Green, Yellow and Red only (no "Under review")', () => {
    expect(PUBLIC_FLAG_LEGEND.map((x) => x.label)).toEqual(['Green · On track / completed', 'Yellow · Needs attention', 'Red · For investigation']);
  });
});
