import { describe, expect, it } from 'vitest';
import { planFormulaExample } from './planFormula.js';

const plan = [
  { name: 'Site Preparation', weight: 10, points: 10, planned_start: '2026-06-14', planned_end: '2026-07-14' },
  { name: 'Earthworks', weight: 20, points: 20, planned_start: '2026-07-14', planned_end: '2026-09-12' },
  { name: 'Drainage Construction', weight: 20, points: 20, planned_start: '2026-09-12', planned_end: '2026-11-11' },
  { name: 'Road Concreting', weight: 35, points: 9, planned_start: '2026-11-11', planned_end: '2027-02-24' },
  { name: 'Finishing and Inspection', weight: 15, points: 0, planned_start: '2027-02-24', planned_end: '2027-04-10' },
];

describe('planFormulaExample', () => {
  it('uses the phase in progress today, with its days and planned points', () => {
    const { example, totals } = planFormulaExample(plan, { contractAmount: 10000000, today: '2026-12-02' });
    expect(example).toMatchObject({ name: 'Road Concreting', weight: 35, elapsedDays: 21, totalDays: 105, plannedPoints: 7, pesoShare: 3500000 });
    expect(totals).toEqual({ weight: 100, points: 59, planned: 57, behind: -2 });
  });
  it('without a contract amount there is no peso share', () => {
    expect(planFormulaExample(plan, { today: '2026-12-02' }).example.pesoShare).toBeNull();
  });
  it('before every window it shows the first phase to start; after every window the last one, at its full weight', () => {
    expect(planFormulaExample(plan, { today: '2026-01-01' }).example).toMatchObject({ name: 'Site Preparation', elapsedDays: 0, plannedPoints: 0 });
    expect(planFormulaExample(plan, { today: '2027-12-01' }).example).toMatchObject({ name: 'Finishing and Inspection', plannedPoints: 15 });
  });
  it('no dated phase → no example; a 0-day window counts as finished', () => {
    expect(planFormulaExample([{ name: 'A', weight: 100, points: 0 }], { today: '2026-12-02' }).example).toBeNull();
    expect(planFormulaExample([{ name: 'A', weight: 100, points: 0, planned_start: '2026-12-01', planned_end: '2026-12-01' }], { today: '2026-12-02' }).example.plannedPoints).toBe(100);
  });
});

describe('planFormulaExample: phases without planned dates (2026-12-02 review)', () => {
  it('follow the NTP → target line, like the server', () => {
    const rows = [
      { name: 'A', weight: 10, points: 10, planned_start: '2026-01-01', planned_end: '2026-01-31' },
      { name: 'B', weight: 70, points: 0 },
      { name: 'C', weight: 20, points: 0 },
    ];
    const { totals } = planFormulaExample(rows, { today: '2026-02-15', ntp: '2026-01-01', target: '2026-12-31' });
    expect(totals.planned).toBeGreaterThanOrEqual(20);
    expect(totals.planned).toBeLessThanOrEqual(22);
  });
});
