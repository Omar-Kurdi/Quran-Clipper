import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Browser } from 'playwright';
import { DESKTOP, PHONE, launch, open, overflow, visitor } from './studio';

const studio = inject('publicStudio');
let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(() => browser?.close());

const PAGES = ['/', '/reciters', '/guides', '/privacy', '/terms', '/credits'];

describe.each([['en', 'ltr', ''], ['ar', 'rtl', '/ar']] as const)('in %s', (locale, direction, prefix) => {
  const visits = PAGES.flatMap(path => [[path, 'a desktop', DESKTOP], [path, 'a phone', PHONE]] as const);
  it.each(visits)('%s fits %s, in its own direction, without errors', async (path, _, viewport) => {
    const context = await visitor(browser, studio, { viewport });
    const { page, errors } = await open(context, `${prefix}${path}`.replace(/(.)\/$/, '$1'));
    const html = page.locator('html');
    expect([await html.getAttribute('lang'), await html.getAttribute('dir')]).toEqual([locale, direction]);
    expect(await overflow(page)).toBe(0);
    expect(errors).toEqual([]);
    await context.close();
  });

  it.each([['a desktop', DESKTOP], ['a phone', PHONE]])('the studio fits %s', async (_, viewport) => {
    const context = await visitor(browser, studio, { locale, viewport });
    const { page, errors } = await open(context, '/video-creator');
    await page.locator('#recitation-url, select').first().waitFor();
    expect(await page.locator('html').getAttribute('dir')).toBe(direction);
    expect(await overflow(page)).toBe(0);
    expect(errors).toEqual([]);
    await context.close();
  });
});

describe('a visitor', () => {
  it('is shown around on the first visit only', async () => {
    const context = await visitor(browser, studio, { firstVisit: true });
    const { page } = await open(context, '/video-creator');
    await page.getByRole('dialog').getByRole('button', { name: 'Skip' }).click();
    await page.reload();
    await page.getByLabel('Surah', { exact: true }).waitFor();
    await page.waitForTimeout(1500);
    expect(await page.getByRole('dialog').count()).toBe(0);
    await context.close();
  });

  it('keeps the language chosen, in a new tab too', async () => {
    const context = await visitor(browser, studio);
    const { page } = await open(context, '/video-creator');
    await page.getByRole('radio', { name: /العربية/ }).click();
    await page.locator('html[dir=rtl]').waitFor();
    const { page: second } = await open(context, '/video-creator');
    expect(await second.locator('html').getAttribute('lang')).toBe('ar');
    await context.close();
  });
});
