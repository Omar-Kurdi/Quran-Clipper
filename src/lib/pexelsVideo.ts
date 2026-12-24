/** What Pexels' API says about one rendition of a video. */
export type PexelsVideoFile = { link?: string; width?: number; height?: number; file_type?: string; size?: number };

/**
 * The rendition the studio plays: the largest whose long edge still fits 1080p,
 * falling back to the smallest on offer when everything is bigger. The preview
 * is 1080-class, so a 4K clip behind it costs frame rate and buys nothing; an
 * export drawn larger asks for a sharper one of its own (`sharperVideoFile`).
 */
const MAX_LONG_EDGE = 1920;

export function pickVideoFile(files: PexelsVideoFile[]): string | null {
  const usable = files
    .filter(file => typeof file.link === 'string' && file.file_type !== 'video/quicktime')
    .map(file => ({ link: file.link!, longEdge: Math.max(file.width || 0, file.height || 0) }))
    .sort((a, b) => a.longEdge - b.longEdge);
  if (usable.length === 0) return null;
  const withinBudget = usable.filter(file => file.longEdge > 0 && file.longEdge <= MAX_LONG_EDGE);
  return (withinBudget.length > 0 ? withinBudget[withinBudget.length - 1] : usable[0]).link;
}

/** The video's id and the frame its file name gives, from a Pexels media link; null for any other address. */
export function pexelsMediaVideo(url: string): { id: string; width: number; height: number } | null {
  const match = /^https:\/\/videos\.pexels\.com\/video-files\/(\d+)\/[^/?#]*_(\d+)_(\d+)_\d+fps\.mp4$/.exec(url);
  return match ? { id: match[1], width: Number(match[2]), height: Number(match[3]) } : null;
}

/** An export holds a whole clip in memory, twice over, and two clips at once across a cut. */
const MAX_SHARPER_BYTES = 120_000_000;
/** Past 4K, decoders start refusing. */
const MAX_SHARPER_EDGE = 4096;
/** How far two renditions' proportions may differ by rounding; more is another crop than the preview showed. */
const SAME_SHAPE = 0.01;

/**
 * A sharper rendition of the video `current` is a file of, for a frame of
 * `width` by `height`: the smallest that covers the frame, or the largest there
 * is. Null when none is larger than the one in use.
 */
export function sharperVideoFile(
  files: PexelsVideoFile[], current: { width: number; height: number }, width: number, height: number
): string | null {
  const shape = current.width / current.height;
  const larger = files
    .flatMap(file => (file.link && file.width && file.height && file.size && file.file_type === 'video/mp4'
      ? [{ link: file.link, width: file.width, height: file.height, size: file.size }]
      : []))
    .filter(file => file.width > current.width
      && Math.max(file.width, file.height) <= MAX_SHARPER_EDGE
      && file.size <= MAX_SHARPER_BYTES
      && Math.abs(file.width / file.height / shape - 1) <= SAME_SHAPE)
    .sort((a, b) => a.width - b.width);
  return (larger.find(file => file.width >= width && file.height >= height) ?? larger.at(-1))?.link ?? null;
}
