'use client';

import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';
import type { PublicReciter } from '@/lib/publicReciters';
import { localePath } from '@/lib/site';
import { GUIDE_FRAME } from './guideCopy';
import { LANDING_COPY } from './landingCopy';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { StudioLink } from './StudioLink';
import './landing.css';

/** Who can be chosen in the studio, and how much of each is ready. */
export function RecitersPage({ reciters }: { reciters: PublicReciter[] }) {
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];
  const frame = GUIDE_FRAME[locale];
  return (
    <div className="legal guide">
      <SiteHeader copy={copy} />
      <main className="legal-body">
        <h1>{frame.reciters}</h1>
        <p>{frame.recitersIntro}</p>
        <ul className="reciter-list">
          {reciters.map(reciter => (
            <li key={`${reciter.name}|${reciter.riwayah ?? ''}`}>
              <strong>{locale === 'ar' ? reciter.arabicName : reciter.name}</strong>
              <span lang={locale === 'ar' ? 'en' : 'ar'} dir="auto">{locale === 'ar' ? reciter.name : reciter.arabicName}</span>
              <small>
                {[...(reciter.riwayah ? [frame.warsh] : []), ...reciter.styles.map(style => frame.styles[style] ?? style), ...(reciter.surahs ? [frame.partial(reciter.surahs)] : [])].join(' · ')}
              </small>
            </li>
          ))}
        </ul>
        <p>
          {frame.recitersOwn}{' '}
          <Link href={localePath('/guides/caption-your-own-recitation', locale)}>{frame.recitersOwnLink}</Link>
        </p>
        <p><StudioLink className="lp-cta">{frame.open}</StudioLink></p>
      </main>
      <SiteFooter copy={copy} />
    </div>
  );
}
