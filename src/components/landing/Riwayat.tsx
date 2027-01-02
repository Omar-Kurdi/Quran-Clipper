import type { PublicReciter } from '@/lib/publicReciters';
import { qpcPageFamily } from '@/lib/mushafFonts';
import { useFace, usePageFont } from './HeroDemo';
import type { LandingCopy } from './landingCopy';

/**
 * One ayah as each riwayah has it: Al-Fatihah's "King of the Day of Judgement",
 * the Hafs 1:4 and the Warsh 1:3, which differ in their first word. Hafs is the
 * Madani mushaf's own glyphs, with the words as text where its page font is
 * missing; Warsh is the King Fahd Complex's text, v3.0, in its own font, both
 * as published.
 */
const HAFS = { page: 1, glyphs: ['\ufc4e', '\ufc4f', '\ufc50'], words: ['مَـٰلِكِ', 'يَوْمِ', 'ٱلدِّينِ'] };
const WARSH = { url: '/fonts/unicode/kfgqpc_warsh_v30.ttf', words: ['مَلِكِ', 'يَوْمِ', 'ࡴ۬لدِّينِ࣌'] };

function Ayah({ words, label, family, shown = true }: { words: string[]; label: string; family: string; shown?: boolean }) {
  return (
    <p className="riwayah-ayah" dir="rtl" lang="ar" aria-label={label} style={{ fontFamily: family, visibility: shown ? undefined : 'hidden' }}>
      <mark aria-hidden>{words[0]}</mark><span aria-hidden> {words.slice(1).join(' ')}</span>
    </p>
  );
}

/** The two riwayat the studio has, side by side in the colours it gives them. Left out where no Warsh recitation is installed. */
export function Riwayat({ copy, reciters }: { copy: LandingCopy; reciters: PublicReciter[] }) {
  const madani = usePageFont(HAFS.page);
  const warshFace = useFace('QC Warsh', WARSH.url);
  const warsh = reciters.filter(reciter => reciter.riwayah).length;
  if (!warsh) return null;
  const sides = [
    { ...copy.riwayat.hafs, id: 'hafs', count: reciters.length - warsh,
      ayah: <Ayah words={madani ? HAFS.glyphs : HAFS.words} label={HAFS.words.join(' ')} family={madani ? `'${qpcPageFamily(HAFS.page)}', serif` : "'Amiri', serif"} /> },
    { ...copy.riwayat.warsh, id: 'warsh', count: warsh,
      ayah: <Ayah words={WARSH.words} label={WARSH.words.join(' ')} family="'QC Warsh', serif" shown={warshFace} /> },
  ];
  return (
    <section className="lp-riwayat" aria-labelledby="lp-riwayat-title">
      <h2 id="lp-riwayat-title">{copy.riwayat.title}</h2>
      <p className="lp-lede">{copy.riwayat.body}</p>
      <div className="riwayat">
        {sides.map(side => (
          <article key={side.id} className={`is-${side.id}`} aria-label={side.full}>
            <h3><span className={`riwayah-chip ${side.id === 'warsh' ? 'is-warsh' : ''}`}>{side.name}{side.status && ` · ${side.status}`}</span> <span>{side.full}</span></h3>
            {side.ayah}
            <p className="riwayah-said">{side.said} <span>{side.ref}</span></p>
            <p className="riwayah-offer">{side.offer(side.count)}</p>
          </article>
        ))}
      </div>
    </section>
  );
}
