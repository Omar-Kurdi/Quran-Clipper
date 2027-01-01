import { describe, expect, it } from 'vitest';
import { FONT_WARSH, type VerseData } from './quranData';
import { withGlyphs } from './mushafFonts';
import { fontFor, fontsFor, hafsOnly, riwayahLine, WARSH_NAME, publishedKeys, publishedOn, publishedTranslations, surahAyahs } from './riwayah';
import { SURAHS_LIST } from './quranData';
import { ayahTranslation, captionText, DEFAULT_TRANSLATION_ID } from './translations';
import { fetchedTafsir, shownTafsir } from './tafsirName';
import { normalizeArabic } from './arabic';
import { pauseKind } from './audioEditPlan';
import { carriesOn } from './clipSuggestions';
import { stopAllowedAfter } from './publishedPhrases';

const caption = (verseKey: string, arabic: string, riwayah?: 'warsh'): VerseData => ({
  verseNumber: 1, verseKey, textUthmani: arabic, translation: '', startTime: 0, endTime: 1, words: [{ arabic, translation: '' }],
  ...(riwayah ? { riwayah } : {}),
});
const corpus: VerseData[] = [{ ...caption('78:2', 'ٱلنَّبَإِ'), words: [{ arabic: 'ٱلنَّبَإِ', translation: '', glyph: 'x', glyphPage: 582 }] }];
const fill = (verses: VerseData[]) => withGlyphs(verses, corpus);

describe('hafsOnly', () => {
  it('leaves a Warsh caption without Hafs page glyphs, and the list itself untouched', () => {
    const warsh = [caption('78:2', 'اِ۬لنَّبَإِ', 'warsh')];
    expect(hafsOnly(warsh, fill)).toBe(warsh);
  });

  it('still fills Hafs captions, beside a Warsh one too', () => {
    const warsh = caption('78:2', 'اِ۬لنَّبَإِ', 'warsh');
    const filled = hafsOnly([warsh, caption('78:2', 'ٱلنَّبَإِ')], fill);
    expect(filled[0]).toBe(warsh);
    expect(filled[1].words?.[0].glyphPage).toBe(582);
  });
});

describe('the face of a riwayah', () => {
  it('keeps a Warsh clip in the Warsh face when a look brings a Hafs one', () => {
    expect(fontFor([caption('78:2', 'x', 'warsh')], 'DigitalKhatt')).toBe(FONT_WARSH);
    expect(fontFor([caption('78:2', 'x')], 'DigitalKhatt')).toBe('DigitalKhatt');
  });

  it('offers each riwayah only faces that draw it', () => {
    expect(fontsFor(true).map(font => font.id)).toEqual([FONT_WARSH]);
    expect(fontsFor(false).map(font => font.id)).not.toContain(FONT_WARSH);
  });
});

describe('riwayahLine', () => {
  it('names Warsh unless turned off, and Hafs only when turned on', () => {
    expect(riwayahLine('', undefined, true)).toBe(WARSH_NAME.ar);
    expect(riwayahLine('', false, true)).toBe('');
    expect(riwayahLine('', null, false)).toBe('');
    expect(riwayahLine('', true, false)).toContain('حفص');
  });

  it('never says the riwayah twice', () => {
    expect(riwayahLine('ليلة 27', undefined, true)).toBe(WARSH_NAME.ar);
    expect(riwayahLine(`تلاوة · ${WARSH_NAME.ar}`, undefined, true)).toBe('');
  });
});

describe('the Warsh count', () => {
  const warsh = (n: number) => surahAyahs(SURAHS_LIST[n - 1], true);

  it('is the one the Warsh mushaf prints, and Hafs keeps its own', () => {
    expect(SURAHS_LIST.reduce((sum, surah) => sum + surahAyahs(surah, true), 0)).toBe(6214);
    expect([1, 2, 67, 78].map(warsh)).toEqual([7, 285, 31, 40]);
    expect(SURAHS_LIST.reduce((sum, surah) => sum + surahAyahs(surah, false), 0)).toBe(6236);
  });

  // Hafs 67:9 is two ayahs in Warsh.
  const translation = 'They will reply, “Yes, a warner did come to us, but we denied and said, ‘Allah has revealed nothing. You are extremely astray.’”';
  const first = ['قالوا', 'بلي', 'قد', 'جاءنا', 'نذير'];
  const rest = ['فكذبنا', 'وقلنا', 'ما', 'نزل', 'الله', 'من', 'شيء', 'ان', 'انتم', 'الا', 'في', 'ضلل', 'كبير'];
  const words = (list: string[]) => list.map(arabic => ({ arabic, translation: '', excluded: false }));
  const nine = { verseKey: '67:9', translation, words: words(first), hafs: { key: '67:9', after: rest } };
  const ten = { verseKey: '67:10', translation, words: words(rest), hafs: { key: '67:9', before: first } };

  it('cuts the translation of a Hafs ayah where Warsh ends one, and numbers both', () => {
    expect(captionText(nine, DEFAULT_TRANSLATION_ID, false, 9).text).toBe('They will reply, “Yes, a warner did come to us, (9)');
    expect(captionText(ten, DEFAULT_TRANSLATION_ID, false, 10).text).toBe('but we denied and said, ‘Allah has revealed nothing. You are extremely astray.’” (10)');
    expect(ayahTranslation(nine) + ' ' + ayahTranslation(ten)).toBe(translation);
  });

  it('finds what is published about an ayah under its Hafs number', () => {
    const eleven = { verseKey: '67:11', hafs: { key: '67:10' } };
    expect(publishedKeys(eleven)).toEqual(['67:10']);
    expect(publishedKeys({ verseKey: '67:8' })).toEqual(['67:8']);
    expect(shownTafsir([eleven], { '67:10': 'ten', '67:11': 'eleven' }, '67:11')).toBe('ten');
  });
});

describe('a Warsh ayah that joins Hafs ones', () => {
  // Warsh 36:1 is Hafs 36:1 and 36:2, and every ayah after it is one number lower.
  const yasin = { verseKey: '36:1', riwayah: 'warsh' as const, hafs: { key: '36:1', also: ['36:2'] } };
  const second = { verseKey: '36:2', riwayah: 'warsh' as const, hafs: { key: '36:3' } };

  it('gives an ayah that joins Hafs ones the whole of what is published on them, in order', () => {
    expect(publishedTranslations(yasin, { '36:1': { '20': 'Ya, Seen.', '85': 'Ya Sin!' }, '36:2': { '20': 'By the wise Quran.' } })).toEqual({ '20': 'Ya, Seen. By the wise Quran.' });
    expect(publishedTranslations(yasin, { '36:1': { '20': 'Ya, Seen.' } })).toBeUndefined();
    expect(publishedOn(yasin, { '36:1': 'one', '36:2': 'two', '36:3': 'three' })).toBe('one two');
    expect(publishedOn(yasin, { '36:1': 'both', '36:2': 'both' })).toBe('both');
  });

  it('cuts the translation of a joined ayah read in two breaths', () => {
    const shown = (from: number, to: number) => ({
      ...yasin, translation: 'Yâ-Sĩn. By the Quran, rich in wisdom!',
      words: ['يسٓ', 'والقرآن', 'الحكيم'].map((arabic, i) => ({ arabic, translation: '', excluded: i < from || i > to })),
    });
    expect(captionText(shown(0, 2), DEFAULT_TRANSLATION_ID, false, 1).text).toBe('Yâ-Sĩn. By the Quran, rich in wisdom! (1)');
    expect(captionText(shown(0, 0), DEFAULT_TRANSLATION_ID).text).toBe('Yâ-Sĩn.');
    expect(captionText(shown(1, 2), DEFAULT_TRANSLATION_ID, false, 1).text).toBe('By the Quran, rich in wisdom! (1)');
  });

  it('offers the tafsir of the ayah to edit, not of the Hafs ayah with its number', () => {
    const texts = { '36:1': 'both', '36:2': 'both', '36:3': 'three' };
    expect(fetchedTafsir([yasin, second], texts, second)).toEqual({ fetched: 'three', keys: ['36:2'] });
    expect(fetchedTafsir([yasin, second], texts, yasin)).toEqual({ fetched: 'both', keys: ['36:1'] });
    const halves = [{ verseKey: '67:9', riwayah: 'warsh', hafs: { key: '67:9' } }, { verseKey: '67:10', riwayah: 'warsh', hafs: { key: '67:9' } }];
    expect(fetchedTafsir(halves, { '67:9': 'nine' }, halves[1]).keys).toEqual(['67:10', '67:9']);
  });
});

describe("the Complex's Warsh text, which has signs of its own", () => {
  const stop = 'قَدِيرٌ\u08CC'; // the end of 67:1, with the one stop sign Warsh prints
  const joined = '\u0874\u06EClْمُلْكُ'.replace('l', 'ل'); // from 67:1, its alef one character with its sign

  it('reads its stop sign as a place to stop', () => {
    expect(stopAllowedAfter(stop)).toBe(true);
    expect(stopAllowedAfter('قَدِيرٌ')).toBe(false);
    const caption = { verseKey: '67:3', startTime: 0, endTime: 9, words: [{ arabic: stop, timestamp: 1 }, { arabic: 'x', timestamp: 5 }] };
    expect(pauseKind({ start: 2, end: 4 }, [caption])).toBe('stop');
  });

  it('keeps a word whole, and the same as its plain spelling', () => {
    expect(normalizeArabic(joined)).toBe('الملك');
    expect(normalizeArabic(stop)).toBe('قدير');
  });

  it('knows an opening that carries on', () => {
    expect(carriesOn('ثُمَّ\u08CC')).toBe(true);
  });
});
