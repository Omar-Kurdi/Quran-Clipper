import { GuidesIndex } from '@/components/landing/GuidesIndex';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/guides', locale: 'en', ...PAGE_WORDS.en.guides });

export default function Guides() {
  return <GuidesIndex />;
}
