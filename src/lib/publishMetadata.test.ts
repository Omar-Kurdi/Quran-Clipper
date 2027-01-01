import { describe, it, expect } from 'vitest';
import {
  buildPublishMetadata, ayahReference, hashtagFor,
  TITLE_MAX, DESCRIPTION_MAX, TAGS_MAX, TITLE_HASHTAGS, TITLE_HASHTAG_MAX, captionFileText
} from './publishMetadata';
import { VerseData } from './quranData';

const verse = (key: string, arabic: string, translation: string): VerseData => ({
  verseNumber: Number(key.split(':')[1]),
  verseKey: key,
  textUthmani: arabic,
  translation,
  startTime: 0,
  endTime: 1
});

const base = {
  surahNumber: 1,
  surahNameArabic: 'الفاتحة',
  surahNameEnglish: 'Al-Fatihah',
  ayahStart: 1,
  ayahEnd: 7,
  reciterName: 'Abdul Rahman Al-Sudais'
};

describe('publish metadata', () => {
  it('references a range and a single ayah differently', () => {
    expect(ayahReference(1, 1, 7)).toBe('1:1-7');
    expect(ayahReference(1, 5, 5)).toBe('1:5');
  });

  it('makes a hashtag that does not break on the surah name punctuation', () => {
    expect(hashtagFor('Al-Fatihah')).toBe('#AlFatihah');
    expect(hashtagFor("Al-An'am")).toBe('#AlAnam');
    expect(hashtagFor('')).toBe('');
  });

  it('titles the clip by what it is, and marks it as a Short', () => {
    const meta = buildPublishMetadata(base);
    expect(meta.title).toBe(
      'Surah Al-Fatihah 1:1-7 | Abdul Rahman Al-Sudais #Shorts #BeautifulRecitation #Quran'
    );
    expect(meta.title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(meta.truncated).toBe(false);
  });

  it('carries at most TITLE_HASHTAG_MAX of the pool, all of them from it', () => {
    const extras = buildPublishMetadata(base).title.match(/#\w+/g)!.filter(tag => tag !== '#Shorts');
    expect(extras.length).toBeLessThanOrEqual(TITLE_HASHTAG_MAX);
    expect(extras.every(tag => TITLE_HASHTAGS.includes(tag))).toBe(true);
    // No tag twice, whatever the shuffle does.
    expect(new Set(extras).size).toBe(extras.length);
  });

  it('names Warsh in the description and its hashtags, and says nothing for Hafs', () => {
    const meta = buildPublishMetadata({ ...base, riwayah: 'warsh' });
    expect(meta.description).toContain('Riwayah: Warsh ʿan Nāfiʿ (رواية ورش عن نافع)');
    expect(meta.hashtags).toContain('#Warsh');
    expect(buildPublishMetadata(base).description).not.toContain('Riwayah');
  });

  it('names who published the recordings beside the reciter, where that is asked for', () => {
    const meta = buildPublishMetadata({ ...base, reciterName: 'Alaa Aqel', reciterCredit: 'Rawafed Media' });
    expect(meta.description).toContain('Reciter: Alaa Aqel, Rawafed Media\n');
    expect(meta.title).not.toContain('Rawafed');
    expect(buildPublishMetadata(base).description).toContain('Reciter: Abdul Rahman Al-Sudais\n');
  });

  it('gives one clip the same title every time it is asked', () => {
    // The panel re-renders and the copy button reads it again; a title that
    // reshuffled between the two would put something on the clipboard that
    // nobody had read.
    expect(buildPublishMetadata(base).title).toBe(buildPublishMetadata(base).title);
  });

  it('orders the pool differently for different clips', () => {
    // The point of shuffling at all: consecutive uploads should not all carry
    // the same tag in the same place. Two clips whose seeds differ is enough
    // to show the order is not fixed.
    const first = buildPublishMetadata(base).title;
    const second = buildPublishMetadata({
      ...base, surahNumber: 74, surahNameEnglish: 'Al-Muddaththir', ayahStart: 11, ayahEnd: 30
    }).title;
    const tagsOf = (title: string) => title.match(/#\w+/g)!.filter(tag => tag !== '#Shorts').join(' ');
    expect(tagsOf(first)).not.toBe(tagsOf(second));
  });

  it('drops the pool hashtags before the reciter when the title will not fit', () => {
    // Cut from the decorative end first: the hashtags are decoration, the
    // reciter is a credit, and the passage is what the clip is.
    const meta = buildPublishMetadata({
      ...base,
      reciterName: 'A Reciter With A Really Quite Long Name Indeed Yes'
    });
    expect(meta.title).toContain('A Reciter With A Really Quite Long Name Indeed Yes');
    expect(meta.title).toContain('#Shorts');
    expect(TITLE_HASHTAGS.some(tag => meta.title.includes(tag))).toBe(false);
    expect(meta.title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(meta.truncated).toBe(true);
  });

  it('drops the reciter rather than the passage when the title will not fit', () => {
    const meta = buildPublishMetadata({
      ...base,
      surahNameEnglish: 'Al-Fatihah',
      reciterName: 'A Reciter With An Extremely Long Name '.repeat(3)
    });
    expect(meta.title).toContain('Al-Fatihah 1:1-7');
    expect(meta.title).toContain('#Shorts');
    expect(meta.title.length).toBeLessThanOrEqual(TITLE_MAX);
    expect(meta.truncated).toBe(true);
  });

  it('tags the surah both as a name and as a title', () => {
    const meta = buildPublishMetadata({ ...base, surahNameEnglish: "Al-'Ankabut" });
    expect(meta.hashtags).toContain('#AlAnkabut');
    expect(meta.hashtags).toContain('#SurahAlAnkabut');
    expect(meta.hashtags[meta.hashtags.length - 1]).toBe('#SurahAlAnkabut');
    expect(meta.description).toContain('#SurahAlAnkabut');
  });

  it('does not repeat a tag when the two forms collide', () => {
    // "Surah Sad" and "Sad" differ, but a name that already begins with the
    // word would not -- guard the general case rather than the example.
    const meta = buildPublishMetadata({ ...base, surahNameEnglish: 'Surah' });
    expect(meta.hashtags.filter(tag => tag === '#Surah')).toHaveLength(1);
  });

  it('credits the source even when no translation is named', () => {
    const meta = buildPublishMetadata(base);
    expect(meta.description).toContain('quran.com');
    expect(meta.description).not.toContain('Translation:');
  });

  it('names the reciter in the description, and leaves the line out when none is known', () => {
    expect(buildPublishMetadata({ ...base, reciterName: 'عبيدة موفق' }).description).toContain('Reciter: عبيدة موفق');
    expect(buildPublishMetadata({ ...base, reciterName: '' }).description).not.toContain('Reciter:');
  });

  it('names the Quran Foundation in the description, the credit its terms ask of a video', () => {
    expect(buildPublishMetadata(base).description).toContain('Quran Foundation');
  });

  it('says where it was made, in every description', () => {
    expect(buildPublishMetadata(base).description).toContain('Created with Quran-Clipper: https://quran.furqanlabs.com');
  });

  it('names the translations that are on screen', () => {
    const meta = buildPublishMetadata({ ...base, translationNames: ['Saheeh International'] });
    expect(meta.description).toContain('Translation: Saheeh International');
    expect(meta.description).not.toContain('Tafsir:');
    expect(buildPublishMetadata({ ...base, tafsirName: 'Al-Tafsir al-Muyassar (King Fahd Complex)' }).description)
      .toContain('Tafsir: Al-Tafsir al-Muyassar (King Fahd Complex)');
  });

  it('leaves the ayah text out unless it is asked for', () => {
    const verses = [verse('1:1', 'بِسْمِ ٱللَّهِ', 'In the name of Allah')];
    expect(buildPublishMetadata({ ...base, verses }).description).not.toContain('In the name of Allah');
    const withText = buildPublishMetadata({ ...base, verses, includeVerseText: true });
    expect(withText.description).toContain('بِسْمِ ٱللَّهِ');
    expect(withText.description).toContain('In the name of Allah');
  });

  it('prints a repeated ayah once', () => {
    // Two captions of the same ayah is how a repeated phrase is stored.
    const verses = [
      verse('1:5', 'إِيَّاكَ نَعْبُدُ', 'It is You we worship'),
      verse('1:5', 'إِيَّاكَ نَعْبُدُ', 'It is You we worship')
    ];
    const meta = buildPublishMetadata({ ...base, verses, includeVerseText: true });
    expect(meta.description.split('It is You we worship').length - 1).toBe(1);
  });

  it('keeps the credits and hashtags when a passage is too long to fit', () => {
    const verses = Array.from({ length: 400 }, (_, i) =>
      verse(`2:${i + 1}`, 'ا'.repeat(60), 'x'.repeat(60))
    );
    const meta = buildPublishMetadata({
      ...base,
      surahNumber: 2,
      surahNameEnglish: 'Al-Baqarah',
      ayahEnd: 400,
      translationNames: ['Saheeh International'],
      verses,
      includeVerseText: true
    });
    expect(meta.description.length).toBeLessThanOrEqual(DESCRIPTION_MAX);
    expect(meta.description).toContain('Translation: Saheeh International');
    expect(meta.description).toContain('#Shorts');
    expect(meta.description).toContain('https://quran.furqanlabs.com');
    expect(meta.truncated).toBe(true);
  });

  it('keeps every keyword whole and inside the tag budget', () => {
    const meta = buildPublishMetadata(base);
    expect(meta.tags.join(', ').length).toBeLessThanOrEqual(TAGS_MAX);
    expect(meta.tags).toContain('quran recitation');
    expect(meta.tags).toContain('1:1-7');
  });

  it('follows the timeline range rather than what was loaded', () => {
    // A trim narrows the clip; the caption has to say what the video contains.
    const meta = buildPublishMetadata({ ...base, ayahStart: 3, ayahEnd: 7 });
    expect(meta.title).toContain('1:3-7');
    expect(meta.description).toContain('Ayah 3-7');
  });

  it('credits the gloss source when the card shows word-by-word', () => {
    // Those glosses are quran.com's own word-by-word English -- a separate work
    // from every translation in the picker -- so the dataset is what gets named.
    // `translationNames` holds what is *drawn*, and with the mask on the glosses
    // have replaced it, so the caller hands over nothing to credit.
    const meta = buildPublishMetadata({ ...base, translationNames: [], wordByWord: true });
    expect(meta.description).toContain('Word-by-word glosses (quran.com)');
    expect(meta.description).not.toContain('Saheeh International');
  });

  it('credits a translator whose own words are still on the card beside them', () => {
    // A hand-corrected slot survives the collapse: it is that edition's text,
    // and it is on screen.
    const meta = buildPublishMetadata({
      ...base,
      translationNames: ['Saheeh International'],
      wordByWord: true
    });
    expect(meta.description).toContain('Word-by-word glosses (quran.com)');
    expect(meta.description).toContain('Saheeh International');
  });
  it('writes the caption file as title, description and tags, ruled apart', () => {
    const meta = buildPublishMetadata(base);
    const text = captionFileText(meta);
    const [title, , description, , tags] = text.split('\n\n---\n\n').flatMap(part => [part, null]);
    expect(title).toBe(meta.title);
    expect(description).toBe(meta.description);
    expect(tags).toBe(`TAGS\n${meta.tags.join(', ')}`);
  });

  it('keeps the caption file readable when the description runs to many lines', () => {
    // The rule is what stops a title being read as the description's first
    // line, which is the whole reason the file is not just three fields glued.
    const text = captionFileText(buildPublishMetadata({
      ...base,
      includeVerseText: true,
      verses: [verse('1:1', 'بِسْمِ ٱللَّهِ', 'In the Name of Allah')]
    }));
    expect(text.split('\n\n---\n\n')).toHaveLength(3);
    expect(text.startsWith(buildPublishMetadata(base).title)).toBe(true);
  });

});
