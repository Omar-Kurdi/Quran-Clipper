/**
 * Fetching a link's audio on this computer's server, with yt-dlp (`urlAudio.ts`).
 *
 * yt-dlp is looked for as `YT_DLP`, then beside the aligner in its virtualenv
 * (`asr-service/requirements.txt` installs it there), then on the PATH.
 */

import { spawn } from 'node:child_process';
import { lookup } from 'node:dns/promises';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { executable, findFfmpeg, onPath } from './renderRunner';
import { fetchedName, isPrivateAddress, ytDlpArgs, ytDlpError } from './urlAudio';

/** Longer than any download should take: four hours of audio from a slow site. */
const DOWNLOAD_WAIT_MS = 20 * 60 * 1000;

export function findYtDlp(): string | null {
  const configured = process.env.YT_DLP;
  if (configured) return executable(configured) ? configured : null;
  for (const venv of ['asr-service/.venv/bin/yt-dlp', 'asr-service/.venv/Scripts/yt-dlp.exe']) {
    const file = path.resolve(process.cwd(), venv);
    if (executable(file)) return file;
  }
  return onPath(['yt-dlp', 'yt-dlp.exe']);
}

/** Whether the link's host is on this machine or its network; such a link is not fetched. */
export async function pointsInside(url: URL): Promise<boolean> {
  const host = url.hostname.replace(/^\[|\]$/g, '');
  try {
    const found = await lookup(host, { all: true, verbatim: true });
    return !found.length || found.some(each => isPrivateAddress(each.address));
  } catch {
    // A host that does not resolve here is not fetched either; yt-dlp would only fail on it.
    return true;
  }
}

export class UrlAudioError extends Error {}

/** The link's audio as an MP3, and the name to give it. Throws `UrlAudioError` with a sentence the studio can show. */
export async function fetchUrlAudio(ytDlp: string, url: URL): Promise<{ data: Buffer; name: string }> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qc-url-'));
  try {
    const { title } = await run(ytDlp, ytDlpArgs(url, dir, findFfmpeg(), process.execPath));
    const data = await readFile(path.join(dir, 'audio.mp3')).catch(() => null);
    // Filtered out without an error: too long, or a live stream.
    if (!data?.length) throw new UrlAudioError('No audio was saved: the recording is live, or longer than the studio takes.');
    return { data, name: fetchedName(title, url) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function run(command: string, args: string[]): Promise<{ title: string }> {
  return new Promise((resolve, reject) => {
    const proc = spawn(command, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    proc.stdout.on('data', (chunk: Buffer) => { out += chunk.toString(); });
    proc.stderr.on('data', (chunk: Buffer) => { err = (err + chunk.toString()).slice(-8000); });
    const timer = setTimeout(() => proc.kill('SIGKILL'), DOWNLOAD_WAIT_MS);
    proc.on('error', error => { clearTimeout(timer); reject(new UrlAudioError(`yt-dlp could not start: ${error.message}`)); });
    proc.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve({ title: out.trim().split('\n').pop() ?? '' });
      else reject(new UrlAudioError(code === null ? 'The download took too long and was stopped.' : ytDlpError(err)));
    });
  });
}
