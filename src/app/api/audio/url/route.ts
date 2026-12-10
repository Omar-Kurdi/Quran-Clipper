import { NextRequest, NextResponse } from 'next/server';
import { mediaUrl } from '@/lib/urlAudio';
import { UrlAudioError, fetchUrlAudio, findYtDlp, pointsInside } from '@/lib/urlAudioServer';
import { studioMode } from '@/lib/studioMode';
import { fromStudio } from '@/lib/youtubeVault';

/**
 * A recitation from a link (`urlAudio.ts`): POST `{ url }`, and the link's
 * audio back as an MP3, its title in `x-audio-name` (URI-encoded). Only the
 * sound is downloaded, whether the link is to a video or not.
 */
export async function POST(req: NextRequest) {
  // A public studio's server is not a downloader for visitors' links.
  if (studioMode() === 'public') {
    return NextResponse.json({ error: 'Fetching a recording from a link is not offered on this public studio.' }, { status: 403 });
  }
  // Only the studio's own page: another site cannot have this server download for it.
  if (!fromStudio(req)) return NextResponse.json({ error: 'Not from the studio.' }, { status: 403 });
  const body = await req.json().catch(() => null);
  const url = mediaUrl((body as { url?: unknown } | null)?.url);
  if (!url) return NextResponse.json({ error: 'That is not a web link (http or https).' }, { status: 400 });
  if (await pointsInside(url)) {
    return NextResponse.json({ error: 'That link points to this computer or its network, which is not fetched.' }, { status: 400 });
  }
  const ytDlp = findYtDlp();
  if (!ytDlp) {
    return NextResponse.json({ error: 'yt-dlp is not installed on this server. Run ./install.sh again, or install yt-dlp and set YT_DLP.' }, { status: 500 });
  }
  try {
    const { data, name } = await fetchUrlAudio(ytDlp, url);
    return new NextResponse(new Uint8Array(data), {
      headers: {
        'content-type': 'audio/mpeg',
        'content-length': String(data.length),
        'x-audio-name': encodeURIComponent(name),
        'cache-control': 'no-store',
      },
    });
  } catch (err) {
    const message = err instanceof UrlAudioError ? err.message : `Could not fetch that link: ${(err as Error).message}`;
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
