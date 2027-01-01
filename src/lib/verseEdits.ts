/**
 * Timeline edits, as pure functions.
 *
 * These used to live inside TimelineSyncEditor. In the editor layout the same
 * operations are reachable from two places -- dragging a block on the timeline
 * and typing in the inspector -- so they cannot belong to either component.
 * Every function takes the verse list and returns a new one; none of them
 * mutate, and the rounding rules are kept identical to the originals so
 * existing projects behave the same.
 */

import { surahAyahs } from './riwayah';
import { VerseData, VerseWord, SURAHS_LIST } from '@/lib/quranData';
import { isOpening } from '@/lib/openings';
import { DEFAULT_TRANSLATION_ID, publishedText, translationSpan } from '@/lib/translations';
import { piecesOf, Span } from '@/lib/translationSplit';

/** Timeline values are stored to one decimal; keeping that in one place stops drift. */
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The shortest a segment is allowed to get, in seconds. */
export const MIN_SEGMENT = 0.2;

export function ensureWords(verse: VerseData): VerseWord[] {
  if (verse.words?.length) return verse.words;
  return verse.textUthmani
    .split(/\s+/)
    .filter(Boolean)
    .map(arabic => ({ arabic, translation: '', excluded: false }));
}

/**
 * Sets one edge of a segment.
 *
 * `ripple` decides what happens to everything after it, and the two modes are
 * for different jobs.
 *
 * Rippling (the default, and how this behaved before the flag existed) keeps
 * the timeline packed: moving an end re-seats every following segment
 * back-to-back, each keeping its own length. That is what you want after
 * changing something early on -- one drag carries the whole timeline with it
 * instead of re-dragging twenty blocks.
 *
 * It is the wrong tool for fixing one boundary, which is what made it worth a
 * flag. Shortening a segment dragged everything after it earlier, and worse:
 * pushing a start to the right to open a deliberate gap, then extending the
 * previous segment's end into that gap, re-seated the segment you had just
 * moved and closed the gap again. With `ripple` off an edge moves alone, and
 * an end can be dragged up to -- never past -- wherever the next segment now
 * begins.
 *
 * Moving a start never ripples in either mode: pushing everything earlier
 * would fight whatever the previous segment's end was deliberately set to.
 */
export function setBoundary(
  verses: VerseData[],
  index: number,
  edge: 'startTime' | 'endTime',
  value: number,
  audioDuration: number,
  ripple: boolean = true
): VerseData[] {
  const updated = [...verses];
  const verse = updated[index];
  if (!verse) return verses;

  if (edge === 'startTime') {
    const floor = index > 0 ? updated[index - 1].endTime : 0;
    updated[index] = {
      ...verse,
      startTime: Math.max(floor, Math.min(verse.endTime - MIN_SEGMENT, round1(value)))
    };
    return updated;
  }

  // Without rippling, the next segment is a wall rather than something to
  // push: an end may reach it exactly and stop. The floor is applied last so
  // it wins outright -- a next segment already closer than MIN_SEGMENT (which
  // a split or a reorder can produce) would otherwise have the two clamps
  // fighting and invert the segment.
  const next = ripple ? undefined : updated[index + 1];
  const ceiling = Math.min(
    audioDuration || 9999,
    next ? next.startTime : Number.POSITIVE_INFINITY
  );
  const newEnd = Math.max(verse.startTime + MIN_SEGMENT, Math.min(ceiling, round1(value)));

  updated[index] = { ...verse, endTime: newEnd };
  if (!ripple) return updated;

  for (let i = index + 1; i < updated.length; i++) {
    const prevEnd = updated[i - 1].endTime;
    const duration = Math.max(MIN_SEGMENT, updated[i].endTime - updated[i].startTime);
    updated[i] = {
      ...updated[i],
      startTime: round1(prevEnd),
      endTime: round1(prevEnd + duration)
    };
  }
  return updated;
}

export function nudgeBoundary(
  verses: VerseData[],
  index: number,
  edge: 'startTime' | 'endTime',
  delta: number,
  audioDuration: number,
  ripple: boolean = true
): VerseData[] {
  const verse = verses[index];
  if (!verse) return verses;
  // The inspector's arrows and a drag on the timeline are the same edit, so
  // the flag has to reach both or the two disagree about what a nudge means.
  return setBoundary(verses, index, edge, verse[edge] + delta, audioDuration, ripple);
}

/**
 * Marks the current playback position as the end of `index`, and hands the
 * remainder to the next segment. This is what the B key does.
 */
export function markBoundaryAt(verses: VerseData[], index: number, atTime: number): VerseData[] | null {
  if (index >= verses.length) return null;
  const updated = [...verses];
  const markTime = round1(atTime);
  // Reject marks that would create a zero or negative duration segment.
  if (markTime <= updated[index].startTime) return null;
  updated[index] = { ...updated[index], endTime: markTime };
  if (index + 1 < updated.length) {
    updated[index + 1] = { ...updated[index + 1], startTime: markTime };
  }
  return updated;
}

/**
 * Reorders segments, then relays the timeline from the earliest start so the
 * new order is actually reflected in playback -- each segment keeps its own
 * duration but is re-seated back-to-back in the new sequence.
 */
export function reorder(verses: VerseData[], from: number, to: number): VerseData[] {
  if (from === to || to < 0 || to >= verses.length) return verses;
  const updated = [...verses];
  const [moved] = updated.splice(from, 1);
  updated.splice(to, 0, moved);

  let cursor = Math.min(...verses.map(v => v.startTime));
  for (let i = 0; i < updated.length; i++) {
    const duration = Math.max(MIN_SEGMENT, updated[i].endTime - updated[i].startTime);
    updated[i] = { ...updated[i], startTime: round1(cursor), endTime: round1(cursor + duration) };
    cursor += duration;
  }
  return updated;
}

/**
 * Edits the brief tafsir shown with the selected caption.
 *
 * Unlike a translation's correction, this is not one caption's: the tafsir is
 * the ayah's, so every caption of the ayahs in `keys` -- the ayah and any it is
 * explained together with (`sharedTafsirKeys`) -- takes the same text, and the
 * card shows one tafsir for them wherever they appear. Typing it back to the
 * fetched text drops the edit, and the fetched text shows again.
 */
export function setTafsirText(
  verses: VerseData[],
  keys: string[],
  fetched: string,
  value: string
): VerseData[] {
  const group = new Set(keys);
  let changed = false;
  const updated = verses.map(verse => {
    if (!group.has(verse.verseKey)) return verse;
    const { displayTafsir: was, ...rest } = verse;
    if (value === fetched) {
      if (was === undefined) return verse;
      changed = true;
      return rest;
    }
    if (was === value) return verse;
    changed = true;
    return { ...rest, displayTafsir: value };
  });
  return changed ? updated : verses;
}

/** A caption with `id`'s cut set to `span`, or back to the studio's own split for null. */
function withCut(verse: VerseData, id: string, span: Span | null): VerseData {
  const { [id]: _cut, ...cuts } = verse.translationCuts || {};
  const { [id]: _line, ...lines } = verse.displayTranslations || {};
  const next: VerseData = {
    ...verse,
    translationCuts: span ? { ...cuts, [id]: span } : Object.keys(cuts).length ? cuts : undefined,
    // A line made by hand before the cuts is replaced by the cut, not kept beside it.
    displayTranslations: Object.keys(lines).length ? lines : undefined
  };
  if (id === DEFAULT_TRANSLATION_ID) next.displayTranslation = '';
  return next;
}

/**
 * Moves one end of a caption's translation by a piece of the published text.
 *
 * The text is never typed: what a caption shows is always a run of the
 * translator's sentence, and where it starts and ends is the only thing that
 * can be chosen. When the caption before (for the start) or after (for the
 * end) is the same ayah and meets this one at that cut, it moves too, so the
 * parts of the ayah go on meeting and no words fall between them. A cut that
 * would empty either caption does not move.
 */
export function moveTranslationCut(
  verses: VerseData[],
  index: number,
  id: string,
  edge: 'start' | 'end',
  by: number
): VerseData[] {
  const current = verses[index];
  if (!current || !by) return verses;
  const { published, span } = translationSpan(current, id);
  if (!published) return verses;
  const count = piecesOf(published);
  const own: Span = span ?? [0, count];
  const moved: Span = edge === 'start' ? [own[0] + by, own[1]] : [own[0], own[1] + by];
  if (moved[0] < 0 || moved[1] > count || moved[1] <= moved[0]) return verses;

  const updated = [...verses];
  updated[index] = withCut(current, id, moved);
  const at = edge === 'start' ? index - 1 : index + 1;
  const follow = followingCut(verses[at], current, id, { edge, own, moved });
  if (follow === 'refused') return verses;
  if (follow) updated[at] = withCut(verses[at], id, follow);
  return updated;
}

/**
 * Where the caption beside a moved cut goes with it: the next part of the
 * same ayah, when it met this one at that cut. Null when it did not, and
 * 'refused' when following would leave it nothing.
 */
function followingCut(
  beside: VerseData | undefined,
  current: VerseData,
  id: string,
  { edge, own, moved }: { edge: 'start' | 'end'; own: Span; moved: Span }
): Span | null | 'refused' {
  const published = publishedText(current, id);
  if (!beside || beside.verseKey !== current.verseKey || publishedText(beside, id) !== published) return null;
  const theirs = translationSpan(beside, id).span ?? [0, piecesOf(published)];
  const meets = edge === 'start' ? theirs[1] === own[0] : theirs[0] === own[1];
  if (!meets) return null;
  const follow: Span = edge === 'start' ? [theirs[0], moved[0]] : [moved[1], theirs[1]];
  return follow[1] > follow[0] ? follow : 'refused';
}

/** Gives a caption's translation back to the studio's own split. */
export function resetTranslationCut(verses: VerseData[], index: number, id: string): VerseData[] {
  const current = verses[index];
  if (!current || !translationSpan(current, id).chosen) return verses;
  const updated = [...verses];
  updated[index] = withCut(current, id, null);
  return updated;
}

/**
 * Points a segment at a different ayah.
 *
 * The text goes with the old ayah: it is emptied here and filled from the
 * corpus for the new verse key (`fillFromCorpus`), since the words and their
 * times described the ayah that is no longer there, and nobody can retype
 * them. Timing is kept -- the segment still sits where it sat.
 */
/** A caption marked as the reciter going back over its ayah, or not: a repeat (`VerseData.repeat`). */
export function setRepeat(verses: VerseData[], index: number, repeat: boolean): VerseData[] {
  const current = verses[index];
  if (!current || isOpening(current) || Boolean(current.repeat) === repeat) return verses;
  const updated = [...verses];
  const { repeat: _was, ...rest } = current;
  updated[index] = repeat ? { ...rest, repeat: true } : rest;
  return updated;
}

export function setVerseNumber(verses: VerseData[], index: number, value: number): VerseData[] {
  const updated = [...verses];
  const current = updated[index];
  // An isti'adha or basmala has no surah in its key to renumber within.
  if (!current || isOpening(current)) return verses;
  const currentSurah = current.verseKey.split(':')[0] || '1';
  const verseNumber = Math.max(1, Math.round(value || current.verseNumber));
  if (verseNumber === current.verseNumber) return verses;
  updated[index] = {
    ...current,
    verseNumber,
    verseKey: `${currentSurah}:${verseNumber}`,
    textUthmani: '',
    displayTextUthmani: '',
    translation: '',
    displayTranslation: '',
    words: [],
    translations: undefined,
    displayTranslations: undefined,
    translationCuts: undefined,
    displayTafsir: undefined
  };
  return updated;
}

/**
 * Gives every segment with no text of its own the corpus's text for its key.
 *
 * A segment is empty after `addVerseAfter` or `setVerseNumber`, and those are
 * the only ways it gets that way -- the text is not editable, so the corpus is
 * the only place it can come from. Only empty segments are touched, and the
 * array comes back by identity when there was nothing to fill, so a caller can
 * run this from an effect that reads the same timeline.
 */
export function fillFromCorpus(
  verses: VerseData[],
  corpus: { verseKey: string; textUthmani: string; translation: string; words?: VerseData['words'] }[]
): VerseData[] {
  const byKey = new Map(corpus.map(verse => [verse.verseKey, verse]));
  let changed = false;
  const filled = verses.map(verse => {
    if (verse.textUthmani?.trim()) return verse;
    const source = byKey.get(verse.verseKey);
    if (!source?.textUthmani) return verse;
    changed = true;
    return {
      ...verse,
      textUthmani: source.textUthmani,
      displayTextUthmani: source.textUthmani,
      translation: verse.translation || source.translation,
      words: (source.words || []).map(word => ({ ...word, excluded: false }))
    };
  });
  return changed ? filled : verses;
}

export function toggleWord(verses: VerseData[], verseIndex: number, wordIndex: number): VerseData[] {
  const updated = [...verses];
  const words = ensureWords(updated[verseIndex]).map((word, idx) =>
    idx === wordIndex ? { ...word, excluded: !word.excluded } : word
  );
  const displayTextUthmani = words.filter(w => !w.excluded).map(w => w.arabic).join(' ');
  // The words on screen decide where the translation is cut, so a cut chosen
  // for the old ones goes, and the studio splits for the new ones.
  updated[verseIndex] = {
    ...updated[verseIndex], words, displayTextUthmani,
    translationCuts: undefined, displayTranslation: '', displayTranslations: undefined
  };
  return updated;
}

/** The gap a new caption may fill without moving another caption. */
const MIN_ADDED = 1;

/**
 * Where a caption added after `anchor` goes, so it overlaps nothing: the gap
 * before the next caption when there is room for one, otherwise the second half
 * of the anchor, which gives way. Captions after it keep their times -- they
 * are tied to the recitation, and pushing them along would put every one of
 * them off its audio. Five seconds when nothing follows.
 */
function roomAfter(anchor: VerseData | undefined, next: VerseData | undefined): { startTime: number; endTime: number; anchorEnd: number } {
  const from = anchor ? anchor.endTime : 0;
  if (!next) return { startTime: from, endTime: round1(from + 5), anchorEnd: from };
  if (next.startTime - from >= MIN_ADDED) return { startTime: from, endTime: next.startTime, anchorEnd: from };
  const half = anchor ? round1((anchor.startTime + anchor.endTime) / 2) : from;
  return { startTime: half, endTime: from, anchorEnd: half };
}

/**
 * Inserts a new segment after `anchorIndex`, deriving the surah and next ayah
 * from that anchor rather than assuming Surah 1 -- which used to produce
 * invalid keys like "1:24" when the timeline was in a different surah.
 */
export function addVerseAfter(verses: VerseData[], anchorIndex: number): { verses: VerseData[]; insertedAt: number } {
  const anchor = verses[anchorIndex] ?? verses[verses.length - 1];
  const [anchorSurahStr] = (anchor?.verseKey || '1:1').split(':');
  let surahNumber = Math.max(1, parseInt(anchorSurahStr, 10) || 1);
  let nextNum = (anchor ? anchor.verseNumber : 0) + 1;

  const surahMeta = SURAHS_LIST.find(s => s.number === surahNumber);
  if (surahMeta && nextNum > surahAyahs(surahMeta, anchor?.riwayah === 'warsh')) {
    // Ran past this surah's last ayah -- continue into the next surah rather
    // than producing an ayah number that does not exist.
    surahNumber = Math.min(114, surahNumber + 1);
    nextNum = 1;
  }

  // Empty, not a placeholder: the text is the corpus's for this verse key and
  // is filled in by `fillFromCorpus`. A stand-in ayah under the wrong key --
  // this used to insert the basmala labelled as whichever ayah came next --
  // cannot be put right by hand now that the Arabic is not editable.
  const insertAt = (verses[anchorIndex] ? anchorIndex : verses.length - 1) + 1;
  const { startTime, endTime, anchorEnd } = roomAfter(anchor, verses[insertAt]);
  const newVerse: VerseData = {
    verseNumber: nextNum,
    verseKey: `${surahNumber}:${nextNum}`,
    textUthmani: '',
    translation: '',
    startTime,
    endTime,
    words: [],
    displayTextUthmani: ''
  };

  const before = verses.slice(0, insertAt);
  if (anchor && anchorEnd !== anchor.endTime) before[before.length - 1] = { ...anchor, endTime: anchorEnd };
  return {
    verses: [...before, newVerse, ...verses.slice(insertAt)],
    insertedAt: insertAt
  };
}

/** Removes a segment and closes the gap it leaves. Never removes the last one. */
export function removeVerse(verses: VerseData[], index: number): VerseData[] {
  if (verses.length <= 1) return verses;
  const removed = verses[index];
  const removedDuration = Math.max(0, removed.endTime - removed.startTime);
  return verses
    .filter((_, i) => i !== index)
    .map((verse, i) => {
      if (i < index) return verse;
      return {
        ...verse,
        startTime: Math.max(0, round1(verse.startTime - removedDuration)),
        endTime: Math.max(0, round1(verse.endTime - removedDuration))
      };
    });
}

/** Duplicates a segment directly after itself, pushing everything later along. */
export function duplicateVerse(verses: VerseData[], index: number, audioDuration: number): VerseData[] {
  const source = verses[index];
  if (!source) return verses;
  const duration = Math.max(0.8, source.endTime - source.startTime || 3);
  const duplicated: VerseData = {
    ...source,
    startTime: source.endTime,
    endTime: Math.min(audioDuration || source.endTime + duration, source.endTime + duration),
    words: source.words?.map(w => ({ ...w }))
  };
  const updated = [...verses.slice(0, index + 1), duplicated, ...verses.slice(index + 1)];
  for (let i = index + 2; i < updated.length; i++) {
    updated[i] = {
      ...updated[i],
      startTime: round1(updated[i].startTime + duration),
      endTime: round1(updated[i].endTime + duration)
    };
  }
  return updated;
}

/**
 * Cuts one segment in two at `atTime`.
 *
 * The escape hatch for segmentation the aligner got wrong. Automatic
 * segmentation has to decide whether a given silence ends a phrase, and some
 * of those calls are genuinely undecidable from the audio -- a ghunnah and a
 * held breath measure the same. Rather than chase the last few percent, this
 * makes a wrong call a two-second fix.
 *
 * Both halves keep the ayah: a caption never spans one, so a split is always
 * within a single verse and both sides carry the same key. They keep it whole,
 * too. A segment's `words` is the entire ayah with the words it does not show
 * marked `excluded` -- that is what the matcher builds and what every consumer
 * reads -- so a split moves the mask rather than cutting the list. Slicing it
 * was the bug: the words on the far side of the cut left the word list
 * altogether, so the manual edit panel stopped offering them and there was no
 * way to nudge the boundary one word back.
 *
 * Which words fall on which side comes from `VerseWord.timestamp` when the
 * provider measured it -- forced alignment does, so the cut lands between the
 * words actually either side of `atTime`. Gemini never supplies word times, and
 * neither does a caption typed by hand, so the fallback divides the words by
 * where `atTime` falls in the segment. That assumes an even pace and often will
 * not be exactly right, which is tolerable because the user is splitting while
 * listening and can toggle a word either way.
 */
export function splitSegment(verses: VerseData[], index: number, atTime: number): VerseData[] {
  const verse = verses[index];
  if (!verse) return verses;

  const cut = round1(atTime);
  // Refusing rather than clamping: a split that would leave either side too
  // short to be a caption is a mis-click, and silently making one 0.2s long is
  // worse than doing nothing.
  if (cut <= verse.startTime + MIN_SEGMENT || cut >= verse.endTime - MIN_SEGMENT) return verses;

  const words = ensureWords(verse);
  const span = verse.endTime - verse.startTime;

  // Where this caption's own words sit in the ayah. Everything below counts and
  // cuts in *these* positions, never in raw array indices: a caption covering
  // the back half of an ayah carries the front half as excluded words, and
  // dividing the array by pace over all of them put the cut inside that front
  // half -- leaving a caption with nothing on screen at all.
  const visible: number[] = [];
  words.forEach((word, i) => { if (!word.excluded) visible.push(i); });
  // One word cannot be shared between two captions, so there is nothing to do.
  if (visible.length < 2) return verses;

  // Only the words on screen were spoken during this segment, so only they can
  // carry times -- requiring every word to have one could never pass, because
  // the excluded ones belong to a different part of the ayah.
  //
  // A time is trusted only while it still lies inside the segment. Reordering
  // the timeline re-seats segments at new times without moving the words, so a
  // stale timestamp would otherwise cut in a place that has nothing to do with
  // the audio. Out-of-range times fall back to dividing by pace, which is what
  // this did before word times existed.
  const measured = visible.every(i => {
    const time = words[i].timestamp;
    return (
      typeof time === 'number' &&
      time >= verse.startTime - MIN_SEGMENT &&
      time <= verse.endTime + MIN_SEGMENT
    );
  });

  // How many of the visible words the first half keeps.
  let kept: number;
  if (measured) {
    const found = visible.findIndex(i => (words[i].timestamp as number) >= cut);
    kept = found === -1 ? visible.length - 1 : found;
  } else {
    kept = Math.round(((cut - verse.startTime) / span) * visible.length);
  }
  // Every caption needs at least one word on screen, so neither side may be
  // left showing none.
  kept = Math.max(1, Math.min(visible.length - 1, kept));
  const boundary = visible[kept];

  // A word the user hid stays hidden on both halves: `excluded` already meant
  // "not on this screen", and the split only adds the other half's words to
  // that set.
  const mask = (side: 'head' | 'tail') =>
    words.map((word, i) => ({
      ...word,
      excluded: Boolean(word.excluded) || (side === 'head' ? i >= boundary : i < boundary)
    }));
  const shown = (list: VerseWord[]) => list.filter(word => !word.excluded).map(word => word.arabic).join(' ');
  const head = mask('head');
  const tail = mask('tail');

  return [
    ...verses.slice(0, index),
    // Splitting a caption is dealing with it, so neither half stays marked.
    { ...verse, endTime: cut, words: head, displayTextUthmani: shown(head), checked: true },
    { ...verse, startTime: cut, words: tail, displayTextUthmani: shown(tail), checked: true },
    ...verses.slice(index + 1),
  ];
}

/**
 * Joins a segment to the one after it.
 *
 * The other half of the escape hatch: where automatic segmentation split a
 * phrase the reciter ran straight through, this puts it back. The merged
 * caption spans both times and shows both sets of words in order.
 *
 * Only within one ayah. A caption that spanned two would have no single verse
 * key to carry, and every consumer -- the badge, the export naming, the word
 * highlighting -- assumes it has one.
 *
 * Two captions of one ayah normally carry the *same* list -- the whole ayah,
 * masked differently -- so joining them unions the masks. Concatenating them,
 * as this used to, gave the merged caption the ayah twice: the display text
 * still read correctly because the mask filtered it, which is why it went
 * unnoticed, but the edit panel listed every word twice and a later split
 * divided a list twice as long as the ayah.
 *
 * Lists that are genuinely different -- a caption whose Arabic was retyped
 * rebuilds `words` from what was typed -- have no positions in common to union,
 * so those are still joined end to end.
 */
export function mergeWithNext(verses: VerseData[], index: number): VerseData[] {
  const first = verses[index];
  const second = verses[index + 1];
  if (!first || !second || first.verseKey !== second.verseKey) return verses;

  const before = ensureWords(first);
  const after = ensureWords(second);
  const sameList =
    before.length === after.length && before.every((word, i) => word.arabic === after[i].arabic);

  const words = sameList
    ? before.map((word, i) => {
        const other = after[i];
        // Shown by either half means shown by the merged caption; hidden means
        // both halves had it hidden, which is the one case the user meant.
        const joined: VerseWord = {
          ...word,
          excluded: Boolean(word.excluded) && Boolean(other.excluded)
        };
        // Only the half that showed a word measured it, so take whichever time
        // there is rather than the first half's absent one.
        if (typeof joined.timestamp !== 'number' && typeof other.timestamp === 'number') {
          joined.timestamp = other.timestamp;
        }
        return joined;
      })
    : [...before, ...after].map(word => ({ ...word }));
  const merged: VerseData = {
    ...first,
    endTime: Math.max(first.endTime, second.endTime),
    words,
    displayTextUthmani: words.filter(word => !word.excluded).map(word => word.arabic).join(' '),
    // As is joining two: see `captionChecks`.
    checked: true,
  };
  return [...verses.slice(0, index), merged, ...verses.slice(index + 2)];
}


/** Index of the segment covering `time`, or the last one that started before it. */
export function segmentAt(verses: VerseData[], time: number): number {
  let idx = 0;
  for (let i = 0; i < verses.length; i++) {
    if (time >= verses[i].startTime) idx = i;
  }
  return idx;
}

/** `12.4s` under a minute, `2:05.30` over it -- long recitations need the minutes. */
export function formatTime(seconds: number): string {
  const safe = Math.max(0, seconds);
  if (safe < 60) return `${safe.toFixed(1)}s`;
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`;
}

/**
 * Moved here from `matchTimeline`, which is server-only.
 *
 * Nothing about rebasing verse times needs the Quran corpus, but living in that
 * module meant the studio -- a client component -- imported it, and through it
 * everything the matcher reaches. That was harmless until the corpus learned to
 * read a locally held translation off the disk, at which point `node:fs` followed the same
 * chain into the browser bundle and the page stopped building at all.
 */
/**
 * Clips a timeline to a trimmed audio window and rebases times to the new
 * clip's start (so segment 0 still starts at/near 0, matching every other
 * consumer's assumption about where the audio begins).
 *
 * Segments entirely outside the window are dropped. A segment that straddles
 * a trim boundary is clamped rather than dropped, so cutting mid-ayah keeps
 * the part of it that survived instead of losing the whole verse.
 */
/**
 * Brings a passage loaded against an uploaded recording into that recording.
 *
 * Published ayah timings are absolute positions in the reciter's own recording
 * of the whole chapter, so At-Tawbah 9:111 arrives at 2520-2566 seconds. Laid
 * on a timeline scaled to a 102-second upload, that block sits twenty-four
 * times past the right-hand edge: the ayah showed in the preview and in the
 * panel, the timeline looked empty, and there was nothing to select, nudge or
 * split. The passage had loaded correctly and was simply unreachable.
 *
 * These times are wrong against an upload either way -- the panel says so, and
 * the way to fix them is to align or to set them by hand. The only question is
 * whether they are wrong and editable or wrong and invisible. So the block is
 * shifted to start at zero and, when the passage is longer than the recording,
 * scaled to fit: order and relative proportion survive, and every segment is
 * somewhere a pointer can reach.
 *
 * Returns the timeline untouched when there is nothing to do, including when
 * the duration is not known yet.
 */
export function fitVersesToAudio(verses: VerseData[], duration: number): VerseData[] {
  if (!verses.length || !(duration > 0)) return verses;

  const offset = Math.min(...verses.map(verse => verse.startTime));
  const span = Math.max(...verses.map(verse => verse.endTime)) - offset;
  if (!(span > 0)) return verses;
  // Only ever shrink. A passage shorter than the recording keeps its own
  // lengths, which are the reciter's real ones and a better starting point for
  // editing than the same phrases stretched to fill the file.
  const scale = span > duration ? duration / span : 1;
  if (offset === 0 && scale === 1) return verses;

  return verses.map(verse => ({
    ...verse,
    startTime: (verse.startTime - offset) * scale,
    endTime: (verse.endTime - offset) * scale,
  }));
}

/**
 * The captions cut to `trimStart`-`trimEnd`, rebased so the trimmed audio's
 * 0:00 is `trimStart` -- or, with `rebase` false, left on the recording's own
 * clock: a built-in reciter's recording is not re-cut, the clip is the
 * captions' span (`exportRangeFor`).
 */
export function trimTimeline(verses: VerseData[], trimStart: number, trimEnd: number, rebase = true): VerseData[] {
  const origin = rebase ? trimStart : 0;
  return verses
    .filter(verse => verse.endTime > trimStart && verse.startTime < trimEnd)
    .map(verse => {
      const startTime = Math.round((Math.max(verse.startTime, trimStart) - origin) * 10) / 10;
      const endTime = Math.round((Math.min(verse.endTime, trimEnd) - origin) * 10) / 10;
      // Word times are on the same clock as the segment, so they have to move
      // with it. Left absolute they would sit outside the rebased segment and
      // every consumer that checks (splitting, for one) would discard them.
      //
      // To the millisecond, not to the segment's one decimal. Segment edges are
      // stored at 1dp by convention, but that convention is theirs: the aligner
      // reports word times to the millisecond, and rounding 5.582 to 5.6 would
      // move a cut past a word. Rounding at all is only to keep the subtraction
      // from leaving float dust (1.2390000000000008) in saved projects.
      const words = verse.words?.map(word =>
        typeof word.timestamp === 'number'
          ? { ...word, timestamp: Math.round((word.timestamp - origin) * 1000) / 1000 }
          : word
      );
      return { ...verse, startTime, endTime: Math.max(endTime, startTime + 0.1), words };
    });
}

/**
 * The captions moved `by` seconds later, words and all: a match of one clip's
 * stretch, timed on that stretch's own clock, put back on the recording's.
 */
export function shiftTimeline(verses: VerseData[], by: number): VerseData[] {
  if (!by) return verses;
  const at = (seconds: number, places: number) => Math.round((seconds + by) * places) / places;
  return verses.map(verse => ({
    ...verse,
    startTime: at(verse.startTime, 1000),
    endTime: at(verse.endTime, 1000),
    words: verse.words?.map(word => (typeof word.timestamp === 'number' ? { ...word, timestamp: at(word.timestamp, 1000) } : word)),
  }));
}

