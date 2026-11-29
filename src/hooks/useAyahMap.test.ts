import { describe, expect, it } from 'vitest';
import { isNoPassage } from './useAyahMap';

describe('isNoPassage', () => {
  // The bug this pins: a 36-min prayer recording ends in a du'a; its last part
  // came back "Could not identify any Quran passage" and stopped the whole map.
  it('knows the aligner hearing no Quran in a stretch', () => {
    expect(isNoPassage({ success: false, error: 'Alignment failed (422): Could not identify any Quran passage in this audio.', code: 'passage_not_detected' })).toBe(true);
  });

  it('leaves any other failure a failure', () => {
    expect(isNoPassage({ success: false, error: 'Could not reach the alignment service' })).toBe(false);
    expect(isNoPassage({ success: false, code: 'audio_unreadable' })).toBe(false);
    expect(isNoPassage(null)).toBe(false);
  });
});
