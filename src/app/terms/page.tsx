import { LegalPage } from '@/components/landing/LegalPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/terms', locale: 'en', ...PAGE_WORDS.en.terms });

export default function Terms() {
  return <LegalPage document="terms" />;
}
