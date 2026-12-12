import { describe, it, expect } from 'vitest';
import {
  captionText, DEFAULT_TRANSLATION_ID, MAX_TRANSLATIONS, TranslationOption,
  toggleTranslation, groupByLanguage, searchTranslations, selectedOptions,
  captionTranslations, drawnTranslationIds, missingTranslationIds, isRtlText, isRtlLanguage,
  wordByWordTranslation
} from './translations';

const option = (id: string, name: string, language: string, rtl = false): TranslationOption =>
  ({ id, name, language, rtl });

const catalogue: TranslationOption[] = [
  option('20', 'Saheeh International', 'English'),
  option('85', 'M.A.S. Abdel Haleem', 'English'),
  option('158', 'Fateh Muhammad Jalandhry', 'Urdu', true),
  option('97', 'Muhammad Hamidullah', 'French')
];

describe('choosing translations', () => {
  it('adds one that was not selected', () => {
    expect(toggleTranslation(['20'], '158')).toEqual(['20', '158']);
  });

  it('removes one that was', () => {
    expect(toggleTranslation(['20', '158'], '20')).toEqual(['158']);
  });

  it('refuses to leave a caption with no translation at all', () => {
    // Turning translations off is a different control, and it says so.
    expect(toggleTranslation(['20'], '20')).toEqual(['20']);
  });

  it('stops at the limit rather than shrinking the type until nothing reads', () => {
    const full = ['20', '85', '158'];
    expect(full).toHaveLength(MAX_TRANSLATIONS);
    expect(toggleTranslation(full, '97')).toEqual(full);
  });

  it('keeps an id it does not recognise rather than dropping the selection', () => {
    expect(selectedOptions(['20', '999'], catalogue).map(o => o.id)).toEqual(['20', '999']);
  });
});

describe('the catalogue', () => {
  it('groups by language with English first', () => {
    const groups = groupByLanguage(catalogue);
    expect(groups.map(g => g.language)).toEqual(['English', 'French', 'Urdu']);
    expect(groups[0].options.map(o => o.name)).toEqual(['M.A.S. Abdel Haleem', 'Saheeh International']);
  });

  it('searches by translator and by language', () => {
    expect(searchTranslations(catalogue, 'haleem').map(o => o.id)).toEqual(['85']);
    expect(searchTranslations(catalogue, 'urdu').map(o => o.id)).toEqual(['158']);
    expect(searchTranslations(catalogue, '')).toHaveLength(4);
  });

  it('knows which languages read right to left', () => {
    expect(isRtlLanguage('urdu')).toBe(true);
    expect(isRtlLanguage('English')).toBe(false);
  });
});

describe('what a caption shows', () => {
  const verse = {
    translation: 'In the name of Allah',
    translations: { '158': 'اللہ کے نام سے', '97': 'Au nom d’Allah' }
  };

  it('defaults to the translation the caption already carried', () => {
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID])).toEqual([
      { id: '20', text: 'In the name of Allah', rtl: false, source: 'fetched' }
    ]);
  });

  it('prefers the caption’s own words for the default translation', () => {
    // A split or hand-edited caption covers part of the ayah, and that part is
    // what `displayTranslation` holds.
    const split = { ...verse, displayTranslation: 'In the name of' };
    expect(captionTranslations(split, ['20'])[0].text).toBe('In the name of');
  });

  it('shows several, in the order they were chosen', () => {
    expect(captionTranslations(verse, ['158', '20']).map(t => t.id)).toEqual(['158', '20']);
  });

  it('marks a right-to-left translation by its script, not by a catalogue', () => {
    const [urdu] = captionTranslations(verse, ['158']);
    expect(urdu.rtl).toBe(true);
    expect(isRtlText('Au nom d’Allah')).toBe(false);
  });

  it('keeps an English translation left to right when it carries ﷺ or a word of Arabic', () => {
    // Saheeh International, 39:36: drawn right to left for the one sign.
    expect(isRtlText('Is not Allāh sufficient for His Servant [i.e., Prophet Muḥammad (ﷺ)]?')).toBe(false);
    expect(isRtlText('He said, "بسم الله", and went on.')).toBe(false);
    expect(isRtlText('کیا اللہ اپنے بندے (محمد ﷺ) کو کافی نہیں؟ (Quran 39:36)')).toBe(true);
  });

  it('skips a translation that has not arrived yet rather than drawing a gap', () => {
    expect(captionTranslations(verse, ['20', '85'])).toHaveLength(1);
  });

  it('falls back to the default when nothing is selected', () => {
    expect(captionTranslations(verse, [])).toHaveLength(1);
  });
});

describe('splitting the published text', () => {
  const translation = 'Say, "He is Allah, the One."';
  const words = [
    { arabic: 'قُلْ', translation: 'Say' },
    { arabic: 'هُوَ', translation: 'He' },
    { arabic: 'ٱللَّهُ', translation: '(is) Allah' },
    { arabic: 'أَحَدٌ', translation: 'the One' }
  ];
  const part = (excluded: number[]) => ({ translation, words: words.map((w, i) => ({ ...w, excluded: excluded.includes(i) })) });

  it('gives a caption showing part of the ayah the part of an English translation that goes with it', () => {
    expect(captionText(part([1, 2, 3]), '20').text).toBe('Say,');
    expect(captionText(part([0]), '20').text).toBe('"He is Allah, the One."');
  });

  it('draws the whole text on a caption showing the whole ayah', () => {
    expect(captionText(part([]), '20').text).toBe(translation);
  });

  it('leaves a translation in another language whole', () => {
    const verse = { ...part([1, 2, 3]), translations: { '158': 'کہو وہ اللہ ایک ہے' } };
    expect(captionText(verse, '158').text).toBe('کہو وہ اللہ ایک ہے');
  });

  it('draws a cut chosen in the studio over its own split', () => {
    const verse = { ...part([1, 2, 3]), translationCuts: { '20': [0, 3] as [number, number] } };
    expect(captionText(verse, '20').text).toBe('Say, "He is');
  });

  it('cuts the published text, not a hand-edited copy of it', () => {
    // A caption hand-edited before the text box went had its `translation`
    // overwritten with the edited line; once the published text is fetched
    // again it is the one cut.
    const verse = { translation: 'Say,', displayTranslation: 'Say,', translations: { '20': translation }, words };
    expect(captionText(verse, '20').text).toBe('Say,');
    expect(captionText({ ...verse, translationCuts: { '20': [0, 2] as [number, number] } }, '20').text).toBe('Say, "He');
  });
});

describe('fetching what is missing', () => {
  const verses: { verseKey: string; translations?: Record<string, string> }[] = [
    { verseKey: '1:1', translations: { '158': 'اللہ' } },
    { verseKey: '1:2', translations: {} }
  ];

  it('never asks for the default, which every caption already has', () => {
    expect(missingTranslationIds(verses, ['20'])).toEqual([]);
  });

  it('asks for one that any caption is missing', () => {
    expect(missingTranslationIds(verses, ['20', '158'])).toEqual(['158']);
  });

  it('asks for the default again where a hand edit overwrote it', () => {
    const edited = [{ verseKey: '1:1', displayTranslation: 'In the name' }];
    expect(missingTranslationIds(edited, ['20'])).toEqual(['20']);
  });

  it('asks for nothing when every caption has every translation', () => {
    const complete = [{ verseKey: '1:1', translations: { '158': 'x' } }];
    expect(missingTranslationIds(complete, ['20', '158'])).toEqual([]);
  });
});

describe('translating only the words on screen', () => {
  const words = [
    { translation: 'Say', excluded: false },
    { translation: 'He', excluded: false },
    { translation: '(is) Allah', excluded: false },
    { translation: 'the One', excluded: false }
  ];

  it('joins the glosses of the visible words', () => {
    expect(wordByWordTranslation(words)).toBe('Say He (is) Allah the One');
  });

  it('leaves out the words the caption is hiding', () => {
    // This is the case it exists for: a caption over half an ayah used to
    // carry the whole ayah's translation, including the half never recited.
    const half = words.map((w, i) => (i > 1 ? { ...w, excluded: true } : w));
    expect(wordByWordTranslation(half)).toBe('Say He');
  });

  it('is empty when the words carry no glosses, so the caller can fall back', () => {
    expect(wordByWordTranslation([{ translation: '' }, { translation: '  ' }])).toBe('');
    expect(wordByWordTranslation(undefined)).toBe('');
  });

  it('replaces the ayah translation only when asked', () => {
    const verse = { translation: 'the whole ayah', words };
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID])[0].text).toBe('the whole ayah');
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID], true)[0].text)
      .toBe('Say He (is) Allah the One');
  });

  it('falls back to the ayah when the words have nothing to say', () => {
    const verse = { translation: 'the whole ayah', words: [{ translation: '' }] };
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID], true)[0].text).toBe('the whole ayah');
  });

  it('lets a part of the published text chosen by hand outrank the generated line', () => {
    const verse = { translation: 'the whole ayah', displayTranslation: 'the whole', words };
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID], true)[0].text).toBe('the whole');
  });

  it('never draws a hand-typed line that is not the published text', () => {
    // The translation cannot be changed, only where it is cut: a line typed
    // before the text box went, in other words than the translator's, is not
    // shown.
    const verse = { translation: 'the whole ayah', displayTranslation: 'mine', words };
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID], true)[0].text).toBe('Say He (is) Allah the One');
    expect(captionTranslations(verse, [DEFAULT_TRANSLATION_ID])[0].text).toBe('the whole ayah');
  });

  it('masks every translation, not only the first', () => {
    // The bug this replaces: the mask reached the caption's own translation and
    // stopped, so a second language went on drawing the whole ayah's sentence
    // underneath two Arabic words -- the exact thing the mask exists to stop.
    const verse = { translation: 'en', words, translations: { '158': 'اردو' } };
    const masked = captionTranslations(verse, [DEFAULT_TRANSLATION_ID, '158'], true);
    expect(masked.map(block => block.text)).toEqual(['Say He (is) Allah the One']);
  });

  it('draws the gloss line once, however many translations are chosen', () => {
    // quran.com publishes one word-by-word English, not one per edition, so
    // every slot resolves to the same line. Stacked, that is the card saying
    // the same thing three times in a smaller font.
    const verse = { translation: 'en', words, translations: { '158': 'اردو', '85': 'français' } };
    const masked = captionTranslations(verse, [DEFAULT_TRANSLATION_ID, '158', '85'], true);
    expect(masked).toHaveLength(1);
  });

  it('keeps a chosen part of a second translation visible beside the glosses', () => {
    // A part chosen by hand is that edition's own words; it is not a repeat of
    // the gloss line and must survive the collapse.
    const verse = {
      translation: 'en',
      words,
      translations: { '158': 'اردو متن' },
      displayTranslations: { '158': 'متن' }
    };
    const masked = captionTranslations(verse, [DEFAULT_TRANSLATION_ID, '158'], true);
    expect(masked.map(block => block.text)).toEqual(['Say He (is) Allah the One', 'متن']);
  });

  it('leaves every translation alone when the mask is off', () => {
    const verse = { translation: 'en', words, translations: { '158': 'اردو' } };
    const plain = captionTranslations(verse, [DEFAULT_TRANSLATION_ID, '158']);
    expect(plain.map(block => block.text)).toEqual(['en', 'اردو']);
  });
});

describe('which translations a clip actually draws', () => {
  const words = [
    { arabic: 'قُلْ', translation: 'Say' },
    { arabic: 'هُوَ', translation: 'He' }
  ];

  it('is the chosen ones, when the mask is off', () => {
    const verse = { translation: 'en', words, translations: { '158': 'اردو' } };
    expect(drawnTranslationIds([verse], [DEFAULT_TRANSLATION_ID, '158'])).toEqual(['20', '158']);
  });

  it('is none of them, when the glosses have replaced every one', () => {
    // The credit this exists for: naming a translator over a clip that does not
    // contain a syllable of their work is the same false attribution as naming
    // them over the glosses, pointing the other way.
    const verse = { translation: 'en', words, translations: { '158': 'اردو' } };
    expect(drawnTranslationIds([verse], [DEFAULT_TRANSLATION_ID, '158'], true)).toEqual([]);
  });

  it('keeps a slot cut by hand, which is on screen and is that edition', () => {
    const verse = {
      translation: 'en',
      words,
      translations: { '158': 'اردو متن' },
      displayTranslations: { '158': 'متن' }
    };
    expect(drawnTranslationIds([verse], [DEFAULT_TRANSLATION_ID, '158'], true)).toEqual(['158']);
  });

  it('counts a translation drawn on any caption, not only the first', () => {
    const glossed = { translation: 'en', words };
    const plain = { translation: 'en', words: [{ arabic: 'قُلْ', translation: '' }] };
    // The second caption has no glosses to fall back on, so it draws the ayah.
    expect(drawnTranslationIds([glossed, plain], [DEFAULT_TRANSLATION_ID], true)).toEqual(['20']);
  });
});

describe("the ayah's number closing a translation", () => {
  const verse = { translation: 'Allah - there is no deity except Him.', words: [] };

  it('closes the text as fetched, on the caption that closes the ayah', () => {
    expect(captionText(verse, DEFAULT_TRANSLATION_ID, false, 255).text).toBe('Allah - there is no deity except Him. (255)');
    expect(captionText(verse, DEFAULT_TRANSLATION_ID, false, 0).text).toBe('Allah - there is no deity except Him.');
  });

  it('closes only the part that reaches the end of the ayah', () => {
    const end = { ...verse, displayTranslation: 'there is no deity except Him.' };
    expect(captionText(end, DEFAULT_TRANSLATION_ID, false, 255).text).toBe('there is no deity except Him. (255)');
    const start = { ...verse, displayTranslation: 'Allah -' };
    expect(captionText(start, DEFAULT_TRANSLATION_ID, false, 255).text).toBe('Allah -');
  });
});
