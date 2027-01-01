import type { Reciter } from './quranData';

/** The surahs ready on this studio of each reciter who has only those, by id (`readySurahs`). */
export type ReadySurahs = Record<string, number[]> | undefined;

type Listed = Pick<Reciter, 'id' | 'chapterId' | 'folder'>;

/** The only surahs a reciter can be had for, or undefined when that is all of them. */
const surahsOf = (reciter: Listed, ready: ReadySurahs): number[] | undefined =>
  ready?.[reciter.id] ?? (reciter.folder ? [] : undefined);

/**
 * Whether a reciter can be loaded for `surah` here. A public studio does not
 * cut a chapter reciter's surah on a visitor's request, so one it has not cut
 * ahead of time was offered and then refused on Load, surah after surah. A
 * reciter who is not the Foundation's (`folder`) has only what was put here, on
 * any studio, so one with nothing listed is never offered: a fresh clone has none.
 */
export function reciterReady(reciter: Listed, surah: number, ready: ReadySurahs): boolean {
  const surahs = surahsOf(reciter, ready);
  return !surahs || surahs.includes(surah);
}

/** The reciters worth listing at all: one with nothing ready on this studio is left out. */
export function offeredReciters<T extends Listed>(reciters: T[], ready: ReadySurahs): T[] {
  return reciters.filter(reciter => surahsOf(reciter, ready)?.length !== 0);
}
