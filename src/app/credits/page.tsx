import { LegalPage } from '@/components/landing/LegalPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/credits', locale: 'en', ...PAGE_WORDS.en.credits });

export default function Credits() {
  return <LegalPage document="credits" />;
}
