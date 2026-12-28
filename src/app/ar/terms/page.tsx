import { LegalPage } from '@/components/landing/LegalPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/terms', locale: 'ar', ...PAGE_WORDS.ar.terms });

export default function ArabicTerms() {
  return <LegalPage document="terms" />;
}
