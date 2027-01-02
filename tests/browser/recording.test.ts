import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { Browser, Page } from 'playwright';
import { captions, launch, loadSurah, open, visitor } from './studio';

const ALIGNER = process.env.ALIGN_URL || 'http://127.0.0.1:8000';
const alignerUp = await fetch(`${ALIGNER}/health`).then(res => res.ok, () => false);

let browser: Browser;
beforeAll(async () => { browser = await launch(); });
afterAll(() => browser?.close());

/** The sound of the passage on screen, as a file: a recording whose ayahs are known. */
async function soundOf(page: Page): Promise<Buffer> {
  const src = await page.evaluate(() => [...document.querySelectorAll('audio')].map(audio => audio.currentSrc).find(Boolean));
  const response = await page.request.get(src ?? '');
  expect(response.ok()).toBe(true);
  return response.body();
}

describe('a recording of one\'s own', () => {
  // Needs the aligner; without it this is listed as skipped, never as passed.
  it.skipIf(!alignerUp)('is matched to the ayahs it holds', async () => {
    const context = await visitor(browser, inject('publicStudio'));
    const { page } = await open(context, '/video-creator');
    await loadSurah(page, 112);
    const sound = await soundOf(page);
    await context.close();

    // Someone else, who has loaded nothing: the ayahs can only come from the recording.
    const other = await visitor(browser, inject('publicStudio'));
    const { page: theirs } = await open(other, '/video-creator');
    await theirs.getByText('My recording', { exact: true }).first().click();
    await theirs.locator('#recitation-upload').setInputFiles({ name: 'recording.mp3', mimeType: 'audio/mpeg', buffer: sound });
    await theirs.getByText('Detected Al-Ikhlas 1-4').waitFor({ timeout: 100_000 });
    expect([...new Set(await captions(theirs))]).toEqual(['112:1', '112:2', '112:3', '112:4']);
    await other.close();
  }, 120_000);
});

describe('a recording from a link', () => {
  const askFor = async (answer: { status: number; headers?: Record<string, string>; json?: unknown; body?: Buffer }) => {
    const context = await visitor(browser, inject('personalStudio'));
    const { page } = await open(context, '/video-creator');
    await page.getByText('My recording', { exact: true }).first().click();
    const sent: unknown[] = [];
    await page.route('**/api/audio/url', route => {
      sent.push(route.request().postDataJSON());
      return route.fulfill(answer);
    });
    await page.locator('#recitation-url').fill('https://www.youtube.com/watch?v=abc');
    await page.locator('#recitation-url').press('Enter');
    return { context, page, sent };
  };

  it('says why a link was refused, and keeps the link to try again', async () => {
    const { context, page, sent } = await askFor({ status: 502, json: { error: 'YouTube is asking this connection to confirm it is not a bot.' } });
    await page.getByRole('alert').filter({ hasText: 'not a bot' }).waitFor();
    expect(await page.locator('#recitation-url').inputValue()).toBe('https://www.youtube.com/watch?v=abc');
    expect(sent).toEqual([{ url: 'https://www.youtube.com/watch?v=abc' }]);
    await context.close();
  });

  it('takes what came back as it takes an upload, under its title', async () => {
    const silence = Buffer.alloc(44 + 16_000 * 2 * 3);
    silence.write('RIFF', 0); silence.writeUInt32LE(silence.length - 8, 4); silence.write('WAVEfmt ', 8);
    silence.writeUInt32LE(16, 16); silence.writeUInt16LE(1, 20); silence.writeUInt16LE(1, 22);
    silence.writeUInt32LE(16_000, 24); silence.writeUInt32LE(32_000, 28); silence.writeUInt16LE(2, 32); silence.writeUInt16LE(16, 34);
    silence.write('data', 36); silence.writeUInt32LE(silence.length - 44, 40);
    const { context, page } = await askFor({ status: 200, headers: { 'content-type': 'audio/mpeg', 'x-audio-name': encodeURIComponent('تلاوة.mp3') }, body: silence });
    await page.getByText('تلاوة.mp3').first().waitFor();
    await context.close();
  });
});
