import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Browser } from 'playwright';
import { readyWarshSurahs } from '../../src/lib/warshTest';
import { launch, loadSurah, open, visitor } from './studio';

const studio = inject('publicStudio');
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(() => browser?.close());

/** Warsh needs recordings nothing downloads, so a computer without them has nothing to test. */
describe.skipIf(!Object.keys(readyWarshSurahs()).length)('Warsh', () => {
  it.each([['/', 'In testing'], ['/ar', 'قيد التجربة']])('is shown beside Hafs on %s, as being tested', async (path, testing) => {
    const context = await visitor(browser, studio);
    const { page } = await open(context, path);
    const [hafs, warsh] = await page.locator('.riwayat article').all();
    // The same ayah, numbered by each: Hafs says "Master", with an alif, and Warsh "King", without.
    expect(await hafs.locator('[aria-label*="يَوْمِ"]').getAttribute('aria-label')).toMatch(/^مَـٰلِكِ /);
    expect(await warsh.locator('[aria-label*="يَوْمِ"]').getAttribute('aria-label')).toMatch(/^مَلِكِ /);
    expect(await warsh.innerText()).toContain(testing);
    await page.waitForFunction(() => document.fonts.check("20px 'QC Warsh'"));
    await context.close();
  });

  it('loads Al-Fatihah in its own text and count, and asks that the words were checked', async () => {
    const context = await visitor(browser, studio);
    const { page, errors } = await open(context, '/video-creator');
    await page.getByRole('radio', { name: 'Warsh' }).check({ force: true });
    await loadSurah(page, 1);
    const timeline = page.getByRole('region', { name: 'Timeline' });
    expect(await timeline.innerText()).toContain('مَلِكِ');
    expect(errors).toEqual([]);
    await page.getByRole('button', { name: /^Export/ }).first().click();
    await page.getByRole('checkbox', { name: 'I checked the words in this clip' }).waitFor();
    await context.close();
  });
});
