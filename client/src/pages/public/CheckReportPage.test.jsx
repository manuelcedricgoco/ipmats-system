import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReportCheckResult } from './CheckReportPage.jsx';

const result = (overrides = {}) => ({ status: 'Closed', outcome: 'valid', submitted_on: '2026-11-30', ...overrides });

describe('public report status result', () => {
  it.each([
    ['valid', 'Valid'],
    ['invalid', 'Invalid'],
    ['duplicate', 'Duplicate'],
  ])('shows the closed %s outcome', (outcome, label) => {
    const html = renderToStaticMarkup(<ReportCheckResult result={result({ outcome })} />);
    expect(html).toContain('<dt class="text-slate-500">Outcome</dt>');
    expect(html).toContain(`<dd class="font-semibold text-slate-900">${label}</dd>`);
  });

  it('does not show an outcome while the report is still being reviewed', () => {
    const html = renderToStaticMarkup(<ReportCheckResult result={result({ status: 'Under review', outcome: 'valid' })} />);
    expect(html).toContain('Under review');
    expect(html).not.toContain('Outcome');
    expect(html).not.toContain('Valid');
  });

  it('does not show an outcome for a closed report without one', () => {
    const html = renderToStaticMarkup(<ReportCheckResult result={result({ outcome: null })} />);
    expect(html).toContain('Closed');
    expect(html).not.toContain('Outcome');
  });
});
