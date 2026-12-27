import type { MetadataRoute } from 'next';
import { languageAlternates, localePath, siteUrl, TRANSLATED_PATHS } from '@/lib/site';

export const dynamic = 'force-dynamic';

/** Every page worth finding. No dates: one that is not a real change teaches a crawler to ignore them. */
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...TRANSLATED_PATHS.flatMap(path => (['en', 'ar'] as const).map(locale => ({
      url: siteUrl() + localePath(path, locale),
      alternates: { languages: languageAlternates(path) },
    }))),
    ...['/video-creator', '/credits', '/privacy', '/terms'].map(path => ({ url: siteUrl() + path })),
  ];
}
