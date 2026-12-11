import { describe, expect, it } from 'vitest';
import { MIN_NON_RECITATION_SEC, NON_RECITATION_MARGIN_SEC, keptBetween, nonRecitationStretches, recitationRuns } from './nonRecitation';

const caption = (startTime: number, endTime: number) => ({ startTime, endTime });

describe('the parts of a recording with no Quran in them', () => {
  it('finds talk before, between and after the recitation', () => {
    // A 10 s introduction, 20 s of recitation, a 15 s reminder, 20 s more, then 12 s of closing words.
    const verses = [caption(10, 18), caption(19, 30), caption(45, 65)];
    expect(nonRecitationStretches(verses, 77)).toEqual([
      { start: 0, end: 10 - NON_RECITATION_MARGIN_SEC },
      { start: 30 + NON_RECITATION_MARGIN_SEC, end: 45 - NON_RECITATION_MARGIN_SEC },
      { start: 65 + NON_RECITATION_MARGIN_SEC, end: 77 },
    ]);
  });

  it('leaves a reciter’s pause between ayahs alone', () => {
    const verses = [caption(0.5, 10), caption(12.5, 20), caption(21, 30)];
    expect(nonRecitationStretches(verses, 31)).toEqual([]);
  });

  it('does not count a stretch shorter than the least once its margins are left', () => {
    const gap = MIN_NON_RECITATION_SEC + 2 * NON_RECITATION_MARGIN_SEC;
    expect(nonRecitationStretches([caption(0, 10), caption(10 + gap - 0.01, 20)], 20)).toEqual([]);
    expect(nonRecitationStretches([caption(0, 10), caption(10 + gap + 0.01, 20)], 20)).toHaveLength(1);
  });

  it('reads overlapping and unordered captions as one run of recitation', () => {
    const verses = [caption(20, 30), caption(0, 12), caption(10, 21)];
    expect(nonRecitationStretches(verses, 30)).toEqual([]);
  });

  it('marks nothing on a recording with no captions yet', () => {
    expect(nonRecitationStretches([], 120)).toEqual([]);
  });
});

describe('the recitation left between them', () => {
  it('is everything outside the stretches, as clips', () => {
    expect(recitationRuns([{ start: 0, end: 9.7 }, { start: 30.3, end: 44.7 }, { start: 65.3, end: 77 }], 77)).toEqual([
      { start: 9.7, end: 30.3 },
      { start: 44.7, end: 65.3 },
    ]);
  });

  it('drops a run too short to be a clip', () => {
    expect(recitationRuns([{ start: 0, end: 10 }, { start: 10.5, end: 20 }], 40)).toEqual([{ start: 20, end: 40 }]);
  });

  it('is the whole recording when there is nothing to leave out', () => {
    expect(recitationRuns([], 50)).toEqual([{ start: 0, end: 50 }]);
  });
});

describe('what a cut keeps', () => {
  it('is the recording between the stretches cut, however short', () => {
    expect(keptBetween([{ start: 0, end: 10 }, { start: 10.5, end: 20 }], 40)).toEqual([{ start: 10, end: 10.5 }, { start: 20, end: 40 }]);
  });

  it('is nothing when the whole recording is cut', () => {
    expect(keptBetween([{ start: 0, end: 40 }], 40)).toEqual([]);
  });
});
