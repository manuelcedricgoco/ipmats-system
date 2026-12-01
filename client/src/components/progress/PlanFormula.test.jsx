import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PlanFormula from './PlanFormula.jsx';

const rows = [
  { name: 'Site Preparation', weight: 10, points: 10, planned_start: '2026-06-14', planned_end: '2026-07-14' },
  { name: 'Road Concreting', weight: 35, points: 9, planned_start: '2026-11-11', planned_end: '2027-02-24' },
];

describe('PlanFormula', () => {
  it('explains the four numbers with the project\'s own example', () => {
    const html = renderToStaticMarkup(<PlanFormula rows={rows} contractAmount={10000000} today="2026-12-02" />);
    for (const s of ['How is this computed?', 'Weight', 'Points done', 'Planned today', 'Overall', 'Road Concreting', '21 of 105 days', '= 7 pts']) expect(html).toContain(s);
  });
  it('without planned dates it still explains, without numbers', () => {
    const html = renderToStaticMarkup(<PlanFormula rows={[{ name: 'A', weight: 100, points: 0 }]} today="2026-12-02" />);
    expect(html).toContain('Planned today');
    expect(html).toContain('Set planned dates');
  });
});
