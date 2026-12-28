import { LegalPage } from '@/components/landing/LegalPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/privacy', locale: 'en', ...PAGE_WORDS.en.privacy });

export default function Privacy() {
  return <LegalPage document="privacy" />;
}
