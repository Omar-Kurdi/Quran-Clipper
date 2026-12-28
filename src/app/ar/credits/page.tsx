import { LegalPage } from '@/components/landing/LegalPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/credits', locale: 'ar', ...PAGE_WORDS.ar.credits });

export default function ArabicCredits() {
  return <LegalPage document="credits" />;
}
