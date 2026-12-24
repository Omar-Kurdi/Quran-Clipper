/**
 * Where things sit on the frame.
 *
 * `paintFrame` used to carry one arrangement as literals: the badge at 12% of
 * the height, the card from 23% to 75%, the waveform at 88%. A layout is that
 * arrangement as a value, so the frame can be arranged more than one way and
 * the preview, the offline encoder and the render check all read the same
 * positions.
 *
 * Everything is a fraction of the frame, so a layout holds at every aspect
 * ratio. The text inside a box is still sized by the shrink-to-fit search, so
 * a small box gets smaller type rather than text off the frame.
 */

export type FrameLayoutId = 'card' | 'open' | 'split';

export const FRAME_LAYOUTS: FrameLayoutId[] = ['card', 'open', 'split'];

export const DEFAULT_FRAME_LAYOUT: FrameLayoutId = 'card';

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FrameLayout {
  id: FrameLayoutId;
  /** The box the Arabic is fitted into -- and the translation too, unless `translation` is set. */
  text: Box;
  /** A second box for the translation, when the layout separates the two. */
  translation: Box | null;
  /** Whether the boxes get a card behind them; `open` sets the text on the picture. */
  drawsCard: boolean;
  /** Top edge of the surah badge. */
  badgeY: number;
  /** Centre line of the waveform bars. */
  waveY: number;
  /** Room between a box's side and the text in it. */
  textInset: number;
  /** Where the corner tag goes, on a frame whose corners an app covers; null leaves it its own margin. */
  corner: { top: number; left: number; right: number } | null;
}

/** A layout's boxes as fractions of the frame: [x, y, width, height]. */
type Fractions = [number, number, number, number];

interface Shape {
  text: Fractions;
  translation?: Fractions;
  drawsCard: boolean;
  badgeY: number;
  waveY: number;
}

const SHAPES: Record<FrameLayoutId, Shape> = {
  // Today's arrangement, to the pixel: every project saved before layouts
  // existed has none, and must render exactly as it did.
  card: { text: [0.08, 0.23, 0.84, 0.52], drawsCard: true, badgeY: 0.12, waveY: 0.88 },
  // No card at all: a larger box, and the text carries itself on its shadow.
  open: { text: [0.06, 0.2, 0.88, 0.62], drawsCard: false, badgeY: 0.08, waveY: 0.9 },
  // The Arabic and the translation in blocks of their own, the same size, with
  // the ayah number in the gap between them.
  split: {
    text: [0.08, 0.17, 0.84, 0.325],
    translation: [0.08, 0.535, 0.84, 0.325],
    drawsCard: true,
    badgeY: 0.07,
    waveY: 0.92,
  },
};

/**
 * The same arrangements for a 9:16 frame, which every feed that takes one
 * covers in part: its header across the top, its title along the bottom, its
 * buttons down the right (`FEED_MARGINS` in `frame.ts`). One file is posted to
 * several of them, so these keep clear of all at once, whichever is chosen.
 */
const FEED_SHAPES: Record<FrameLayoutId, Shape> = {
  card: { text: [0.08, 0.23, 0.84, 0.47], drawsCard: true, badgeY: 0.135, waveY: 0.718 },
  open: { text: [0.06, 0.23, 0.88, 0.47], drawsCard: false, badgeY: 0.135, waveY: 0.718 },
  split: {
    text: [0.08, 0.235, 0.84, 0.215],
    translation: [0.08, 0.485, 0.84, 0.215],
    drawsCard: true,
    badgeY: 0.135,
    waveY: 0.718,
  },
};

/** What a 9:16 frame keeps its text and marks between, as fractions of it. The text is kept
    as far from the left as the buttons need on the right, so it stays centred. */
const FEED_CLEAR = { side: 1 / 6, left: 0.07, cornerTop: 0.12, markTop: 0.128, markBottom: 0.74 };

/** Whether a frame is the tall one the vertical feeds draw their buttons over. */
export const isFeedFrame = (width: number, height: number) => height / width > 1.7;

const toBox = ([x, y, w, h]: Fractions, width: number, height: number): Box =>
  ({ x: width * x, y: height * y, width: width * w, height: height * h });

/**
 * A stored value as a layout, with anything unknown read as today's card --
 * including the lower third and top layouts, which were removed.
 */
export function asFrameLayout(value: unknown): FrameLayoutId {
  return FRAME_LAYOUTS.includes(value as FrameLayoutId) ? (value as FrameLayoutId) : DEFAULT_FRAME_LAYOUT;
}

export function frameLayout(id: unknown, width: number, height: number, underArabic = true): FrameLayout {
  return arrange(SHAPES, id, width, height, underArabic);
}

/** The arrangement on a 9:16 frame, clear of what the apps draw over it. */
export function feedLayout(id: unknown, width: number, height: number, underArabic = true): FrameLayout {
  const layout = arrange(FEED_SHAPES, id, width, height, underArabic);
  return {
    ...layout,
    textInset: width * FEED_CLEAR.side - layout.text.x,
    corner: { top: height * FEED_CLEAR.cornerTop, left: width * FEED_CLEAR.left, right: width * (1 - FEED_CLEAR.side) },
  };
}

/** The arrangement a frame of this shape is drawn with. */
export const layoutFor = (id: unknown, width: number, height: number, underArabic = true): FrameLayout =>
  (isFeedFrame(width, height) ? feedLayout : frameLayout)(id, width, height, underArabic);

/** Where the watermark's text is anchored: its baseline, and the side it runs from. */
export function watermarkSpot(position: string, width: number, height: number): { x: number; y: number; align: 'left' | 'right' } {
  const top = position.startsWith('top');
  const align = position.endsWith('left') ? 'left' : 'right';
  if (isFeedFrame(width, height)) {
    return {
      x: width * (align === 'left' ? FEED_CLEAR.left : 1 - FEED_CLEAR.side),
      y: height * (top ? FEED_CLEAR.markTop : FEED_CLEAR.markBottom),
      align,
    };
  }
  return { x: align === 'left' ? 40 : width - 40, y: top ? 50 : height - 40, align };
}

function arrange(shapes: Record<FrameLayoutId, Shape>, id: unknown, width: number, height: number, underArabic: boolean): FrameLayout {
  const layout = asFrameLayout(id);
  // Nothing to show under the Arabic -- translations off, no tafsir -- and the
  // split's second card would be drawn empty: it is one card, centred, instead.
  const shape = !underArabic && shapes[layout].translation ? shapes.card : shapes[layout];
  return {
    id: layout,
    text: toBox(shape.text, width, height),
    translation: shape.translation ? toBox(shape.translation, width, height) : null,
    drawsCard: shape.drawsCard,
    badgeY: height * shape.badgeY,
    waveY: height * shape.waveY,
    textInset: 40,
    corner: null,
  };
}

/**
 * Where a block of `contentHeight` starts inside `box`: centred, but never
 * closer to the top edge than `padding`.
 */
export function blockTop(box: Box, contentHeight: number, padding: number): number {
  return box.y + Math.max(padding, (box.height - contentHeight) / 2);
}

/**
 * Whether the text fits its boxes.
 *
 * One box takes the whole stack. Two boxes take the Arabic (with the numeral
 * and divider under it) and the translation separately, each against its own
 * room -- a long translation shrinks the type because *its* box is full, not
 * because the two together would overflow a card that is not there.
 */
export function textFits(
  layout: FrameLayout,
  heights: { arabic: number; belowArabic: number; translation: number },
  padding: number
): boolean {
  if (!layout.translation) {
    return heights.arabic + heights.translation <= layout.text.height - padding * 2 - heights.belowArabic;
  }
  const halves = splitFits(layout, heights, padding);
  return halves.arabic && halves.translation;
}

/**
 * Whether each half of a split layout fits its own box, separately -- so each
 * can be sized on its own, and making one smaller never makes the other larger.
 * Both true for a layout with one box, which `textFits` answers instead.
 */
export function splitFits(
  layout: FrameLayout,
  heights: { arabic: number; belowArabic: number; translation: number },
  padding: number
): { arabic: boolean; translation: boolean } {
  if (!layout.translation) return { arabic: true, translation: true };
  return {
    arabic: heights.arabic + heights.belowArabic <= layout.text.height - padding * 2,
    translation: heights.translation <= layout.translation.height - padding * 2,
  };
}
