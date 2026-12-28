import { GuidesIndex } from '@/components/landing/GuidesIndex';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/guides', locale: 'ar', ...PAGE_WORDS.ar.guides });

export default function ArabicGuides() {
  return <GuidesIndex />;
}
