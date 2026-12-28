'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useLocale } from '@/components/LocaleProvider';
import { localePath, pathLocale } from '@/lib/site';
import { GUIDE_FRAME } from './guideCopy';
import type { LandingCopy } from './landingCopy';
import { StudioLink } from './StudioLink';

const SOURCE = 'https://github.com/Omar-Kurdi/Quran-Clipper';
/** The studio's own channel: Shorts made with it. */
const YOUTUBE = 'https://www.youtube.com/@Quran-Clipper/shorts';

/** The public pages' header: the name home, the other language, and the way into the studio. */
export function SiteHeader({ copy }: { copy: LandingCopy }) {
  const { locale, setLocale } = useLocale();
  const pathname = usePathname();
  // Read from the address, not `locale`: `setLocale` redraws this link before the browser follows it, and it led back to itself.
  const other = pathLocale(pathname) === 'ar' ? 'en' : 'ar';
  const otherAddress = localePath(pathname.replace(/^\/ar(?=\/|$)/, '') || '/', other);
  return (
    <header className="lp-top">
      <Link href={localePath('/', locale)} className="lp-wordmark">
        <Image src="/landing/logo-96.png" alt="" width={34} height={34} />
        Quran-Clipper
      </Link>
      <nav>
        {/* A full load, not a <Link>: the page's language and direction are set by the server from its address. */}
        <a className="lp-lang" lang={other} hrefLang={other} aria-label={copy.nav.languageLabel} href={otherAddress} onClick={() => setLocale(other)}>
          {copy.nav.language}
        </a>
        <StudioLink className="lp-open">{copy.nav.open}</StudioLink>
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
        <Link href={localePath('/guides', locale)}>{GUIDE_FRAME[locale].heading}</Link>
        <Link href={localePath('/reciters', locale)}>{GUIDE_FRAME[locale].reciters}</Link>
        <Link href={localePath('/privacy', locale)}>{copy.footer.privacy}</Link>
        <Link href={localePath('/terms', locale)}>{copy.footer.terms}</Link>
        <Link href={localePath('/credits', locale)}>{copy.footer.credits}</Link>
        <a href={YOUTUBE} rel="noopener">{copy.footer.youtube}</a>
        <a href={SOURCE} rel="noopener">{copy.footer.source}</a>
      </nav>
    </footer>
  );
}
