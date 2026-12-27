/**
 * A recitation fetched from a link -- YouTube, SoundCloud, or any page or file
 * yt-dlp can read -- rather than uploaded from disk.
 *
 * The server downloads only the audio (`/api/audio/url`), as an MP3, and the
 * browser takes that file the way it takes an upload, so nothing after it
 * knows the difference. A video's picture is never fetched.
 *
 * The rules here are pure, so they can be tested without yt-dlp or a network.
 */

import { isIP } from 'node:net';

/** Longer than this is refused before it is downloaded: four hours, past any recorded khatm session worth matching. */
export const MAX_URL_AUDIO_SEC = 4 * 60 * 60;
/** The most one download may write, in MB: four hours of the MP3 it is saved as is about 250 MB. */
export const MAX_URL_AUDIO_MB = 400;

/** The link as one the server will fetch: http(s), a host, no login in it; null for anything else. */
export function mediaUrl(raw: unknown): URL | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text || text.length > 2048) return null;
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (!url.hostname || url.username || url.password) return null;
  return url;
}

/**
 * Whether an address is on this machine or its private network: what a link
 * pasted into the studio must not make the server fetch.
 */
export function isPrivateAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, '').toLowerCase();
  const kind = isIP(ip);
  if (kind === 4) return privateV4(ip);
  if (kind !== 6) return true;
  // An IPv4 address written as IPv6 is that address.
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(ip);
  if (mapped) return privateV4(mapped[1]);
  if (ip === '::' || ip === '::1') return true;
  const first = parseInt(ip.split(':')[0] || '0', 16);
  // fc00::/7 unique local, fe80::/10 link-local.
  return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
}

function privateV4(ip: string): boolean {
  const [a, b] = ip.split('.').map(Number);
  return a === 0 || a === 10 || a === 127 || a >= 224
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 168);
}

/**
 * The arguments yt-dlp is run with: the best audio only, saved as
 * `dir/audio.mp3`, with the title printed once it is. `node` is the Node the
 * studio runs on, which YouTube's pages now need to be read (yt-dlp only looks
 * for deno itself).
 */
export function ytDlpArgs(url: URL, dir: string, ffmpeg: string | null, node: string | null = null): string[] {
  return [
    '--no-playlist',
    '--no-progress',
    '--no-warnings',
    '--restrict-filenames',
    // Audio only: a video's picture is never downloaded where the site serves sound apart from it.
    '-f', 'bestaudio/best',
    '-x', '--audio-format', 'mp3', '--audio-quality', '5',
    ...(ffmpeg ? ['--ffmpeg-location', ffmpeg] : []),
    ...(node ? ['--js-runtimes', `node:${node}`] : []),
    '--max-filesize', `${MAX_URL_AUDIO_MB}M`,
    // Not a live stream, which never ends, and nothing too long to match.
    '--match-filters', `!is_live & duration <=? ${MAX_URL_AUDIO_SEC}`,
    '-o', `${dir}/audio.%(ext)s`,
    '--no-simulate', '--print', 'after_move:%(title)s',
    '--',
    url.toString(),
  ];
}

/** A file name for what was fetched: its title, made safe, or the link's host when it has none. */
export function fetchedName(title: string | null | undefined, url: URL): string {
  const clean = (title ?? '')
    .replace(/[\u0000-\u001f<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return `${clean || url.hostname.replace(/^www\./, '')}.mp3`;
}

/** YouTube asking this connection to prove it is a person: every video is refused, and yt-dlp's own advice is for its command line. */
const BOT_CHECK = 'YouTube is asking this connection to confirm it is not a bot, so none of its videos can be fetched for now. '
  + 'Try again later, or upload the recording if you have it as a file.';

/** The last useful line of yt-dlp's complaint, as the studio shows it. */
export function ytDlpError(stderr: string): string {
  if (/confirm you.re not a bot/i.test(stderr)) return BOT_CHECK;
  const lines = stderr.split('\n').map(line => line.trim()).filter(Boolean);
  const error = [...lines].reverse().find(line => line.startsWith('ERROR:')) ?? lines[lines.length - 1] ?? '';
  return error.replace(/^ERROR:\s*/, '').slice(0, 300) || 'The link could not be read.';
}
