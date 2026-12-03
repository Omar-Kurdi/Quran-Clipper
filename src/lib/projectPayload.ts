/**
 * The body of a save-project request.
 *
 * Built as a pure function rather than inline in the page, for the reason the
 * badge bug demonstrated: a payload assembled from thirty values in a scope
 * holding sixty is where a field quietly picks up the wrong neighbour. Here the
 * inputs are named and the output is a value a test can look at.
 */

import { VerseData, VideoCanvasConfigLike } from '@/lib/projectPayloadTypes';
import { TrimWindow } from '@/lib/projectAudio';
import type { AudioTags } from '@/lib/audioTags';

export interface ProjectPayloadInput {
  surahNumber: number;
  surahNameArabic: string;
  surahNameEnglish: string;
  ayahStart: number;
  ayahEnd: number;
  reciterId: string;
  reciterName: string;
  audioUrl: string;
  audioDurationSeconds: number;
  /**
   * The name of the file an uploaded recitation came from -- the *original*,
   * not the `-trimmed.wav` a trim produces, because it is the one the user
   * still has and would be asked to pick again. Empty for a built-in reciter.
   */
  audioFileName?: string;
  /** Where the stored copy of that audio lives in this browser. */
  audioKey?: string;
  /** Where this project's audio sits inside that file, or null if it was never trimmed. */
  trimWindow?: TrimWindow | null;
  /** What that file's own tag says (`audioTags.ts`); null when it says nothing. */
  audioTags?: AudioTags | null;
  verses: VerseData[];
  config: VideoCanvasConfigLike;
}

/** `2:05` -- what the saved-projects list shows, so it is stored ready to read. */
export function formatStoredDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const minutes = Math.floor(safe / 60);
  return `${minutes}:${Math.floor(safe % 60).toString().padStart(2, '0')}`;
}

/** `Al-Fatihah (1:1-7) Clip` -- how a saved project names itself in the drawer. */
export function projectTitle(surahNameEnglish: string, surahNumber: number, ayahStart: number, ayahEnd: number): string {
  return `${surahNameEnglish} (${surahNumber}:${ayahStart}-${ayahEnd}) Clip`;
}

/**
 * The passage a timeline holds: one surah's lowest to highest ayah on it.
 * `requested` -- what was asked for -- where it holds none, or spans surahs and
 * so has no single range to state. Trimming drops ayahs without rewriting the
 * request, so naming a clip from the request described ayahs it no longer had.
 */
export function timelinePassage(
  verses: { verseKey?: string }[], requested: { surahNumber: number; start: number; end: number }
): { surahNumber: number; start: number; end: number } {
  const parsed = verses
    .map(verse => (verse.verseKey || '').split(':').map(Number))
    .filter(([surah, ayah]) => Number.isFinite(surah) && Number.isFinite(ayah));
  if (parsed.length === 0 || new Set(parsed.map(([surah]) => surah)).size !== 1) return requested;
  const ayahs = parsed.map(([, ayah]) => ayah);
  return { surahNumber: parsed[0][0], start: Math.min(...ayahs), end: Math.max(...ayahs) };
}

/** The one surah a map's captions are from, or undefined for none or several. */
export const surahOfMap = (map: { verseKey?: string }[]) => {
  const surahs = new Set(map.map(verse => Number((verse.verseKey || '').split(':')[0])).filter(Number.isFinite));
  return surahs.size === 1 ? [...surahs][0] : undefined;
};

/**
 * What a project is named by: `timelinePassage`, and where the timeline holds
 * several surahs -- a night prayer's recording -- the one most of its captions
 * hold (the first heard of those holding as many), with its lowest to highest
 * ayah. A recording detected as Al-Fatihah kept that name after the Fatihah
 * was trimmed off it; and named by the first surah heard, an Ali 'Imran whose
 * opening was mis-captioned 1:1-7 was "Al-Fatihah" for 7 captions of 500.
 */
export function namedPassage(
  verses: { verseKey?: string; startTime?: number }[], requested: { surahNumber: number; start: number; end: number }
): { surahNumber: number; start: number; end: number } {
  const passage = timelinePassage(verses, requested);
  if (passage !== requested) return passage;
  const heard = [...verses]
    .filter(verse => /^\d+:\d+$/.test(verse.verseKey || ''))
    .sort((a, b) => (a.startTime ?? 0) - (b.startTime ?? 0))
    .map(verse => (verse.verseKey || '').split(':')[0]);
  if (!heard.length) return requested;
  const held = new Map<string, number>();
  for (const surah of heard) held.set(surah, (held.get(surah) ?? 0) + 1);
  // Map keeps the order surahs were first heard in, so a tie goes to the first.
  const surah = [...held].reduce((best, each) => (each[1] > best[1] ? each : best))[0];
  return timelinePassage(verses.filter(verse => (verse.verseKey || '').split(':')[0] === surah), requested);
}

export function buildProjectPayload(input: ProjectPayloadInput): Record<string, unknown> {
  const { config } = input;
  // Config first, named fields after: a styling knob must never be able to
  // shadow the identity of the project it belongs to.
  return {
    ...config,
    title: projectTitle(input.surahNameEnglish, input.surahNumber, input.ayahStart, input.ayahEnd),
    surahNumber: input.surahNumber,
    surahNameArabic: input.surahNameArabic,
    surahNameEnglish: input.surahNameEnglish,
    ayahStart: input.ayahStart,
    ayahEnd: input.ayahEnd,
    reciterId: input.reciterId,
    reciterName: input.reciterName,
    audioUrl: input.audioUrl,
    audioDuration: formatStoredDuration(input.audioDurationSeconds),
    // Both only mean anything together with an upload. A project playing a
    // built-in reciter stores neither, rather than carrying a stale name from
    // whatever was uploaded earlier in the session.
    audioFileName: input.audioFileName || '',
    audioKey: input.audioFileName ? input.audioKey || '' : '',
    trimWindow: input.audioFileName ? input.trimWindow ?? null : null,
    audioTags: input.audioFileName ? input.audioTags ?? null : null,
    versesJson: input.verses,
  };
}
