'use client';

import { useT } from '@/components/LocaleProvider';

/** Which riwayah something is in: its name on its colour, amber for Hafs and green for Warsh, whatever the page's own accent is. */
export function RiwayahChip({ warsh }: { warsh: boolean }) {
  const t = useT();
  return (
    <span className={`riwayah-chip ${warsh ? 'is-warsh' : ''}`}>
      {warsh ? <>{t.source.warsh} <span className="font-medium">· {t.source.testing}</span></> : t.source.hafs}
    </span>
  );
}

/** Hafs or Warsh, before anything else is chosen: it decides the text, the face and the reciters. */
export function RiwayahSwitch({ warsh, onChange }: { warsh: boolean; onChange: (warsh: boolean) => void }) {
  const t = useT();
  return (
    <fieldset className="min-w-0">
      <legend className="text-xs font-semibold text-slate-300 mb-1.5">{t.source.riwayah}</legend>
      <div className="grid grid-cols-2 gap-1 p-1 rounded-xl border border-slate-800 bg-slate-950">
        {[false, true].map(each => (
          <label
            key={String(each)}
            className={`h-10 rounded-lg flex items-center justify-center text-[13px] font-semibold cursor-pointer has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold ${
              warsh === each ? 'bg-amber-500 text-slate-950' : 'text-slate-300 hover:bg-slate-800'
            }`}
          >
            <input type="radio" name="riwayah" checked={warsh === each} onChange={() => onChange(each)} className="sr-only" />
            {each ? t.source.warsh : t.source.hafs}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
