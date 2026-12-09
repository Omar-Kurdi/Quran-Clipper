import { describe, expect, it } from 'vitest';
import { matchAfterCut } from './matchAfterCut';
import type { VerseData } from './quranData';

const caption = (startTime: number, endTime: number) => ({ verseKey: '2:1', startTime, endTime }) as VerseData;
const cut = { seconds: 60, left: [] as VerseData[], inParts: false };

describe('matchAfterCut', () => {
  // The bug this pins: an upload trimmed while it was being matched was captioned
  // from the start of the file before the trim.
  it('matches a trimmed upload again when its match was under way, or about to be', () => {
    expect(matchAfterCut({ flow: 'upload', phase: 'matching', file: true }, cut)).toBe('whole');
    expect(matchAfterCut({ flow: 'upload', phase: 'reading', file: true }, cut)).toBe('whole');
  });

  it('matches it whole even over captions it had, which were to be replaced', () => {
    expect(matchAfterCut({ flow: 'upload', phase: 'matching', file: true }, { ...cut, left: [caption(0, 60)] })).toBe('whole');
  });

  it('leaves a trim made with nothing under way alone', () => {
    expect(matchAfterCut(null, cut)).toBeNull();
    expect(matchAfterCut({ flow: 'upload', phase: 'matching', file: false }, cut)).toBeNull();
  });

  it('goes on in parts where what is left is long enough for them', () => {
    expect(matchAfterCut({ flow: 'parts', phase: 'matching', file: true }, { ...cut, inParts: true })).toBe('parts');
  });

  it('matches a map trimmed short whole, unless what is left is captioned already', () => {
    const run = { flow: 'parts', phase: 'matching', file: true } as const;
    expect(matchAfterCut(run, { ...cut, left: [caption(0, 20)] })).toBe('whole');
    expect(matchAfterCut(run, { ...cut, left: [caption(0, 60)] })).toBeNull();
  });
});
