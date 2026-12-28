'use client';

import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';

/**
 * The way into the studio, in the language of the page it is on.
 *
 * The page's language comes from its address and the studio's from the saved
 * choice, and the two can differ: someone with English saved who opened an
 * Arabic guide got an Arabic studio that turned English on reload.
 */
export function StudioLink({ className, children }: { className: string; children: React.ReactNode }) {
  const { locale, setLocale } = useLocale();
  const keep = () => setLocale(locale);
  return <Link className={className} href="/video-creator" onClick={keep} onAuxClick={keep}>{children}</Link>;
}
