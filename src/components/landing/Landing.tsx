'use client';

import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';
import type { PublicReciter } from '@/lib/publicReciters';
import { GUIDE_SLUGS, localePath } from '@/lib/site';
import { GUIDES, GUIDE_FRAME } from './guideCopy';
import { HeroDemo } from './HeroDemo';
import { LanguageChoice } from './LanguageChoice';
import { LANDING_COPY, type LandingCopy } from './landingCopy';
import { Riwayat } from './Riwayat';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { StepVideo } from './StepVideo';
import { StudioLink } from './StudioLink';
import './landing.css';

/**
 * The public front page: what the studio makes, shown running, then how, then
 * the way in. Everything links on to /video-creator; nothing here needs an
 * account or asks for anything -- bar, on a first visit, which language
 * (`askLanguage`, when no choice is on record yet).
 */
export function Landing({ askLanguage = false, reciters }: { askLanguage?: boolean; reciters: PublicReciter[] }) {
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];
  return (
    <div className="landing">
      <SiteHeader copy={copy} />
      <main>
        <section className="lp-hero" aria-labelledby="lp-title">
          <div className="lp-hero-text">
            <h1 id="lp-title">{copy.hero.title}</h1>
            <p>{copy.hero.body}</p>
            <StudioLink className="lp-cta">{copy.hero.open}</StudioLink>
          </div>
          <HeroDemo copy={copy.hero} />
        </section>

        <Riwayat copy={copy} reciters={reciters} />
        <Steps copy={copy} locale={locale} />

        <Reciters copy={copy} reciters={reciters} />
        <Facts copy={copy} />

        <section className="lp-guides" aria-labelledby="lp-guides-title">
          <h2 id="lp-guides-title">{GUIDE_FRAME[locale].heading}</h2>
          <ul>
            {GUIDE_SLUGS.map(slug => (
              <li key={slug}><Link href={localePath(`/guides/${slug}`, locale)}>{GUIDES[locale][slug].title}</Link></li>
            ))}
          </ul>
        </section>

        <section className="lp-closing" aria-labelledby="lp-closing-title">
          <h2 id="lp-closing-title">{copy.closing.title}</h2>
          <p>{copy.closing.body}</p>
          <StudioLink className="lp-cta">{copy.closing.open}</StudioLink>
        </section>
      </main>
      <SiteFooter copy={copy} />
      <LanguageChoice ask={askLanguage} />
    </div>
  );
}

function Steps({ copy, locale }: { copy: LandingCopy; locale: string }) {
  return (
    <section className="lp-steps" aria-labelledby="lp-steps-title">
      <h2 id="lp-steps-title">{copy.steps.title}</h2>
      <p className="lp-lede">{copy.steps.intro}</p>
      <ol>
        {copy.steps.items.map(step => (
          <li key={step.video}>
            <div className="lp-step-text">
              <span className="lp-tab">{step.tab}</span>
              <h3>{step.title}</h3>
              <p>{step.body}</p>
            </div>
            <StepVideo src={`/landing/${locale}/${step.video}`} />
          </li>
        ))}
      </ol>
    </section>
  );
}

function Reciters({ copy, reciters }: { copy: LandingCopy; reciters: PublicReciter[] }) {
  return (
    <section className="lp-reciters" aria-labelledby="lp-reciters-title">
      <h2 id="lp-reciters-title">{copy.reciters.title}</h2>
      <p className="lp-lede">{copy.reciters.body}</p>
      <ul>
        {reciters.map(r => (
          <li key={`${r.name}|${r.riwayah ?? ''}`}>
            <span className="ar" lang="ar" dir="rtl">{r.arabicName}</span>
            <span className="en" lang="en" dir="ltr">{r.name}</span>
            {r.riwayah && <span className="riwayah-chip is-warsh">{copy.riwayat.warsh.name} · {copy.riwayat.warsh.status}</span>}
          </li>
        ))}
        <li className="own"><span className="en">{copy.reciters.own}</span></li>
      </ul>
    </section>
  );
}

function Facts({ copy }: { copy: LandingCopy }) {
  return (
    <section className="lp-facts" aria-labelledby="lp-facts-title">
      <h2 id="lp-facts-title">{copy.facts.title}</h2>
      <dl>
        {copy.facts.items.map(item => (
          <div key={item.term}>
            <dt>{item.term}</dt>
            <dd>{item.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
