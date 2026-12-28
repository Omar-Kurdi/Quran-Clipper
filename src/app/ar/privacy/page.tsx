import { LegalPage } from '@/components/landing/LegalPage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/privacy', locale: 'ar', ...PAGE_WORDS.ar.privacy });

export default function ArabicPrivacy() {
  return <LegalPage document="privacy" />;
}
