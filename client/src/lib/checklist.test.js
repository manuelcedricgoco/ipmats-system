import { describe, expect, it } from 'vitest';
import { COMPLETE_WARNING, UNCHECK_REASON_MIN, checklistProblem, checklistTotal, completesPhase, isPhaseComplete } from './checklist.js';

const items = [
  { description: 'Executed roadway excavation', points: 5, checked_at: '2026-11-01' },
  { description: 'Performed embankment filling', points: 5, checked_at: null },
];

describe('phase checklist helpers', () => {
  it('totals the points of the items', () => {
    expect(checklistTotal(items)).toBe(10);
    expect(checklistTotal([{ points: '3' }, { points: '' }])).toBe(3);
  });

  it('names the first problem of an edited checklist, or null', () => {
    expect(checklistProblem(items, 10)).toBeNull();
    expect(checklistProblem(items, 11)).toBe('Items total 10 of 11 points.');
    expect(checklistProblem([{ description: 'short', points: 10 }], 10)).toBe('Describe each item in 10 to 300 characters.');
    expect(checklistProblem([{ description: 'Long enough text', points: 0 }, { description: 'Long enough text', points: 10 }], 10)).toBe('Each item is worth at least 1 whole point.');
    expect(checklistProblem([{ description: 'Long enough text', points: 2.5 }, { description: 'Long enough text', points: 7.5 }], 10)).toBe('Each item is worth at least 1 whole point.');
    expect(checklistProblem([], 10)).toBe('Add at least one item.');
  });

  it('knows when ticking an item completes its phase', () => {
    expect(completesPhase({ weight: 10, points: 5 }, items[1])).toBe(true);
    expect(completesPhase({ weight: 20, points: 5 }, items[1])).toBe(false);
    expect(completesPhase({ weight: 10, points: 5 }, items[0])).toBe(false);
  });

  it('a phase is complete at its weight', () => {
    expect(isPhaseComplete({ weight: 10, points: 10 })).toBe(true);
    expect(isPhaseComplete({ weight: 10, points: 9 })).toBe(false);
  });

  it('has the exact warning and the reason minimum', () => {
    expect(COMPLETE_WARNING).toBe('This completes the phase. It will be locked and can no longer be changed.');
    expect(UNCHECK_REASON_MIN).toBe(10);
  });
});
