import { describe, expect, it } from 'vitest';
import { offeredReciters, reciterReady } from './reciterAvailability';

const ayahByAyah = { id: 'qf-3' };
const jabir = { id: 'qfc-158', chapterId: 158 };
const muaiqly = { id: 'qfc-159', chapterId: 159 };
// A public studio that has cut Al-Muaiqly's 1 and 112 and nothing of Abdullah Ali Jabir's.
const ready = { 'qfc-159': [1, 112], 'qfc-158': [] };

describe('reciterReady', () => {
  it('offers a chapter reciter only for the surahs this studio has ready', () => {
    expect(reciterReady(muaiqly, 112, ready)).toBe(true);
    expect(reciterReady(muaiqly, 29, ready)).toBe(false);
  });

  it('always offers a reciter of ayah files, and every reciter where every surah can be had', () => {
    expect(reciterReady(ayahByAyah, 29, ready)).toBe(true);
    expect(reciterReady(jabir, 29, undefined)).toBe(true);
  });
});

describe('offeredReciters', () => {
  it('leaves out a chapter reciter with nothing ready, as Abdullah Ali Jabir on the public studio', () => {
    expect(offeredReciters([ayahByAyah, jabir, muaiqly], ready)).toEqual([ayahByAyah, muaiqly]);
  });

  it('lists everyone on a personal studio', () => {
    expect(offeredReciters([ayahByAyah, jabir, muaiqly], undefined)).toEqual([ayahByAyah, jabir, muaiqly]);
  });
});
