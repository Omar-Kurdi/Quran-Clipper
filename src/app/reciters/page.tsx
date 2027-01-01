import { RecitersPage } from '@/components/landing/RecitersPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';
import { publicReciters } from '@/lib/publicReciters';
import { readySurahs } from '@/lib/qfRecitations';
import { readyWarshSurahs } from '@/lib/warshTest';
import { RECITERS } from '@/lib/quranData';

/** Per request: a server cuts more surahs while it runs. */
export const dynamic = 'force-dynamic';

export const generateMetadata = () => pageMetadata({ path: '/reciters', locale: 'en', ...PAGE_WORDS.en.reciters });

export default function Reciters() {
  return <RecitersPage reciters={publicReciters(RECITERS, { ...readySurahs(), ...readyWarshSurahs() })} />;
}
