import { NO_EDIT, normalizeEdit, toEdited, toSource, type AudioEdit, type Span } from './audioEdit';

/**
 * Where an upload's audio sits in the file it was first uploaded as: the
 * stretch kept, `start` to `end`, less any `cuts` made inside it -- a long
 * recording's caption deleted with its audio is cut out of the file itself.
 * All of it on the original's clock, so it says how to cut the audio again
 * from the original, and where a clip of it sits there.
 */
export interface RecordingWindow extends Span {
  cuts?: Span[];
}

/** The window's cuts as an edit of the audio it keeps, on that audio's own clock. */
function editOf(window: RecordingWindow) {
  return normalizeEdit({ ...NO_EDIT, cuts: (window.cuts ?? []).map(cut => ({ start: cut.start - window.start, end: cut.end - window.start })) });
}

/** A moment of the audio on the original's clock. */
export function toOriginal(time: number, window: RecordingWindow | null | undefined, side: 'start' | 'end' = 'start'): number {
  return window ? window.start + toSource(time, editOf(window), side) : time;
}

/** A moment of the original on the audio's clock; one inside a cut is where the cut joins. */
export function fromOriginal(time: number, window: RecordingWindow | null | undefined): number {
  return window ? toEdited(time - window.start, editOf(window)) : time;
}

/** The cuts of `window` inside [start, end] of the original, as a window keeps them. */
function cutsWithin(window: RecordingWindow | null | undefined, start: number, end: number): Span[] | undefined {
  const inside = (window?.cuts ?? []).filter(cut => cut.start >= start && cut.end <= end);
  return inside.length ? inside : undefined;
}

/** [start, end] of the audio -- a clip's stretch, a trim -- as a window on the original. */
export function windowOf(window: RecordingWindow | null | undefined, stretch: Span): RecordingWindow {
  const start = toOriginal(stretch.start, window, 'start');
  const end = toOriginal(stretch.end, window, 'end');
  const cuts = cutsWithin(window, start, end);
  return cuts ? { start, end, cuts } : { start, end };
}

/** A clip's window on the original, as a stretch of the recording's audio: where the clip sits in it. */
export function stretchOf(window: RecordingWindow | null | undefined, clip: Span): Span {
  return { start: fromOriginal(clip.start, window), end: fromOriginal(clip.end, window) };
}

/** The window once `span` of its audio (a whole recording's of `duration`, when there is no window) is cut out. */
export function withCutOut(window: RecordingWindow | null | undefined, span: Span, duration: number): RecordingWindow {
  const base = window ?? { start: 0, end: duration };
  const cut = { start: toOriginal(span.start, base, 'start'), end: toOriginal(span.end, base, 'end') };
  const cuts = [...(base.cuts ?? []), cut].sort((a, b) => a.start - b.start);
  return { start: base.start, end: base.end, cuts };
}

/**
 * The window once every one of `spans` (all on the audio's clock as it is
 * now) is cut out. Last first, so each is read on a clock the cuts before it
 * have not moved.
 */
export function withCutsOut(window: RecordingWindow | null | undefined, spans: Span[], duration: number): RecordingWindow {
  let next = window ?? { start: 0, end: duration };
  for (const span of [...spans].sort((a, b) => b.start - a.start)) next = withCutOut(next, span, duration);
  return next;
}

/** The stretches of the original a window keeps, in order: what is cut from the original to make its audio again. */
export function keptStretches(window: RecordingWindow): Span[] {
  const kept: Span[] = [];
  let at = window.start;
  for (const cut of [...(window.cuts ?? [])].sort((a, b) => a.start - b.start)) {
    if (cut.start > at) kept.push({ start: at, end: cut.start });
    at = Math.max(at, cut.end);
  }
  if (window.end > at) kept.push({ start: at, end: window.end });
  return kept;
}

/**
 * An upload's cuts made part of the file itself, so the file plays as the
 * edit does and its window says where it sits in the original: the stretches
 * of the file to keep, that window, and what is left of the edit -- the
 * clean-ups and endings, which sound the same on any stretch of it. Null for
 * an edit with no cuts, or one sped up: a cut of the file would be on
 * another clock than its captions.
 */
export function foldedCuts(edit: AudioEdit, window: RecordingWindow | null | undefined, duration: number): { kept: Span[]; window: RecordingWindow; rest: AudioEdit } | null {
  if (edit.tempo !== 1 || !edit.cuts.length || !(duration > 0)) return null;
  const kept = keptStretches({ start: 0, end: duration, cuts: edit.cuts });
  return kept.length ? { kept, window: withCutsOut(window, edit.cuts, duration), rest: { ...edit, cuts: [] } } : null;
}

/** A window as saved, made safe: a stretch, and only cuts inside it; null for anything else. */
export function normalizeWindow(value: unknown): RecordingWindow | null {
  const raw = value as Partial<RecordingWindow> | null;
  if (!raw || !Number.isFinite(raw.start) || !Number.isFinite(raw.end) || !(Number(raw.end) > Number(raw.start))) return null;
  const start = Number(raw.start);
  const end = Number(raw.end);
  const cuts = (Array.isArray(raw.cuts) ? raw.cuts : [])
    .filter(cut => Number.isFinite(cut?.start) && Number.isFinite(cut?.end) && cut.end > cut.start && cut.start >= start && cut.end <= end)
    .map(cut => ({ start: Number(cut.start), end: Number(cut.end) }))
    .sort((a, b) => a.start - b.start);
  return cuts.length ? { start, end, cuts } : { start, end };
}
