import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { replaceSurah } from '../../scripts/qf-replace.mjs';

let dir = '';
const read = (name: string) => readFile(path.join(dir, name), 'utf8');
const chapter = { surah: 4, ayahs: [{ file: '004001.mp3' }, { file: '004002.mp3' }] };

beforeEach(async () => {
  dir = await mkdtemp(path.join(os.tmpdir(), 'qf-replace-'));
  await Promise.all(['004001.mp3', '004002.mp3', '004.json', '005001.mp3'].map(name => writeFile(path.join(dir, name), 'old')));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe('a surah cut again', () => {
  it('keeps the old cut when the new one cannot be made, even part-way', async () => {
    const before = (await readdir(dir)).sort();
    await expect(replaceSurah(dir, 4, async staged => {
      await writeFile(path.join(staged, '004001.mp3'), 'new');
      throw new Error('the aligner is off');
    })).rejects.toThrow('the aligner is off');
    expect((await readdir(dir)).sort()).toEqual(before);
    expect(await read('004001.mp3')).toBe('old');
    expect(await read('004.json')).toBe('old');
  });

  it('swaps the new cut in whole, with nothing staged left behind, this run or an interrupted one', async () => {
    await mkdir(path.join(dir, '004.new.1'));
    await replaceSurah(dir, 4, async staged => {
      await Promise.all(chapter.ayahs.map(({ file }) => writeFile(path.join(staged, file), 'new')));
      await writeFile(path.join(staged, '004.source.mp3'), 'recording');
      return chapter;
    });
    expect((await readdir(dir)).sort()).toEqual(['004.json', '004001.mp3', '004002.mp3', '005001.mp3']);
    expect(await read('004002.mp3')).toBe('new');
    expect(JSON.parse(await read('004.json'))).toEqual(chapter);
    expect(await read('005001.mp3')).toBe('old');
  });
});
