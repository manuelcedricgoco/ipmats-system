import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import PortalLogos, { logoSetFor } from './PortalLogos.jsx';

const srcs = (html) => [...html.matchAll(/src="([^"]+)"/g)].map((m) => m[1]);

describe('portal logos (2026-12-02)', () => {
  it('each portal shows its partner seals with InfraWatch', () => {
    expect(logoSetFor('dpwh_personnel')).toEqual(['dpwh', 'infrawatch']);
    expect(logoSetFor('auditor')).toEqual(['infrawatch', 'coa']);
    expect(logoSetFor('pacc')).toEqual(['infrawatch', 'pacc']);
    expect(logoSetFor('admin')).toEqual(['dpwh', 'infrawatch', 'occidental', 'coa', 'pacc']);
    expect(logoSetFor('public')).toEqual(['dpwh', 'infrawatch', 'occidental', 'coa', 'pacc']);
  });
  it('renders the seals with their names as alt text', () => {
    const html = renderToStaticMarkup(<PortalLogos set="auditor" />);
    expect(srcs(html)).toEqual(['/infrawatch-logo.png', '/coa-seal.png']);
    expect(html).toContain('alt="Commission on Audit"');
  });
});
