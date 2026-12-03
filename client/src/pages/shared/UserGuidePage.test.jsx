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

  it('follows the current flows: checklist ticks, auditor-only reviews, PACC draft cases', () => {
    const personnel = renderToStaticMarkup(<UserGuidePage role="dpwh_personnel" />);
    expect(personnel).toContain('press Mark done on a checklist item');
    expect(personnel).toContain('must belong to a construction phase');
    expect(personnel).toContain('Findings assigned to you');
    expect(personnel).toContain('Edit this record');
    expect(personnel).not.toContain('All projects');

    const admin = renderToStaticMarkup(<UserGuidePage role="admin" />);
    expect(admin).toContain('only the Auditor reviews flags and records findings');
    expect(admin).toContain('Remove from scope');

    const auditor = renderToStaticMarkup(<UserGuidePage role="auditor" />);
    expect(auditor).toContain('A new finding always starts Open');

    const pacc = renderToStaticMarkup(<UserGuidePage role="pacc" />);
    expect(pacc).toContain('Draft cases');
    expect(pacc).toContain('documents (PDF or images, up to 25 MB) only while it is open');
  });

  it('has the same number of sections in English and Tagalog for every portal', () => {
    let language = 'en';
    vi.stubGlobal('window', { localStorage: { getItem: () => language, setItem: () => {} } });
    try {
      for (const role of ['public', 'admin', 'dpwh_personnel', 'auditor', 'pacc']) {
        language = 'en';
        const en = sectionTitles(renderToStaticMarkup(<UserGuidePage role={role} />));
        language = 'tl';
        const tl = sectionTitles(renderToStaticMarkup(<UserGuidePage role={role} />));
        expect(tl).not.toEqual(en);
        expect(tl.length).toBe(en.length);
      }
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
