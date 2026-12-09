import { coverage } from './ayahMap';
import type { MatchRun } from './matchSteps';
import type { VerseData } from './quranData';

/**
 * How the cut of an upload is matched when the cut -- a trim, say --
 * interrupted the match of the file before it: `whole`, `parts` (a part at a
 * time, as `useAyahMap` does), or null when none was under way or the captions
 * a map had already made cover what is left.
 */
export function matchAfterCut(
  run: MatchRun | null,
  cut: { seconds: number; left: VerseData[]; inParts: boolean }
): 'whole' | 'parts' | null {
  if (!run?.file) return null;
  if (cut.inParts) return 'parts';
  const mapped = run.flow !== 'upload' && coverage(cut.left, { start: 0, end: cut.seconds }) >= 0.95;
  return mapped ? null : 'whole';
}
