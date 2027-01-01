import { cookies } from 'next/headers';
import { LOCALE_COOKIE, type Locale } from '@/lib/i18n';
import { publicReciters } from '@/lib/publicReciters';
import { readySurahs } from '@/lib/qfRecitations';
import { readyWarshSurahs } from '@/lib/warshTest';
import { RECITERS } from '@/lib/quranData';
import { studioJsonLd } from '@/lib/site';
import { Landing } from './Landing';
import { PAGE_WORDS } from './pageWords';

/** The front page at its address in one language. */
export async function HomePage({ locale }: { locale: Locale }) {
  // No language on record is a first visit: the English address asks which. The Arabic one has already been told.
  const ask = locale === 'en' && !(await cookies()).has(LOCALE_COOKIE);
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: studioJsonLd(locale, PAGE_WORDS[locale].home.description) }}
      />
      <Landing askLanguage={ask} reciters={publicReciters(RECITERS, { ...readySurahs(), ...readyWarshSurahs() })} />
    </>
  );
}
