import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Browser } from 'playwright';
import { COALESCE_MS } from '../../src/lib/editHistory';
import { captions, launch, loadSurah, open, visitor } from './studio';

const studio = inject('publicStudio');
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(() => browser?.close());

const IKHLAS = ['112:1', '112:2', '112:3', '112:4'];

describe('a passage from a built-in reciter', () => {
  it('loads every ayah once, in order, and plays', async () => {
    const context = await visitor(browser, studio);
    const { page, errors } = await open(context, '/video-creator');
    await loadSurah(page, 112);
    expect(await captions(page)).toEqual(IKHLAS);

    const playhead = page.getByRole('slider', { name: 'Playhead' });
    await page.getByRole('button', { name: 'Play recitation' }).click();
    await expect.poll(async () => Number(await playhead.getAttribute('aria-valuenow')), { timeout: 15_000 }).toBeGreaterThan(1);
    await page.getByRole('button', { name: /^Pause/ }).click();
    const stopped = await playhead.getAttribute('aria-valuenow');
    await page.waitForTimeout(600);
    expect(await playhead.getAttribute('aria-valuenow')).toBe(stopped);
    expect(errors).toEqual([]);
    await context.close();
  });

  it('takes an edit back with Undo, and puts it in again with Redo', async () => {
    const context = await visitor(browser, studio);
    const { page } = await open(context, '/video-creator');
    await loadSurah(page, 112);
    // Changes closer together than this are one step to undo, and nobody edits that soon after loading.
    await page.waitForTimeout(2 * COALESCE_MS);
    await page.getByRole('tab', { name: 'Captions' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.poll(() => captions(page)).toEqual(IKHLAS.slice(1));
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect.poll(() => captions(page)).toEqual(IKHLAS);
    await page.getByRole('button', { name: 'Redo' }).click();
    await expect.poll(() => captions(page)).toEqual(IKHLAS.slice(1));
    await context.close();
  });

});

describe('a saved project', () => {
  it('opens again after a reload and in a new tab, as it was saved', async () => {
    const context = await visitor(browser, studio);
    const { page } = await open(context, '/video-creator');
    await loadSurah(page, 112);
    await page.getByRole('tab', { name: 'Captions' }).click();
    await page.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect.poll(() => captions(page)).toEqual(IKHLAS.slice(1));
    await page.getByRole('button', { name: 'Save to Projects' }).click();
    await page.getByText(/^Saved/).first().waitFor();

    await page.reload();
    const { page: second } = await open(context, '/video-creator');
    await Promise.all([page, second].map(async tab => {
      await tab.getByRole('button', { name: 'Projects', exact: true }).click();
      await tab.getByRole('dialog').getByRole('button', { name: 'Open', exact: true }).first().click();
      await expect.poll(() => captions(tab)).toEqual(IKHLAS.slice(1));
    }));
    await context.close();
  });
});
