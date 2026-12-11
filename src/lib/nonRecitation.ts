/**
 * The parts of a recording that are not Quran: talk before or after, a
 * reminder between surahs, an advert -- whatever no caption was placed on.
 *
 * Once a recording is matched, every stretch the aligner heard Quran in has a
 * caption. A stretch longer than a reciter's breath with none in it is
 * something else, and is shown on the timeline so it can be cut out, or the
 * clips made around it.
 *
 * Pure, so the rules can be tested without a studio.
 */

import { MIN_CLIP_SEC } from './recordingClips';

export interface Span {
  start: number;
  end: number;
}

/** No caption for longer than this is more than a pause between ayahs. */
export const MIN_NON_RECITATION_SEC = 4;
/** Left either side of a stretch, so cutting it never takes the tail of the word before or the breath into the next. */
export const NON_RECITATION_MARGIN_SEC = 0.3;

const ms = (seconds: number) => Math.round(seconds * 1000) / 1000;

/**
 * The stretches of a recording of `duration` with no caption in them, longer
 * than `minSeconds`, in order. None when there are no captions: an unmatched
 * recording is not known to hold no Quran.
 */
export function nonRecitationStretches(
  verses: readonly { startTime: number; endTime: number }[],
  duration: number,
  minSeconds = MIN_NON_RECITATION_SEC
): Span[] {
  const captions = verses
    .filter(verse => Number.isFinite(verse.startTime) && Number.isFinite(verse.endTime) && verse.endTime > verse.startTime)
    .slice()
    .sort((a, b) => a.startTime - b.startTime);
  if (!captions.length || !(duration > 0)) return [];
  const stretches: Span[] = [];
  const add = (from: number, to: number, opensRecording: boolean, closesRecording: boolean) => {
    const start = opensRecording ? 0 : from + NON_RECITATION_MARGIN_SEC;
    const end = closesRecording ? duration : to - NON_RECITATION_MARGIN_SEC;
    if (end - start >= minSeconds) stretches.push({ start: ms(start), end: ms(end) });
  };
  add(0, captions[0].startTime, true, false);
  let heard = captions[0].endTime;
  for (const caption of captions.slice(1)) {
    if (caption.startTime > heard) add(heard, caption.startTime, false, false);
    heard = Math.max(heard, caption.endTime);
  }
  if (heard < duration) add(heard, duration, false, true);
  return stretches;
}

/** What is left of `[0, duration]` once `stretches` are taken out, in order, each at least `minSeconds` long. */
export function keptBetween(stretches: readonly Span[], duration: number, minSeconds = 0.05): Span[] {
  const kept: Span[] = [];
  let at = 0;
  for (const stretch of [...stretches].sort((a, b) => a.start - b.start)) {
    if (stretch.start - at >= minSeconds) kept.push({ start: ms(at), end: ms(stretch.start) });
    at = Math.max(at, stretch.end);
  }
  if (duration - at >= minSeconds) kept.push({ start: ms(at), end: ms(duration) });
  return kept;
}

/**
 * The runs of recitation between `stretches`, each at least a clip long --
 * the clips a recording is made into without its non-Quran parts.
 */
export function recitationRuns(stretches: readonly Span[], duration: number): Span[] {
  return keptBetween(stretches, duration, MIN_CLIP_SEC);
}
