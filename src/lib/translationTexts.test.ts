import { describe, expect, it } from 'vitest';
import { passageShares, textsFromResponse, type ApiVerse } from './translationTexts';

const verse = (number: number, texts: Record<number, string>): ApiVerse => ({
  verse_key: `25:${number}`,
  verse_number: number,
  translations: Object.entries(texts).map(([id, text]) => ({ resource_id: Number(id), text })),
});

// As the Quran Foundation serves Al-Furqan 65-72: Al-Muyassar (1014) explains
// 65-66 and 68-71 together, its text under 65, 68 and 69 and none under the rest.
const furqan: ApiVerse[] = [
  verse(65, { 1014: 'group 65-66', 131: 'clear 65' }),
  verse(66, { 131: 'clear 66' }),
  verse(67, { 1014: 'own 67', 131: 'clear 67' }),
  verse(68, { 1014: 'group 68-71', 131: 'clear 68' }),
  verse(69, { 1014: 'group 68-71', 131: 'clear 69' }),
  verse(70, { 131: 'clear 70' }),
  verse(71, {}),
  verse(72, { 1014: 'own 72' }),
];

describe('textsFromResponse', () => {
  it('gives every ayah of a group Al-Muyassar explains together its text', () => {
    const texts = textsFromResponse(furqan, 61, 72, ['131', '1014']);
    expect(texts['25:66']['1014']).toBe('group 65-66');
    expect(texts['25:70']['1014']).toBe('group 68-71');
    expect(texts['25:71']['1014']).toBe('group 68-71');
    expect(texts['25:72']['1014']).toBe('own 72');
  });

  it('reaches the ayahs of a group begun before the range', () => {
    const texts = textsFromResponse(furqan, 70, 71, ['1014']);
    expect(Object.keys(texts)).toEqual(['25:70', '25:71']);
    expect(texts['25:70']['1014']).toBe('group 68-71');
    expect(texts['25:71']['1014']).toBe('group 68-71');
  });

  it('leaves an ordinary translation missing an ayah missing', () => {
    const texts = textsFromResponse(furqan, 61, 72, ['131', '1014']);
    expect(texts['25:71']['131']).toBeUndefined();
    expect(texts['25:72']['131']).toBeUndefined();
  });
});

describe('a passage shared out among its ayahs', () => {
  const PASSAGE = 'والذين لا يدعون مع الله إلهًا آخر ولا يقتلون النفس. يضاعف له العذاب يوم القيامة. لكن من تاب وآمن بدّل الله سيئاتهم حسنات.';
  const ARABIC = ['وَٱلَّذِينَ لَا يَدْعُونَ مَعَ ٱللَّهِ إِلَـٰهًا ءَاخَرَ وَلَا يَقْتُلُونَ', 'يُضَـٰعَفْ لَهُ ٱلْعَذَابُ', 'إِلَّا مَن تَابَ وَءَامَنَ فَأُو۟لَـٰٓئِكَ يُبَدِّلُ'];

  it('gives each ayah the sentences nearest its share of the Arabic', () => {
    expect(passageShares(PASSAGE, ARABIC)).toEqual([
      'والذين لا يدعون مع الله إلهًا آخر ولا يقتلون النفس.',
      'يضاعف له العذاب يوم القيامة.',
      'لكن من تاب وآمن بدّل الله سيئاتهم حسنات.',
    ]);
  });

  it('keeps the whole text where there is no Arabic to go by', () => {
    expect(passageShares(PASSAGE, ['a', ''])).toEqual([PASSAGE, PASSAGE]);
  });

  it('shares out the passage the upstream gives under some of its ayahs only', () => {
    const list: ApiVerse[] = ARABIC.map((arabic, index) => ({
      ...verse(68 + index, index < 2 ? { 1014: PASSAGE } : {}),
      text_uthmani: arabic,
    }));
    const texts = textsFromResponse(list, 70, 70, ['1014']);
    expect(texts).toEqual({ '25:70': { 1014: 'لكن من تاب وآمن بدّل الله سيئاتهم حسنات.' } });
  });
});
