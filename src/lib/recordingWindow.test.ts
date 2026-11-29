import { describe, expect, it } from 'vitest';
import { fromOriginal, keptStretches, normalizeWindow, stretchOf, toOriginal, windowOf, withCutOut } from './recordingWindow';

// A 36-min recording trimmed to start at 28.6 s, then 1:3 (40-45 s of the audio) deleted with its audio.
const trimmed = { start: 28.6, end: 2171.2 };
const cut = withCutOut(trimmed, { start: 40, end: 45 }, 2142.6);

describe('a recording with a stretch cut from its middle', () => {
  it('keeps the cut on the original clock', () => {
    expect(cut).toEqual({ start: 28.6, end: 2171.2, cuts: [{ start: 68.6, end: 73.6 }] });
    expect(keptStretches(cut)).toEqual([{ start: 28.6, end: 68.6 }, { start: 73.6, end: 2171.2 }]);
  });

  it('puts a moment after the cut back where it was in the original', () => {
    expect(toOriginal(10, cut)).toBeCloseTo(38.6, 3);
    expect(toOriginal(50, cut)).toBeCloseTo(83.6, 3);
    expect(fromOriginal(83.6, cut)).toBeCloseTo(50, 3);
    // The join: a caption ending there ended before the cut, one starting there starts after it.
    expect(toOriginal(40, cut, 'end')).toBeCloseTo(68.6, 3);
    expect(toOriginal(40, cut, 'start')).toBeCloseTo(73.6, 3);
  });

  it('gives a clip across the cut the cut too, and finds the clip again in the audio', () => {
    const clip = windowOf(cut, { start: 30, end: 60 });
    expect(clip).toEqual({ start: 58.6, end: 93.6, cuts: [{ start: 68.6, end: 73.6 }] });
    expect(keptStretches(clip)).toEqual([{ start: 58.6, end: 68.6 }, { start: 73.6, end: 93.6 }]);
    const back = stretchOf(cut, clip);
    expect(back.start).toBeCloseTo(30, 3);
    expect(back.end).toBeCloseTo(60, 3);
  });

  it('cuts a second stretch on the original clock, not the audio\'s', () => {
    const twice = withCutOut(cut, { start: 100, end: 110 }, 2137.6);
    expect(twice.cuts).toEqual([{ start: 68.6, end: 73.6 }, { start: 133.6, end: 143.6 }]);
  });

  it('is the plain offset it always was where nothing is cut', () => {
    expect(toOriginal(10, trimmed)).toBeCloseTo(38.6, 3);
    expect(windowOf(trimmed, { start: 10, end: 20 })).toEqual({ start: 38.6, end: 48.6 });
    expect(toOriginal(10, null)).toBe(10);
    expect(withCutOut(null, { start: 5, end: 8 }, 100)).toEqual({ start: 0, end: 100, cuts: [{ start: 5, end: 8 }] });
  });

  it('keeps a saved window\'s cuts and drops what is not one', () => {
    expect(normalizeWindow({ start: 0, end: 10, cuts: [{ start: 2, end: 3 }, { start: 9, end: 12 }, 'x'] })).toEqual({ start: 0, end: 10, cuts: [{ start: 2, end: 3 }] });
    expect(normalizeWindow({ start: 5, end: 5 })).toBeNull();
  });
});
