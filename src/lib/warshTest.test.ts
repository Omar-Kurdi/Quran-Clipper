import { describe, expect, it } from 'vitest';
import type { VerseData } from './quranData';
import { warshSlice, type WarshSurah } from './warshTest';

const caption = (ayah: number, startTime: number, endTime: number, repeat = false): VerseData => ({
  verseNumber: ayah, verseKey: `67:${ayah}`, textUthmani: '', translation: '', startTime, endTime, riwayah: 'warsh',
  words: [{ arabic: 'x', translation: '', timestamp: startTime }], ...(repeat ? { repeat } : {}),
});
const surah: WarshSurah = {
  audio: 'a.mp3', seconds: 60, ayahs: 4,
  verses: [caption(1, 5, 10), caption(2, 10.2, 20), caption(2, 21, 25, true), caption(3, 27, 35), caption(4, 36, 50)],
};

describe('warshSlice', () => {
  it('keeps the whole recording for the whole surah, opening included', () => {
    expect(warshSlice(surah, 1, 4)).toMatchObject({ from: 0, to: 60 });
  });

  it('starts at the passage, keeps its repeat, and moves the word times with it', () => {
    const slice = warshSlice(surah, 2, 2)!;
    expect(slice.from).toBeCloseTo(10.1);
    expect(slice.to).toBeCloseTo(25.3);
    expect(slice.verses.map(verse => verse.startTime)).toEqual([0.1, 10.9]);
    expect(slice.verses[1].words?.[0].timestamp).toBe(10.9);
  });

  it('has the unnumbered basmalah before ayah 1, and only there', () => {
    const basmala = { ...caption(0, 1, 4.8), verseKey: 'basmala' };
    const opened = { ...surah, verses: [basmala, ...surah.verses] };
    expect(warshSlice(opened, 1, 2)!.verses.map(verse => verse.verseKey)).toEqual(['basmala', '67:1', '67:2', '67:2']);
    expect(warshSlice(opened, 1, 2)!.from).toBe(0);
    expect(warshSlice(opened, 2, 3)!.verses[0].verseKey).toBe('67:2');
  });

  it('has nothing for an ayah the surah does not have', () => {
    expect(warshSlice(surah, 3, 9)).toBeNull();
  });
});
