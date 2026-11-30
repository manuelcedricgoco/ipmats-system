import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import UserGuidePage from './UserGuidePage.jsx';

vi.mock('../../context/AuthContext.jsx', () => ({ useAuth: () => ({ role: 'admin' }) }));

const sectionTitles = (html) => [...html.matchAll(/<h2[^>]*>.*?<\/svg>([^<]+)<\/h2>/g)].map((m) => m[1]);
const navLinks = (html) => [...html.matchAll(/<a href="#(guide-section-\d+)"[^>]*>([^<]+)<\/a>/g)].map((m) => [m[1], m[2]]);

describe('User guide', () => {
  it('lists every section in the "On this page" nav, each linked to its section', () => {
    for (const role of ['public', 'admin', 'dpwh_personnel', 'auditor', 'pacc']) {
      const html = renderToStaticMarkup(<UserGuidePage role={role} />);
      const titles = sectionTitles(html);
      expect(titles.length).toBeGreaterThan(0);
      expect(navLinks(html).map(([, title]) => title)).toEqual(titles);
      for (const [id] of navLinks(html)) expect(html).toContain(`id="${id}"`);
    }
  });

  it('the administrator guide explains the Gemini ID check and PACC requests, not PaddleOCR', () => {
    const html = renderToStaticMarkup(<UserGuidePage role="admin" />);
    expect(navLinks(html).map(([, title]) => title)).toContain('Check an ID with Gemini');
    expect(html).toContain('override reason');
    expect(html).toContain('can only be approved as PACC or rejected');
    expect(html).toContain('Administrators cannot open it');
    expect(html).not.toMatch(/paddle/i);
  });
});
