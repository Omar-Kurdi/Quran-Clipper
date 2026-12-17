/**
 * Putting a new cut of a surah in the place of the one on disk, for
 * `qf-reciters.mjs sync`: made beside it first and swapped in only once whole,
 * so a cut that cannot be made now -- the aligner off, the recordings' host
 * refusing -- leaves the surah offered as it was.
 */

import { mkdir, readdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const pad = surah => String(surah).padStart(3, '0');

/**
 * `make(staged)` writes the surah's ayah files into the folder `staged` and
 * answers its chapter; both then replace what `dir` holds. When it throws,
 * `dir` is untouched. Only for a surah `dir` has whole, under the sync lock:
 * what an interrupted run left staged is cleared first.
 */
export async function replaceSurah(dir, surah, make) {
  const left = (await readdir(dir)).filter(name => name.startsWith(`${pad(surah)}.new.`));
  await Promise.all(left.map(name => rm(path.join(dir, name), { recursive: true, force: true })));
  const staged = path.join(dir, `${pad(surah)}.new.${process.pid}`);
  await mkdir(staged);
  try {
    const chapter = await make(staged);
    const file = `${pad(surah)}.json`;
    await writeFile(path.join(staged, file), JSON.stringify(chapter));
    const swapIn = name => rename(path.join(staged, name), path.join(dir, name));
    await Promise.all(chapter.ayahs.map(ayah => swapIn(ayah.file)));
    // Last: it describes the files.
    await swapIn(file);
  } finally {
    await rm(staged, { recursive: true, force: true });
  }
}
