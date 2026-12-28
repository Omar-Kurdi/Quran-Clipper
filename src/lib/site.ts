import type { Metadata } from 'next';
import type { Locale } from './i18n';

/**
 * Where the public pages say they live: the address in canonical links, the
 * sitemap and link previews. `SITE_URL` changes it for a studio hosted
 * elsewhere; it is read on the server, at run time.
 */
export const siteUrl = (env: Record<string, string | undefined> = process.env): string =>
  (env.SITE_URL?.trim() || 'https://quran.furqanlabs.com').replace(/\/+$/, '');

/** Set by the middleware on every request: the language the address itself names, or empty. */
export const PATH_LOCALE_HEADER = 'x-qc-path-locale';

export const GUIDE_SLUGS = ['quran-video-for-tiktok-reels-shorts', 'caption-your-own-recitation', 'quran-video-with-translation'] as const;
export type GuideSlug = (typeof GUIDE_SLUGS)[number];
export const isGuideSlug = (slug: string): slug is GuideSlug => (GUIDE_SLUGS as readonly string[]).includes(slug);

/** Pages with an address in each language: English at the path, Arabic under `/ar`. */
export const TRANSLATED_PATHS: readonly string[] = [
  '/', '/reciters', '/guides', ...GUIDE_SLUGS.map(slug => `/guides/${slug}`), '/credits', '/privacy', '/terms',
];

/** One of `TRANSLATED_PATHS` at its address in `locale`. */
export const localePath = (path: string, locale: Locale): string =>
  locale === 'en' ? path : path === '/' ? '/ar' : `/ar${path}`;

/** The language an address names, or null where the visitor's own choice decides, as it does in the studio. */
export function pathLocale(pathname: string): Locale | null {
  const path = pathname.length > 1 ? pathname.replace(/\/$/, '') : pathname;
  if (path === '/ar' || path.startsWith('/ar/')) return 'ar';
  return TRANSLATED_PATHS.includes(path) ? 'en' : null;
}

/** The same page in each language, for `hreflang`: what tells a search engine to show Arabic readers the Arabic one. */
export const languageAlternates = (path: string): Record<string, string> => ({
  en: siteUrl() + localePath(path, 'en'),
  ar: siteUrl() + localePath(path, 'ar'),
  'x-default': siteUrl() + localePath(path, 'en'),
});

/** The picture a shared link shows. */
const shareImage = (locale: Locale) => ({
  url: `${siteUrl()}/landing/share-${locale}.png`,
  width: 1200,
  height: 630,
  alt: locale === 'ar' ? 'Quran-Clipper: اصنع فيديوهات قرآن بآيات تتبع التلاوة' : 'Quran-Clipper: make Quran videos captioned to the recitation',
});

interface PageWords {
  path: string;
  locale: Locale;
  title: string;
  description: string;
  /** Whether the page has an address in each language. */
  translated?: boolean;
}

/** What a public page tells search engines and link previews. */
export function pageMetadata({ path, locale, title, description, translated = true }: PageWords): Metadata {
  const url = siteUrl() + (translated ? localePath(path, locale) : path);
  const images = [shareImage(locale)];
  return {
    title,
    description,
    alternates: { canonical: url, ...(translated ? { languages: languageAlternates(path) } : {}) },
    openGraph: {
      type: 'website', siteName: 'Quran-Clipper', url, title, description, images,
      locale: locale === 'ar' ? 'ar_AR' : 'en_US',
    },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

/** The studio described as an application, in schema.org's terms. States only what the page itself says. */
export function studioJsonLd(locale: Locale, description: string): string {
  return JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Quran-Clipper',
    url: siteUrl() + localePath('/', locale),
    description,
    inLanguage: ['en', 'ar'],
    applicationCategory: 'MultimediaApplication',
    operatingSystem: 'Any',
    browserRequirements: 'Requires JavaScript',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    publisher: { '@type': 'Organization', name: 'FurqanLabs', url: 'https://furqanlabs.com/' },
    sameAs: ['https://www.youtube.com/@Quran-Clipper', 'https://github.com/Omar-Kurdi/Quran-Clipper'],
  }).replace(/</g, '\\u003c');
}
