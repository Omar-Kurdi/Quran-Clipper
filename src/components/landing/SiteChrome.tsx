'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale } from '@/components/LocaleProvider';
import { localePath, pathLocale } from '@/lib/site';
import { GUIDE_FRAME } from './guideCopy';
import type { LandingCopy } from './landingCopy';

const SOURCE = 'https://github.com/Omar-Kurdi/Quran-Clipper';
/** The studio's own channel: Shorts made with it. */
const YOUTUBE = 'https://www.youtube.com/@Quran-Clipper/shorts';

/** The public pages' header: the name home, the other language, and the way into the studio. */
export function SiteHeader({ copy }: { copy: LandingCopy }) {
  const { locale, setLocale } = useLocale();
  const pathname = usePathname();
  const other = locale === 'en' ? 'ar' : 'en';
  // A page with an address in each language is left for the other one; the rest are swapped in place. Read from the
  // address, not `locale`: `setLocale` redraws this link before the browser follows it, and it led back to itself.
  const named = pathLocale(pathname);
  const otherAddress = named && localePath(pathname.replace(/^\/ar(?=\/|$)/, '') || '/', named === 'en' ? 'ar' : 'en');
  return (
    <header className="lp-top">
      <Link href={localePath('/', locale)} className="lp-wordmark">
        <Image src="/landing/logo-96.png" alt="" width={34} height={34} />
        Quran-Clipper
      </Link>
      <nav>
        {otherAddress ? (
          // A full load, not a <Link>: the page's language and direction are set by the server from its address.
          <a className="lp-lang" lang={other} hrefLang={other} aria-label={copy.nav.languageLabel} href={otherAddress} onClick={() => setLocale(other)}>
            {copy.nav.language}
          </a>
        ) : (
          <button type="button" className="lp-lang" lang={other} aria-label={copy.nav.languageLabel} onClick={() => setLocale(other)}>
            {copy.nav.language}
          </button>
        )}
        <Link className="lp-open" href="/video-creator">{copy.nav.open}</Link>
      </nav>
    </header>
  );
}

export function SiteFooter({ copy }: { copy: LandingCopy }) {
  const { locale } = useLocale();
  return (
    <footer className="lp-footer">
      <span className="lp-foot-brand">
        <span className="lp-wordmark">
          <Image src="/landing/logo-96.png" alt="" width={24} height={24} />
          {copy.footer.rights}
        </span>
        <span className="lp-partof">
          {copy.footer.partOf} <a href={copy.footer.home}>{copy.footer.brand}</a>
        </span>
      </span>
      <nav>
        <Link href={localePath('/reciters', locale)}>{GUIDE_FRAME[locale].reciters}</Link>
        <Link href="/privacy">{copy.footer.privacy}</Link>
        <Link href="/terms">{copy.footer.terms}</Link>
        <Link href="/credits">{copy.footer.credits}</Link>
        <a href={YOUTUBE} rel="noopener">{copy.footer.youtube}</a>
        <a href={SOURCE} rel="noopener">{copy.footer.source}</a>
      </nav>
    </footer>
  );
}
