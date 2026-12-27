import { cookies } from 'next/headers';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { LOCALE_COOKIE, resolveLocale } from '@/lib/i18n';
import { pageMetadata } from '@/lib/site';

export async function generateMetadata() {
  const locale = resolveLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  return pageMetadata({ path: '/video-creator', locale, translated: false, ...PAGE_WORDS[locale].studio });
}

export default function StudioLayout({ children }: { children: React.ReactNode }) {
  return children;
}
