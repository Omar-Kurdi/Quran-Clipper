/**
 * The Warsh recitations of the test copy: whole surahs, timed ahead of time and
 * kept as prepared captions beside the samples. A passage is a slice of one.
 */
import { execFile } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
import { mkdir, readFile, rename } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { isOpening } from './openings';
import type { VerseData } from './quranData';

const run = promisify(execFile);
/** Of the silence beside a passage, the most that is kept. */
const EDGE_SEC = 0.3;

export interface WarshSurah { audio: string; seconds: number; ayahs: number; verses: VerseData[] }
export interface WarshSlice { from: number; to: number; verses: VerseData[] }

const samples = () => process.env.WARSH_SAMPLES || path.join(os.homedir(), '.local/share/quran-clipper/warsh-samples');

/** The Warsh surahs prepared on this machine, by reciter. None on a studio nobody put them on. */
export function readyWarshSurahs(): Record<string, number[]> {
  const folder = path.join(samples(), 'studio');
  const ready: Record<string, number[]> = {};
  for (const file of existsSync(folder) ? readdirSync(folder) : []) {
    const named = /^(warsh-[a-z]+)-(\d+)\.json$/.exec(file);
    if (named) (ready[named[1]] ??= []).push(Number(named[2]));
  }
  return ready;
}

/**
 * The captions of ayahs `start` to `end`, and the stretch of the recording they
 * are in. The stretch runs from the first reading of `start` to the last caption
 * of the passage before the reciter moves on, so a repeat inside it is kept. A
 * passage from ayah 1 has the basmalah said before it, which Warsh gives no
 * number even in Al-Fatihah.
 */
export function warshSlice(surah: WarshSurah, start: number, end: number): WarshSlice | null {
  const { verses } = surah;
  const inside = (verse: VerseData) => verse.verseNumber >= start && verse.verseNumber <= end;
  let first = verses.findIndex(verse => verse.verseNumber === start);
  let last = verses.findLastIndex(verse => verse.verseNumber === end && !verse.repeat);
  if (first < 0 || last < first) return null;
  while (verses[last + 1] && inside(verses[last + 1])) last++;
  while (start === 1 && verses[first - 1] && isOpening(verses[first - 1])) first--;
  const before = verses[first - 1]?.endTime, after = verses[last + 1]?.startTime;
  const from = before === undefined ? 0 : Math.max(verses[first].startTime - EDGE_SEC, (before + verses[first].startTime) / 2);
  const to = after === undefined ? surah.seconds : Math.min(verses[last].endTime + EDGE_SEC, (verses[last].endTime + after) / 2);
  const at = (seconds: number) => Math.round((seconds - from) * 1000) / 1000;
  return {
    from, to,
    verses: verses.slice(first, last + 1).map(verse => ({
      ...verse, startTime: at(verse.startTime), endTime: at(verse.endTime),
      words: verse.words?.map(word => (word.timestamp === undefined ? word : { ...word, timestamp: at(word.timestamp) })),
    })),
  };
}

export async function warshPassage(reciterId: string, surah: number, start: number, end: number): Promise<(WarshSlice & { surah: WarshSurah }) | null> {
  if (!/^warsh-[a-z]+$/.test(reciterId)) return null;
  const file = path.join(samples(), 'studio', `${reciterId}-${surah}.json`);
  if (!existsSync(file)) return null;
  const whole: WarshSurah = JSON.parse(await readFile(file, 'utf8'));
  const slice = warshSlice(whole, start, end);
  return slice && { ...slice, surah: whole };
}

/** The passage as its own recording, made once. */
export async function warshPassageFile(reciterId: string, surah: number, start: number, end: number, ffmpeg: string): Promise<string | null> {
  const passage = await warshPassage(reciterId, surah, start, end);
  if (!passage) return null;
  const folder = path.join(samples(), 'studio', 'cut');
  const target = path.join(folder, `${reciterId}-${surah}-${start}-${end}-${Math.round(passage.from * 1000)}-${Math.round(passage.to * 1000)}.mp3`);
  if (existsSync(target)) return target;
  await mkdir(folder, { recursive: true });
  const partial = `${target}.${process.pid}-${Date.now()}.part.mp3`;
  await run(ffmpeg, ['-nostdin', '-loglevel', 'error', '-y', '-ss', String(passage.from), '-t', String(passage.to - passage.from),
    '-i', path.join(samples(), 'studio', passage.surah.audio), '-c:a', 'libmp3lame', '-b:a', '192k', partial], { timeout: 120_000 });
  await rename(partial, target);
  return target;
}

/** The Warsh passage an audio address names. Apart from `qfPassageOf` on purpose: that one also opens the Hafs matcher. */
export function warshPassageOf(params: URLSearchParams): { reciterId: string; surah: number; start: number; end: number } | null {
  const reciterId = params.get('reciter') || '';
  const [surah, start, end] = ['surah', 'start', 'end'].map(name => Number(params.get(name)));
  return /^warsh-[a-z]+$/.test(reciterId) && [surah, start, end].every(n => Number.isInteger(n) && n > 0) ? { reciterId, surah, start, end } : null;
}
