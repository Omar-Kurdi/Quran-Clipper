'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';
import type { LandingCopy } from './landingCopy';

const SOURCE = 'https://github.com/Omar-Kurdi/Quran-Clipper';
/** The studio's own channel: Shorts made with it. */
const YOUTUBE = 'https://www.youtube.com/@Quran-Clipper/shorts';

/** The public pages' header: the name home, the other language, and the way into the studio. */
export function SiteHeader({ copy }: { copy: LandingCopy }) {
  const { locale, setLocale } = useLocale();
  return (
    <header className="lp-top">
      <Link href="/" className="lp-wordmark">
        <Image src="/landing/logo-96.png" alt="" width={34} height={34} />
        Quran-Clipper
      </Link>
      <nav>
        <button
          type="button"
          className="lp-lang"
          lang={locale === 'en' ? 'ar' : 'en'}
          aria-label={copy.nav.languageLabel}
          onClick={() => setLocale(locale === 'en' ? 'ar' : 'en')}
        >
          {copy.nav.language}
        </button>
        <Link className="lp-open" href="/video-creator">{copy.nav.open}</Link>
      </nav>
    </header>
  );
}

export function SiteFooter({ copy }: { copy: LandingCopy }) {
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
        <Link href="/privacy">{copy.footer.privacy}</Link>
        <Link href="/terms">{copy.footer.terms}</Link>
        <Link href="/credits">{copy.footer.credits}</Link>
        <a href={YOUTUBE} rel="noopener">{copy.footer.youtube}</a>
        <a href={SOURCE} rel="noopener">{copy.footer.source}</a>
      </nav>
    </footer>
  );
}
