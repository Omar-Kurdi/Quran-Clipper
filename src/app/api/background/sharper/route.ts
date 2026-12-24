import { NextRequest, NextResponse } from 'next/server';
import { pexelsMediaVideo, sharperVideoFile } from '@/lib/pexelsVideo';

/**
 * A sharper file of a Pexels background, for an export drawn above 1080p:
 * `?url=` the file in use, `&width=` and `&height=` the export's frame.
 * `{ url: null }` when there is none, or no way to ask: the export then keeps
 * the file it has.
 */
export async function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const current = pexelsMediaVideo(params.get('url') ?? '');
  const width = Number(params.get('width'));
  const height = Number(params.get('height'));
  if (!current || !(width > 0) || !(height > 0)) {
    return NextResponse.json({ error: 'Give a Pexels video file and a frame size.' }, { status: 400 });
  }
  const apiKey = process.env.PEXELS_API_KEY;
  if (!apiKey) return NextResponse.json({ url: null });
  try {
    const res = await fetch(`https://api.pexels.com/videos/videos/${current.id}`, {
      headers: { Authorization: apiKey, Accept: 'application/json' },
      next: { revalidate: 86400 },
      signal: AbortSignal.timeout(8000)
    });
    if (!res.ok) return NextResponse.json({ url: null });
    const data = await res.json();
    return NextResponse.json({ url: sharperVideoFile(data?.video_files || [], current, width, height) });
  } catch {
    return NextResponse.json({ url: null });
  }
}
