import { HomePage } from '@/components/landing/HomePage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/', locale: 'ar', ...PAGE_WORDS.ar.home });

export default function ArabicHome() {
  return <HomePage locale="ar" />;
}
