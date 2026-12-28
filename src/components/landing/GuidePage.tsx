'use client';

import Link from 'next/link';
import { useLocale } from '@/components/LocaleProvider';
import type { Locale } from '@/lib/i18n';
import { GUIDE_SLUGS, localePath, type GuideSlug } from '@/lib/site';
import { GUIDES, GUIDE_FRAME } from './guideCopy';
import { LANDING_COPY } from './landingCopy';
import { SiteFooter, SiteHeader } from './SiteChrome';
import { translationLanguages } from './translationLanguages';
import { StepVideo } from './StepVideo';
import { StudioLink } from './StudioLink';
import './landing.css';

/** One how-to: the steps, the studio shown doing them, and what people ask next. */
export function GuidePage({ slug }: { slug: GuideSlug }) {
  const { locale } = useLocale();
  const copy = LANDING_COPY[locale];
  const frame = GUIDE_FRAME[locale];
  const guide = GUIDES[locale][slug];
  return (
    <div className="legal guide">
      <SiteHeader copy={copy} />
      <main className="legal-body">
        <h1>{guide.title}</h1>
        <p>{guide.intro}</p>
        <ol className="guide-steps">
          {guide.steps.map(step => (
            <li key={step.title}>
              <h2>{step.title}</h2>
              <p>{step.body}</p>
              {step.video && <StepVideo src={`/landing/${locale}/${step.video}`} />}
            </li>
          ))}
        </ol>
        <p><StudioLink className="lp-cta">{frame.open}</StudioLink></p>
        <h2>{frame.questions}</h2>
        {guide.questions.map(({ q, a }) => (
          <section key={q}>
            <h3>{q}</h3>
            <p>{a}</p>
          </section>
        ))}
        {guide.languages && <Languages locale={locale} />}
        <h2>{frame.more}</h2>
        <ul>
          {GUIDE_SLUGS.filter(other => other !== slug).map(other => (
            <li key={other}><Link href={localePath(`/guides/${other}`, locale)}>{GUIDES[locale][other].title}</Link></li>
          ))}
          <li><Link href={localePath('/reciters', locale)}>{frame.reciters}</Link></li>
        </ul>
      </main>
      <SiteFooter copy={copy} />
    </div>
  );
}

/** The languages a translation can be shown in, each under its own name for itself. */
function Languages({ locale }: { locale: Locale }) {
  return (
    <>
      <h2>{GUIDE_FRAME[locale].languages}</h2>
      <p>{GUIDE_FRAME[locale].languagesIntro}</p>
      <ul className="language-list">
        {translationLanguages(locale).map(language => (
          <li key={language.code}>
            <span lang={language.code} dir="auto">{language.own}</span>
            {language.own !== language.name && <small>{language.name}</small>}
          </li>
        ))}
      </ul>
    </>
  );
}
