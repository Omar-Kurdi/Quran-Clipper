import type { Reciter } from './quranData';

/** The surahs each chapter reciter has ready on this studio, by id (`readyChapterSurahs`); undefined where every surah can be had. */
export type ReadySurahs = Record<string, number[]> | undefined;

type Listed = Pick<Reciter, 'id' | 'chapterId'>;

/**
 * Whether a reciter can be loaded for `surah` here. A public studio does not
 * cut a chapter reciter's surah on a visitor's request, so one it has not cut
 * ahead of time was offered and then refused on Load, surah after surah.
 */
export function reciterReady(reciter: Listed, surah: number, ready: ReadySurahs): boolean {
  if (!reciter.chapterId || !ready) return true;
  return (ready[reciter.id] ?? []).includes(surah);
}

/** The reciters worth listing at all: a chapter reciter with nothing ready on this studio is left out. */
export function offeredReciters<T extends Listed>(reciters: T[], ready: ReadySurahs): T[] {
  if (!ready) return reciters;
  return reciters.filter(reciter => !reciter.chapterId || (ready[reciter.id]?.length ?? 0) > 0);
}
