/** What a visitor does in the studio, for the browser tests. */
import { existsSync } from 'node:fs';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright';

export const DESKTOP = { width: 1440, height: 900 };
export const PHONE = { width: 390, height: 844 };

/** `CHROMIUM` where it is set, Playwright's own where it is installed, or a browser already on the computer. */
function browserPath(): string | undefined {
  if (process.env.CHROMIUM) return process.env.CHROMIUM;
  if (existsSync(chromium.executablePath())) return undefined;
  const found = ['/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/usr/bin/chromium', '/usr/bin/brave'].find(existsSync);
  if (!found) throw new Error('No browser to test with. Set CHROMIUM to one, or run `npx playwright install chromium`.');
  return found;
}

export const launch = (): Promise<Browser> => chromium.launch({ executablePath: browserPath() });

/** A visitor with nothing stored: their language chosen when one is given, and the guided tour seen unless it is their first visit. */
export async function visitor(
  browser: Browser, studio: string, { locale, viewport = DESKTOP, firstVisit = false }: { locale?: 'en' | 'ar'; viewport?: typeof DESKTOP; firstVisit?: boolean } = {},
): Promise<BrowserContext> {
  const context = await browser.newContext({ viewport, baseURL: studio });
  if (locale) await context.addCookies([{ name: 'qc-lang', value: locale, url: studio }]);
  if (!firstVisit) {
    await context.addInitScript(() => {
      for (const language of ['en', 'ar']) localStorage.setItem(`quranclipper.guide.v1.${language}`, '1');
    });
  }
  return context;
}

/** The page with its errors kept: what a script threw, or the page logged as one. */
export async function open(context: BrowserContext, path: string): Promise<{ page: Page; errors: string[] }> {
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(`${message.text()} ${message.location().url}`); });
  await page.goto(path);
  return { page, errors };
}

/** Load a built-in reciter's passage, and wait for its captions. */
export async function loadSurah(page: Page, surah: number): Promise<void> {
  await page.getByLabel('Surah', { exact: true }).selectOption(String(surah));
  await page.getByRole('button', { name: 'Load ayahs & audio' }).click();
  await page.getByRole('button', { name: new RegExp(`^${surah}:1 `) }).waitFor();
}

/** The ayah of each caption on the timeline, in order. */
export async function captions(page: Page): Promise<string[]> {
  const names = await page.getByRole('region', { name: 'Timeline' }).getByRole('button', { name: /^\d+:\d+ / }).allInnerTexts();
  return names.map(name => /\d+:\d+/.exec(name)?.[0] ?? name);
}

/** How far the page reaches past the side of the screen, in pixels. */
export const overflow = (page: Page): Promise<number> =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
