import { describe, expect, it } from 'vitest';
import { localePath, pageMetadata, pathLocale, siteUrl, studioJsonLd, TRANSLATED_PATHS } from './site';
import { publicPage } from './studioMode';

describe('public addresses', () => {
  it('names a language only where the page has an address in each', () => {
    expect(pathLocale('/')).toBe('en');
    expect(pathLocale('/ar')).toBe('ar');
    expect(pathLocale('/ar/reciters')).toBe('ar');
    expect(pathLocale('/guides/caption-your-own-recitation/')).toBe('en');
    // The visitor's own choice decides these, as it always has.
    for (const path of ['/video-creator', '/arabic']) expect(pathLocale(path)).toBeNull();
    for (const path of ['/guides', '/privacy', '/terms', '/credits']) {
      expect(pathLocale(path)).toBe('en');
      expect(pathLocale(`/ar${path}`)).toBe('ar');
    }
  });

  it('gives every page one Arabic address, read back as Arabic, open whatever the token says', () => {
    for (const path of TRANSLATED_PATHS) {
      expect(pathLocale(localePath(path, 'ar'))).toBe('ar');
      expect(publicPage(path) && publicPage(localePath(path, 'ar'))).toBe(true);
    }
    expect(localePath('/', 'ar')).toBe('/ar');
  });

  it('takes the address from SITE_URL, without a trailing slash', () => {
    expect(siteUrl({ SITE_URL: 'https://example.org/' })).toBe('https://example.org');
    expect(siteUrl({})).toBe('https://quran.furqanlabs.com');
  });

  it('points each language at itself and at the other', () => {
    const { alternates } = pageMetadata({ path: '/reciters', locale: 'ar', title: 't', description: 'd' });
    expect(alternates?.canonical).toBe(`${siteUrl()}/ar/reciters`);
    expect(alternates?.languages).toMatchObject({ en: `${siteUrl()}/reciters`, ar: `${siteUrl()}/ar/reciters` });
  });

  it('cannot close its own script tag', () => {
    expect(studioJsonLd('en', '</script>')).not.toContain('</script>');
  });
});
