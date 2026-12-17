/** Types for qf-replace.mjs, so its tests type-check. */

export declare function replaceSurah(dir: string, surah: number, make: (staged: string) => Promise<{ ayahs: { file: string }[] }>): Promise<void>;
