'use client';

import { useState } from 'react';
import { Dialog } from '@/components/Dialog';
import { useLocale } from '@/components/LocaleProvider';
import { DICTIONARIES, LOCALES } from '@/lib/i18n';
import { localePath } from '@/lib/site';
import { LANGUAGE_PROMPT } from './landingCopy';

/**
 * Asked once, on a first visit: English or Arabic. The choice is the same
 * cookie the language switch sets, so the studio opens in it too. Closing
 * without choosing keeps the language on screen, and is not asked again.
 */
export function LanguageChoice({ ask }: { ask: boolean }) {
  const { locale, setLocale } = useLocale();
  const [open, setOpen] = useState(ask);
  const choose = (next: typeof locale) => {
    setLocale(next);
    setOpen(false);
    if (next !== locale) window.location.assign(localePath('/', next));
  };
  return (
    <Dialog
      isOpen={open}
      onClose={() => choose(locale)}
      label={`${LANGUAGE_PROMPT.en} · ${LANGUAGE_PROMPT.ar}`}
      panelClassName="w-[min(92vw,380px)] rounded-2xl border border-slate-700 bg-slate-900 p-6 text-center"
    >
      <p lang="en" className="text-[15px] font-semibold text-slate-100">{LANGUAGE_PROMPT.en}</p>
      <p lang="ar" dir="rtl" className="mt-1 text-[15px] font-semibold text-slate-100">{LANGUAGE_PROMPT.ar}</p>
      <div className="mt-5 grid grid-cols-2 gap-3">
        {LOCALES.map(id => (
          <button
            key={id}
            lang={id}
            onClick={() => choose(id)}
            className="h-11 rounded-xl border border-slate-700 text-[15px] font-semibold text-slate-100 hover:bg-gold hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            {DICTIONARIES[id].languageName}
          </button>
        ))}
      </div>
    </Dialog>
  );
}
