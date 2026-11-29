/**
 * SEO at build time: the site's own address for the canonical link, og:url and absolute social-preview images, plus
 * the structured data (JSON-LD) search engines read. The address is VITE_SITE_URL, or on Vercel the production
 * domain Vercel gives every build (VERCEL_PROJECT_PRODUCTION_URL). Without either (a local build) nothing is added.
 */
export function siteUrl(env = {}) {
  const raw = env.VITE_SITE_URL || (env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${env.VERCEL_PROJECT_PRODUCTION_URL}` : '');
  const url = String(raw).trim().replace(/\/+$/, '');
  return /^https?:\/\/[^\s/]+/.test(url) ? url : '';
}

const DESCRIPTION =
  'Public infrastructure project monitoring and transparency system of Occidental Mindoro: DPWH projects, progress, budget, contractors, 360° site photos, flags and anonymous citizen reports.';

/** The tags to add to index.html for `site` (no trailing slash), or [] when it is unknown. */
export function seoTags(site) {
  if (!site) return [];
  const logo = `${site}/infrawatch-logo.png`;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'InfraWatch PH',
    alternateName: 'Infrastructure Project Monitoring and Transparency System',
    url: `${site}/`,
    description: DESCRIPTION,
    inLanguage: 'en-PH',
    image: logo,
    spatialCoverage: { '@type': 'Place', name: 'Occidental Mindoro, Philippines' },
  };
  return [
    { tag: 'link', attrs: { rel: 'canonical', href: `${site}/` }, injectTo: 'head' },
    { tag: 'meta', attrs: { property: 'og:url', content: `${site}/` }, injectTo: 'head' },
    { tag: 'meta', attrs: { property: 'og:image', content: logo }, injectTo: 'head' },
    { tag: 'meta', attrs: { name: 'twitter:image', content: logo }, injectTo: 'head' },
    { tag: 'script', attrs: { type: 'application/ld+json' }, children: JSON.stringify(jsonLd), injectTo: 'head' },
  ];
}

/** Vite plugin: replaces the relative social-preview images with absolute ones and adds the tags above. */
export function seoPlugin(env) {
  const site = siteUrl(env);
  return {
    name: 'infrawatch-seo',
    transformIndexHtml(html) {
      if (!site) return html;
      const stripped = html
        .replace(/\s*<meta property="og:image" content="\/infrawatch-logo\.png" \/>/, '')
        .replace(/\s*<meta name="twitter:image" content="\/infrawatch-logo\.png" \/>/, '');
      return { html: stripped, tags: seoTags(site) };
    },
  };
}
