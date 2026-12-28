'use client';

import { useState } from 'react';
import { useLocale } from '@/components/LocaleProvider';
import { DICTIONARIES, LOCALES, type Locale } from '@/lib/i18n';
import { localePath } from '@/lib/site';
import { LANGUAGE_PROMPT } from './landingCopy';

/**
 * Asked once, on a first visit: English or Arabic. The choice is the same
 * cookie the language switch sets, so the studio opens in it too.
 *
 * A bar at the foot of the page rather than a dialog over it: someone arriving
 * from a search sees what they came for first, and need not answer.
 */
export function LanguageChoice({ ask }: { ask: boolean }) {
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(ask);
  if (!open) return null;
  const choose = (next: Locale) => {
    setLocale(next);
    setOpen(false);
    if (next !== locale) window.location.assign(localePath('/', next));
  };
  return (
    <section className="lp-language" aria-label={`${LANGUAGE_PROMPT.en} · ${LANGUAGE_PROMPT.ar}`}>
      <p><span lang="en">{LANGUAGE_PROMPT.en}</span> <span lang="ar" dir="rtl">{LANGUAGE_PROMPT.ar}</span></p>
      <div>
        {LOCALES.map(id => <button key={id} type="button" lang={id} onClick={() => choose(id)}>{DICTIONARIES[id].languageName}</button>)}
      </div>
    </section>
  );
}
