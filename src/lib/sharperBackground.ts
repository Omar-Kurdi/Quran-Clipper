import { pexelsMediaVideo } from './pexelsVideo';
import { openBackgroundClip, type BackgroundClip } from './videoFrames';

export type { BackgroundClip };

/** The long edge the studio's own backgrounds are picked for; a frame up to it gains nothing from more. */
const PREVIEW_LONG_EDGE = 1920;

async function sharperUrl(url: string, frame: { width: number; height: number }): Promise<string | null> {
  if (Math.max(frame.width, frame.height) <= PREVIEW_LONG_EDGE || !pexelsMediaVideo(url)) return null;
  const query = new URLSearchParams({ url, width: String(frame.width), height: String(frame.height) });
  try {
    const res = await fetch(`/api/background/sharper?${query}`, { signal: AbortSignal.timeout(10_000) });
    return res.ok ? (await res.json()).url ?? null : null;
  } catch {
    return null;
  }
}

/**
 * Opens a background for an export of this frame: a sharper file of the same
 * stock video where there is one, else the file the preview plays. A sharper
 * file that cannot be decoded in order is let go, since seeking it for every
 * frame would cost far more than it shows.
 */
export async function openExportBackground(
  url: string, frame: { width: number; height: number }, blurred: boolean
): Promise<BackgroundClip | null> {
  const sharper = blurred ? null : await sharperUrl(url, frame);
  const clip = sharper ? await openBackgroundClip(sharper).catch(() => null) : null;
  if (clip?.readsBy === 'decoder') return clip;
  clip?.close();
  return openBackgroundClip(url);
}
