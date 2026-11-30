import type { Metadata } from 'next';
import { cookies } from 'next/headers';
import { Landing } from '@/components/landing/Landing';
import { LOCALE_COOKIE } from '@/lib/i18n';

export const metadata: Metadata = {
  title: 'Quran-Clipper — recitation clips, captioned to the voice',
  description:
    'Make vertical Quran recitation videos with captions timed to the reciter: ten built-in reciters or your own recording, translations, and Shorts, Reels and TikTok sizes, rendered in your browser.',
};

export default async function Home() {
  // No language on record is a first visit: the page asks which, and the studio follows the answer.
  const chosen = (await cookies()).has(LOCALE_COOKIE);
  return <Landing askLanguage={!chosen} />;
}
