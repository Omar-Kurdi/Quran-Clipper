import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { HomePage } from '@/components/landing/HomePage';
import { PAGE_WORDS } from '@/components/landing/pageWords';
import { LOCALE_COOKIE } from '@/lib/i18n';
import { pageMetadata } from '@/lib/site';

export const generateMetadata = () => pageMetadata({ path: '/', locale: 'en', ...PAGE_WORDS.en.home });

export default async function Home() {
  // Someone who chose Arabic goes to its address. A search engine keeps no cookies, so it reads both.
  // A link on this site to the English address means English, and opened in a new tab it has not saved that yet.
  const fromHere = (await headers()).get('sec-fetch-site') === 'same-origin';
  if (!fromHere && (await cookies()).get(LOCALE_COOKIE)?.value === 'ar') redirect('/ar');
  return <HomePage locale="en" />;
}
