import { FONT_WARSH, FONTS_ARABIC, type VerseData } from './quranData';

/**
 * Applies `fill` -- which takes words, page glyphs and IndoPak spellings from
 * the corpus -- to the Hafs captions only. The corpus is Hafs, and its glyphs
 * are what the timeline draws: a Warsh caption given them showed Hafs words
 * over Warsh text. Returns `verses` itself when there is nothing to fill.
 */
export function hafsOnly(verses: VerseData[], fill: (verses: VerseData[]) => VerseData[]): VerseData[] {
  const hafs = verses.filter(verse => !verse.riwayah);
  if (hafs.length === verses.length) return fill(verses);
  const filled = fill(hafs);
  if (filled === hafs || !hafs.length) return verses;
  let next = 0;
  return verses.map(verse => (verse.riwayah ? verse : filled[next++]));
}

/** The faces a clip may be drawn in: Warsh has its own, and Hafs is not offered it. */
export function fontsFor(warsh: boolean): typeof FONTS_ARABIC {
  return FONTS_ARABIC.filter(font => (font.id === FONT_WARSH) === warsh);
}

export const isWarsh = (verses: VerseData[]): boolean => verses.some(verse => verse.riwayah === 'warsh');

/** The face a clip is drawn in, whatever its settings say: a look picked for it brings a Hafs face along. */
export function fontFor(verses: VerseData[], chosen: string): string {
  return isWarsh(verses) ? FONT_WARSH : chosen;
}

/** As it is written on a video and in a description. */
export const WARSH_NAME = { ar: 'رواية ورش عن نافع', en: 'Warsh ʿan Nāfiʿ' };
export const HAFS_NAME = { ar: 'رواية حفص عن عاصم', en: 'Hafs ʿan ʿĀsim' };

/** Whether the riwayah is named on the video: unless it was chosen, on for Warsh and off for Hafs. */
export const namesRiwayah = (chosen: boolean | null | undefined, warsh: boolean): boolean => chosen ?? warsh;

/** The riwayah's line on the surah badge, or '' when it is not named or the clip's own subtitle already names it. */
export function riwayahLine(subtitle: string | undefined, chosen: boolean | null | undefined, warsh: boolean): string {
  const name = (warsh ? WARSH_NAME : HAFS_NAME).ar;
  return namesRiwayah(chosen, warsh) && !subtitle?.includes(name) ? name : '';
}

/** How many ayahs each surah has in the Warsh mushaf (the last Madani count), from the King Fahd Complex's Warsh text, v3.0: 6214 in all. */
const WARSH_AYAHS = [
  7, 285, 200, 175, 122, 167, 206, 76, 130, 109, 121, 111, 44, 54, 99, 128, 110, 105, 99,
  134, 111, 76, 119, 62, 77, 226, 95, 88, 69, 59, 33, 30, 73, 54, 46, 82, 182, 86,
  72, 84, 53, 50, 89, 56, 36, 34, 39, 29, 18, 45, 60, 47, 61, 55, 77, 99, 28,
  21, 24, 13, 14, 11, 11, 18, 12, 12, 31, 52, 52, 44, 30, 28, 18, 55, 39, 31,
  50, 40, 45, 42, 29, 19, 36, 25, 22, 17, 19, 26, 32, 20, 15, 21, 11, 8, 8,
  20, 5, 8, 9, 11, 10, 8, 3, 9, 5, 5, 6, 3, 6, 3, 5, 4, 5, 6,
];

/** How many ayahs a surah has, as that riwayah counts them. */
export const surahAyahs = (surah: { number: number; numberOfAyahs: number }, warsh: boolean): number =>
  (warsh ? WARSH_AYAHS[surah.number - 1] : undefined) ?? surah.numberOfAyahs;

type Keyed = { verseKey: string; hafs?: { key: string; also?: string[] } };

/** The ayahs that translations and tafsir are kept under, which are the Hafs ones: more than one where a Warsh ayah joins them. */
export const publishedKeys = (verse: Keyed): string[] => (verse.hafs ? [verse.hafs.key, ...(verse.hafs.also ?? [])] : [verse.verseKey]);

/** What is published about a caption's ayah, out of texts kept by Hafs ayah. A text shared by the ayahs it joins is given once. */
export function publishedOn(verse: Keyed, texts: Record<string, string>): string | undefined {
  const found = publishedKeys(verse).map(key => texts[key]).filter(Boolean);
  return found.length ? [...new Set(found)].join(' ') : undefined;
}

/** The translations of a caption's ayah, by resource id, out of those that arrived by Hafs ayah: none unless every ayah it joins has one. */
export function publishedTranslations(verse: Keyed, arrived: Record<string, Record<string, string>>): Record<string, string> | undefined {
  const each = publishedKeys(verse).map(key => arrived[key]);
  if (each.some(texts => !texts)) return undefined;
  const ids = Object.keys(each[0]).filter(id => each.every(texts => texts[id]));
  return ids.length ? Object.fromEntries(ids.map(id => [id, each.map(texts => texts[id]).join(' ')])) : undefined;
}
