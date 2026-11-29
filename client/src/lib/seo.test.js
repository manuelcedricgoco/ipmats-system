import { describe, expect, it } from 'vitest';
import { seoTags, siteUrl } from '../../seo.js';

describe('SEO at build time', () => {
  it('the site address: VITE_SITE_URL, else the Vercel production domain, else none', () => {
    expect(siteUrl({ VITE_SITE_URL: 'https://infrawatch.example.ph/' })).toBe('https://infrawatch.example.ph');
    expect(siteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'ipmats.vercel.app' })).toBe('https://ipmats.vercel.app');
    expect(siteUrl({})).toBe('');
    expect(siteUrl({ VITE_SITE_URL: 'not a url' })).toBe('');
  });
  it('canonical, og:url, absolute images and JSON-LD for a known site; nothing otherwise', () => {
    const tags = seoTags('https://ipmats.vercel.app');
    expect(tags.find((t) => t.attrs.rel === 'canonical').attrs.href).toBe('https://ipmats.vercel.app/');
    expect(tags.find((t) => t.attrs.property === 'og:image').attrs.content).toBe('https://ipmats.vercel.app/infrawatch-logo.png');
    const ld = JSON.parse(tags.find((t) => t.tag === 'script').children);
    expect(ld).toMatchObject({ '@type': 'WebSite', name: 'InfraWatch PH', url: 'https://ipmats.vercel.app/' });
    expect(seoTags('')).toEqual([]);
  });
});
