import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import StandingBadge from '../components/contractors/StandingBadge.jsx';
import { STANDING_META, STANDING_ORDER, countStandings, standingReasons } from './standing.js';

const s = (standing, extra = {}) => ({ standing, projects: 0, rated: 0, green: 0, yellow: 0, red: 0, open_cases: 0, ...extra });

describe('contractor standing (checklist #12)', () => {
  it('has a label for every standing, in filter order', () => {
    expect(STANDING_ORDER).toEqual(['good', 'watch', 'red', 'no_record']);
    expect(STANDING_ORDER.map((k) => STANDING_META[k].label)).toEqual(['Good standing', 'Under watch', 'Red record', 'No record yet']);
  });
  it('good: the PACC clause only for staff (never claimed to the public, who cannot see confidential cases)', () => {
    expect(standingReasons(s('good', { rated: 3, green: 3 }), { staff: true })).toEqual(['All 3 rated projects are Green, with no open PACC case.']);
    expect(standingReasons(s('good', { rated: 3, green: 3 }))).toEqual(['All 3 rated projects are Green.']);
    expect(standingReasons(s('good', { rated: 1, green: 1 }))).toEqual(['Its only rated project is Green.']);
  });
  it('watch, red and no record explain what keeps the badge away', () => {
    expect(standingReasons(s('watch', { yellow: 1 }))).toEqual(['1 project at risk (Yellow). Every rated project must be Green for Good standing.']);
    expect(standingReasons(s('red', { red: 2, open_cases: 1 }), { staff: true })).toEqual(['2 projects flagged Red.', '1 project under a PACC case.']);
    expect(standingReasons(s('red', { red: 1 }))).toEqual(['1 project flagged Red.']);
    expect(standingReasons(s('no_record'))).toEqual(['No rated project yet, so there is no track record to judge.']);
  });
  it('no reasons without a (known) standing', () => {
    expect(standingReasons(null)).toEqual([]);
    expect(standingReasons({ standing: 'weird' })).toEqual([]);
  });
  it('counts contractors per standing; rows without one are left out', () => {
    expect(countStandings([{ standing: s('good') }, { standing: s('good') }, { standing: s('red') }, { standing: null }, {}])).toEqual({ good: 2, watch: 0, red: 1, no_record: 0 });
    expect(countStandings()).toEqual({ good: 0, watch: 0, red: 0, no_record: 0 });
  });
});

describe('StandingBadge', () => {
  it('renders the label with the reasons as its tooltip', () => {
    const html = renderToStaticMarkup(<StandingBadge standing={s('good', { rated: 2, green: 2 })} staff />);
    expect(html).toContain('Good standing');
    expect(html).toContain('title="All 2 rated projects are Green, with no open PACC case."');
    expect(html).toContain('bg-emerald-50');
  });
  it('shows the reasons under the badge with withReason', () => {
    const html = renderToStaticMarkup(<StandingBadge standing={s('red', { red: 1 })} withReason />);
    expect(html).toContain('Red record');
    expect(html).toContain('<span class="text-xs text-slate-600">1 project flagged Red.</span>');
  });
  it('renders nothing without a standing (it could not be read)', () => {
    expect(renderToStaticMarkup(<StandingBadge standing={null} />)).toBe('');
    expect(renderToStaticMarkup(<StandingBadge standing={{ standing: 'weird' }} />)).toBe('');
  });
});
