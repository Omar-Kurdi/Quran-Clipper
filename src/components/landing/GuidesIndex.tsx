'use client';

import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';
import { GUIDE_SLUGS, localePath } from '@/lib/site';
import { GUIDES, GUIDE_FRAME } from './guideCopy';
import { LANDING_COPY } from './landingCopy';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { StudioLink } from './StudioLink';
import './landing.css';

/** Every guide, each with what it answers. */
export function GuidesIndex() {
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];
  const frame = GUIDE_FRAME[locale];
  return (
    <div className="legal guide">
      <SiteHeader copy={copy} />
      <main className="legal-body">
        <h1>{frame.heading}</h1>
        {GUIDE_SLUGS.map(slug => (
          <section key={slug}>
            <h2><Link href={localePath(`/guides/${slug}`, locale)}>{GUIDES[locale][slug].title}</Link></h2>
            <p>{GUIDES[locale][slug].description}</p>
          </section>
        ))}
        <p><StudioLink className="lp-cta">{frame.open}</StudioLink></p>
      </main>
      <SiteFooter copy={copy} />
    </div>
  );
}
