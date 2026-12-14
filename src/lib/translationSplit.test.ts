import { describe, it, expect } from 'vitest';
import {
  autoSpan, clampSpan, piecesOf, sliceText, spanEndsText, spanOfLine, splitsTranslation, SPLIT_TRANSLATION_IDS
} from './translationSplit';

// Al-Baqarah 2:35, Saheeh International, and its Arabic words.
const TEXT =
  'And We said, "O Adam, dwell, you and your wife, in Paradise and eat therefrom in [ease and] abundance ' +
  'from wherever you will. But do not approach this tree, lest you be among the wrongdoers."';
const ARABIC = [
  'وَقُلْنَا', 'يَـٰٓـَٔادَمُ', 'ٱسْكُنْ', 'أَنتَ', 'وَزَوْجُكَ', 'ٱلْجَنَّةَ', 'وَكُلَا', 'مِنْهَا', 'رَغَدًا',
  'حَيْثُ', 'شِئْتُمَا', 'وَلَا', 'تَقْرَبَا', 'هَـٰذِهِ', 'ٱلشَّجَرَةَ', 'فَتَكُونَا', 'مِنَ', 'ٱلظَّـٰلِمِينَ'
];
/** The ayah's words with only `from`..`to` (inclusive) on screen. */
const showing = (from: number, to: number) =>
  ARABIC.map((arabic, index) => ({ arabic, excluded: index < from || index > to }));

describe('which translations are split', () => {
  it('is the English prose editions, the Clear Quran among them', () => {
    expect(splitsTranslation('20')).toBe(true);
    expect(splitsTranslation('131')).toBe(true);
    expect(splitsTranslation('85')).toBe(true);
  });

  it('leaves the transliteration and other languages whole', () => {
    // quran.com lists the transliteration as English; it is not a translation.
    expect(splitsTranslation('57')).toBe(false);
    expect(splitsTranslation('158')).toBe(false);
    expect(splitsTranslation('97')).toBe(false);
    expect(SPLIT_TRANSLATION_IDS.has('57')).toBe(false);
  });
});

describe('splitting an ayah between its captions', () => {
  const first = autoSpan(TEXT, showing(0, 10))!;
  const second = autoSpan(TEXT, showing(11, 17))!;

  it('cuts where the sentence breaks, near where the Arabic is cut', () => {
    expect(sliceText(TEXT, first)).toBe(
      'And We said, "O Adam, dwell, you and your wife, in Paradise and eat therefrom in [ease and] abundance from wherever you will.'
    );
    expect(sliceText(TEXT, second)).toBe('But do not approach this tree, lest you be among the wrongdoers."');
  });

  it('meets exactly, so the parts are the published text and nothing else', () => {
    expect(first[1]).toBe(second[0]);
    expect(`${sliceText(TEXT, first)} ${sliceText(TEXT, second)}`).toBe(TEXT);
  });

  it('cuts a repeated phrase the same way each time it is heard', () => {
    // The reciter going back over words 6-10 after reading on.
    const again = autoSpan(TEXT, showing(6, 17))!;
    const once = autoSpan(TEXT, showing(0, 5))!;
    expect(again[0]).toBe(once[1]);
  });

  it('leaves a caption showing the whole ayah, or no words to go by, whole', () => {
    expect(autoSpan(TEXT, showing(0, 17))).toBeNull();
    expect(autoSpan(TEXT, [])).toBeNull();
    expect(autoSpan(TEXT, undefined)).toBeNull();
  });

  it('never leaves a caption with nothing', () => {
    // One word of eighteen: the nearest break may be the next caption's too.
    const span = autoSpan(TEXT, showing(5, 5))!;
    expect(span[1]).toBeGreaterThan(span[0]);
    expect(sliceText(TEXT, span)).not.toBe('');
  });

  it('knows which part reaches the end of the ayah, where its number goes', () => {
    expect(spanEndsText(TEXT, first)).toBe(false);
    expect(spanEndsText(TEXT, second)).toBe(true);
  });

  it('can cut after a dash joining two words', () => {
    const text = 'Fight in the cause of Allah—and know that Allah is Hearing and Knowing.';
    const line = spanOfLine(text, 'and know that Allah is Hearing and Knowing.');
    expect(line).not.toBeNull();
    expect(sliceText(text, [0, line![0]])).toBe('Fight in the cause of Allah—');
  });
});

describe('a line made by hand before the cuts', () => {
  it('is kept when it is a run of the published text', () => {
    const span = spanOfLine(TEXT, 'But do not approach this tree,');
    expect(span).not.toBeNull();
    expect(sliceText(TEXT, span!)).toBe('But do not approach this tree,');
  });

  it('is kept with the ayah number it closed on', () => {
    const span = spanOfLine(TEXT, 'lest you be among the wrongdoers." (35)');
    expect(span && spanEndsText(TEXT, span)).toBe(true);
  });

  it('is not the translator’s text when it was reworded, and is refused', () => {
    expect(spanOfLine(TEXT, 'But do not go near this tree,')).toBeNull();
    // Nor when it stops part way through a word.
    expect(spanOfLine(TEXT, 'But do not appro')).toBeNull();
    expect(spanOfLine(TEXT, '')).toBeNull();
  });
});

describe('a stored cut', () => {
  it('is kept inside the text and never empty', () => {
    const count = piecesOf(TEXT);
    expect(clampSpan(TEXT, [-3, count + 5])).toEqual([0, count]);
    expect(clampSpan(TEXT, [4, 4])).toEqual([4, 5]);
    expect(clampSpan('', [0, 1])).toBeNull();
  });
});

describe('Tafsir al-Muyassar, served as a translation', () => {
  // Al-Furqan 25:67, as the Quran Foundation serves it, and its Arabic words.
  const MUYASSAR = 'والذين إذا أنفقوا من أموالهم لم يتجاوزوا الحد في العطاء، ولم يضيِّقوا في النفقة، وكان إنفاقهم وسطًا بين التبذير والتضييق.';
  const WORDS = ['وَٱلَّذِينَ', 'إِذَآ', 'أَنفَقُوا۟', 'لَمْ', 'يُسْرِفُوا۟', 'وَلَمْ', 'يَقْتُرُوا۟', 'وَكَانَ', 'بَيْنَ', 'ذَٰلِكَ', 'قَوَامًا'];
  const part = (from: number, to: number) => WORDS.map((arabic, index) => ({ arabic, excluded: index < from || index > to }));

  it('is split as the English editions are', () => {
    expect(splitsTranslation('1014')).toBe(true);
  });

  it('cuts at its own Arabic commas', () => {
    const first = autoSpan(MUYASSAR, part(0, 6))!;
    const second = autoSpan(MUYASSAR, part(7, 10))!;
    expect(sliceText(MUYASSAR, first)).toBe('والذين إذا أنفقوا من أموالهم لم يتجاوزوا الحد في العطاء، ولم يضيِّقوا في النفقة،');
    expect(sliceText(MUYASSAR, second)).toBe('وكان إنفاقهم وسطًا بين التبذير والتضييق.');
    expect(first[1]).toBe(second[0]);
  });
});
