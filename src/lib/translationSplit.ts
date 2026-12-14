/**
 * The English of the part of an ayah a caption shows, cut from the published
 * translation and never written.
 *
 * A caption over half an ayah used to carry the whole ayah's translation, and
 * the way to fix that was to retype the line by hand. Every hand split made in
 * the studio turned out to be the same thing: an unchanged run of the
 * published text, cut where the Arabic was cut. So the studio makes that cut
 * itself, and the text box is gone -- what is on screen is always a slice of
 * the translator's own sentence, and moving where it is cut is the only
 * control.
 *
 * Where to cut: the caption's first and last Arabic words are placed in the
 * English by their share of the ayah's letters, and each is moved to the
 * nearest place the sentence breaks -- after a full stop, a comma or a dash,
 * before "and", "who", "that" -- with a stronger break allowed to sit further
 * away. A boundary between two captions is computed the same way from either
 * side, so the parts of an ayah meet exactly, and a repeated phrase is cut the
 * same way both times it is heard.
 *
 * Positions are counted in pieces of the text (`piecesOf`), not characters,
 * so a stored cut means the same place for the same text.
 */

/**
 * The editions the studio splits: English prose translations, and Tafsir
 * al-Muyassar served as a translation (1014), whose Arabic is cut the same
 * way at its own commas and full stops.
 *
 * Fixed here rather than read from the catalogue, which loads only when the
 * picker opens -- the canvas draws before that, and an export must draw the
 * same thing whenever it runs. The Transliteration (57) is listed as English
 * by quran.com but is not a translation, and is left whole. 131, the Clear
 * Quran, is served from this machine's own copy where it is installed.
 */
export const SPLIT_TRANSLATION_IDS: ReadonlySet<string> = new Set([
  '20', // Saheeh International
  '131', // Dr. Mustafa Khattab, the Clear Quran
  '85', // M.A.S. Abdel Haleem
  '84', // T. Usmani
  '95', // A. Maududi
  '19', // M. Pickthall
  '22', // A. Yusuf Ali
  '203', // Al-Hilali & Khan
  '1014' // Tafsir Al-Muyassar, Arabic
]);

export const splitsTranslation = (id: string): boolean => SPLIT_TRANSLATION_IDS.has(id);

/** A run of pieces, `[from, to)`. */
export type Span = [number, number];

const normal = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Harakat, Quranic marks and the tatweel: what does not make an Arabic word longer to say. */
const MARKS = /[ؐ-ًؚ-ٰٟۖ-ۭـ\s]/g;
const weight = (arabic: string | undefined) => Math.max(1, (arabic || '').replace(MARKS, '').length);

/** Words a clause starts on, where a cut before them reads as a pause. */
const CLAUSE_WORDS = new Set([
  'and', 'so', 'but', 'then', 'or', 'that', 'who', 'which', 'while', 'when', 'if', 'until',
  'for', 'indeed', 'surely', 'as', 'unless', 'except', 'whoever', 'those', 'saying'
]);

/**
 * Where a piece may start: 0, each word, and just after a dash joining two
 * words ("Day—for"). Ends with the text's length, so piece `i` is
 * `text.slice(starts[i], starts[i + 1])`.
 */
function starts(text: string): number[] {
  const out = new Set<number>([0, text.length]);
  for (const match of text.matchAll(/ (?=\S)/g)) out.add(match.index + 1);
  for (const match of text.matchAll(/(?<=\S)[—–](?=\S)/g)) out.add(match.index + 1);
  return [...out].sort((a, b) => a - b);
}

/** The pieces of a translation: what a span counts. */
export function piecesOf(text: string): number {
  return starts(normal(text)).length - 1;
}

/** How weak a break at `at` is: 0 after a sentence, 4 inside a clause. */
function breakCost(text: string, at: number): number {
  const before = text.slice(0, at).trimEnd();
  const last = before.slice(-1);
  const next = text.slice(at);
  const word = next.split(' ')[0].replace(/^[^\p{L}]+/u, '').toLowerCase();
  if (/[.;:!?؛؟۔]/.test(last) || (/["”’»]/.test(last) && /[.;:!?؛؟۔]/.test(before.slice(-2, -1)))) return 0;
  if (last === ',' || last === '،' || /[—–-]/.test(last) || /^[—–]/.test(next)) return 1;
  if (/^["“(«]/.test(next)) return 1.5;
  if (CLAUSE_WORDS.has(word)) return 2;
  return 4;
}

/**
 * How much a weaker break costs against distance from where the Arabic falls.
 * Fitted against hand splits made in the studio: it put 67 of 77 of their cut
 * points on the same word.
 */
const BREAK_WEIGHT = 0.05;

/**
 * The piece the English should be cut at, for a cut before Arabic word `word`
 * of `words`. 0 and the last piece for the ayah's own ends.
 */
function cutAt(text: string, places: number[], words: { arabic?: string }[], word: number): number {
  const last = places.length - 1;
  if (word <= 0) return 0;
  if (word >= words.length) return last;
  const total = words.reduce((sum, w) => sum + weight(w.arabic), 0);
  const before = words.slice(0, word).reduce((sum, w) => sum + weight(w.arabic), 0);
  const target = (before / total) * text.length;
  let best = 1;
  let bestCost = Infinity;
  for (let piece = 1; piece < last; piece++) {
    const cost = Math.abs(places[piece] - target) / text.length + BREAK_WEIGHT * breakCost(text, places[piece]);
    if (cost < bestCost) {
      bestCost = cost;
      best = piece;
    }
  }
  return best;
}

/**
 * The span of `text` a caption showing the unexcluded `words` takes, or null
 * when it shows the whole ayah -- every word, or none to go by.
 */
export function autoSpan(text: string, words: { arabic?: string; excluded?: boolean }[] | undefined): Span | null {
  const list = words || [];
  const first = list.findIndex(word => !word.excluded);
  if (first < 0) return null;
  let end = list.length;
  while (end > 0 && list[end - 1].excluded) end--;
  if (first === 0 && end === list.length) return null;
  const base = normal(text);
  const places = starts(base);
  if (places.length < 3) return null;
  let from = cutAt(base, places, list, first);
  let to = cutAt(base, places, list, end);
  // Two cuts on the one break would leave the caption nothing: give it the
  // piece the cut fell on rather than an empty line.
  if (to <= from) {
    if (to < places.length - 1) to = from + 1;
    else from = to - 1;
  }
  return [from, to];
}

/** A span kept inside the text, never empty. Null when the text has nothing to cut. */
export function clampSpan(text: string, span: Span): Span | null {
  const count = piecesOf(text);
  if (count < 1) return null;
  const from = Math.min(Math.max(0, Math.round(span[0])), count - 1);
  const to = Math.min(Math.max(from + 1, Math.round(span[1])), count);
  return [from, to];
}

/** The text of a span. */
export function sliceText(text: string, span: Span): string {
  const base = normal(text);
  const places = starts(base);
  const kept = clampSpan(base, span);
  return kept ? base.slice(places[kept[0]], places[kept[1]]).trim() : '';
}

/** Whether a span reaches the end of the ayah's text, where its number goes. */
export const spanEndsText = (text: string, span: Span): boolean => span[1] >= piecesOf(text);

/**
 * The span a line of text is, when it is an unchanged run of `text` that
 * starts and ends where pieces do; null when it is anything else.
 *
 * What lets the hand splits made before the text box went keep showing: each
 * of them is such a run. A line that is not one -- reworded, or another
 * translation's words -- is not the translator's text and is not shown.
 */
export function spanOfLine(text: string, line: string): Span | null {
  const base = normal(text);
  // The ayah's number, which a hand-edited line may have carried at its end.
  const wanted = normal(line).replace(/\s*\(\d+\)$/, '');
  if (!base || !wanted) return null;
  const places = starts(base);
  for (let from = 0; from < places.length - 1; from++) {
    if (!base.startsWith(wanted, places[from])) continue;
    const end = places[from] + wanted.length;
    const to = places.findIndex((place, index) => index > from && base.slice(places[from], place).trim() === wanted && place >= end);
    if (to > from) return [from, to];
  }
  return null;
}
