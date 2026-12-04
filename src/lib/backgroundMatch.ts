/**
 * A background chosen for a matched clip: one video, about as long as the clip.
 *
 * A match gives the clip a look (a style preset, at random) and a background
 * long enough to play once under it, so one video plays rather than a short
 * one looping, without a two-minute video picked for thirty seconds. Of the
 * videos at least as long as the clip, the `NEAREST` closest in length, and one
 * of them at random; none long enough, the longest there is, looped.
 *
 * The built-in backgrounds are all short (6.5 to 40.8 s), so they come from a
 * Pexels search (`/api/background/match`), which can ask for a least length;
 * the built-ins are what is left when Pexels cannot be asked.
 */

import { BACKGROUND_VIDEOS } from './quranData';

export interface BackgroundCandidate {
  url: string;
  /** Its length in whole seconds, as Pexels gives it. */
  seconds: number;
  /** Who made it, for the studio to say. */
  credit?: string;
}

/** How many of the closest in length the one is chosen from. */
export const NEAREST = 4;

/**
 * Asked of a background beyond the clip's own length. Pexels rounds its
 * lengths, and the loop leaves out up to 1.5 s of black at either end
 * (`clipLoop`), so a video given as exactly the clip's length can still loop.
 */
export const LENGTH_MARGIN_SEC = 2;

/**
 * What is searched for: calm footage of places and skies, worded so a search
 * cannot read it as people. A few are asked each time, so a run of matches
 * does not draw from one theme. "stars" once found a performer for Al-Fatihah:
 * a word with another meaning is never a theme, and every result is still held
 * to `isScenery`, as wording narrows a search but does not filter it.
 */
export const BACKGROUND_QUERIES = [
  'clouds timelapse', 'night sky timelapse', 'milky way galaxy', 'ocean waves aerial', 'mountain landscape aerial',
  'desert sand dunes', 'forest aerial drone', 'waterfall nature', 'sunset sky clouds', 'mosque exterior architecture'
];

/**
 * Words in a Pexels page name that say a person is in it -- or a body, a face,
 * a performance -- which no background behind the Quran may show.
 */
const PEOPLE_WORDS = new Set([
  'woman', 'women', 'man', 'men', 'girl', 'girls', 'boy', 'boys', 'person', 'people', 'persons', 'lady', 'ladies',
  'guy', 'guys', 'child', 'children', 'kid', 'kids', 'baby', 'babies', 'teen', 'teenager', 'teenagers', 'human', 'humans',
  'female', 'male', 'she', 'her', 'he', 'his', 'him', 'they', 'mother', 'father', 'son', 'daughter', 'wife', 'husband',
  'bride', 'groom', 'couple', 'family', 'friend', 'friends', 'crowd', 'crowds', 'tourist', 'tourists', 'pilgrim', 'pilgrims',
  'worker', 'workers', 'student', 'students', 'businessman', 'businesswoman', 'model', 'models', 'actor', 'actress',
  'singer', 'singers', 'singing', 'sings', 'sing', 'dancer', 'dancers', 'dancing', 'dance', 'dances', 'performer',
  'performers', 'performing', 'performance', 'drag', 'queen', 'king', 'diva', 'celebrity', 'musician', 'band', 'concert',
  'stage', 'dj', 'microphone', 'guitar', 'piano', 'drummer', 'party', 'club', 'nightclub', 'wedding',
  'face', 'faces', 'portrait', 'selfie', 'body', 'bodies', 'hand', 'hands', 'finger', 'fingers', 'arm', 'arms', 'leg',
  'legs', 'foot', 'feet', 'hair', 'lips', 'eye', 'eyes', 'skin', 'silhouette', 'silhouettes', 'shadow',
  'dress', 'dresses', 'fashion', 'makeup', 'bikini', 'swimsuit', 'lingerie', 'nude', 'naked', 'sexy', 'kiss', 'kissing',
  'wine', 'beer', 'cocktail', 'alcohol', 'drinking', 'smoking', 'cigarette',
  'hiker', 'hiking', 'surfer', 'surfing', 'swimmer', 'swimming', 'runner', 'running', 'walking', 'walks', 'yoga',
  'fitness', 'workout', 'sitting', 'standing', 'lying', 'posing', 'praying', 'prayer', 'worshipper', 'worshippers',
  // Figures, and what someone is riding or driving.
  'statue', 'statues', 'sculpture', 'sculptures', 'mannequin', 'doll', 'figure', 'figures', 'silhouetted',
  'adventure', 'adventurer', 'ride', 'rides', 'riding', 'rider', 'riders', 'driving', 'driver', 'atv', 'sandboarding',
  'fishing', 'fisherman', 'fishermen', 'camping', 'camper', 'climber', 'climbing', 'skier', 'skiing', 'cyclist',
  'biker', 'kayak', 'kayaking', 'sailor', 'traveler', 'traveller', 'travelers', 'market', 'festival', 'player', 'players',
  'car', 'cars', 'suv', 'truck', 'tractor', 'traffic', 'vehicle', 'vehicles', 'motorcycle', 'bicycle', 'bike',
  // Animals have faces too.
  'animal', 'animals', 'camel', 'camels', 'caravan', 'horse', 'horses', 'dog', 'dogs', 'cat', 'cats', 'cow', 'cows',
  'sheep', 'goat', 'goats', 'deer', 'bird', 'birds', 'eagle', 'fish', 'whale', 'dolphin', 'dolphins', 'monkey', 'lion',
  // Words or pictures over the footage: a book's cover, a sign, a poster.
  'book', 'cover', 'title', 'caption', 'poster', 'text', 'logo', 'sign', 'signs', 'flag', 'advertisement', 'billboard',
  'phone', 'screen', 'laptop', 'computer', 'television', 'tv',
]);

/** Words that say what a background is meant to show: a page name with none of them is not taken on trust. */
const SCENERY_WORDS = new Set([
  'sky', 'skies', 'cloud', 'clouds', 'cloudy', 'night', 'star', 'starry', 'galaxy', 'milky', 'way', 'moon', 'moonlight',
  'sunset', 'sunrise', 'sun', 'dusk', 'dawn', 'horizon', 'timelapse', 'aerial', 'drone', 'landscape', 'nature', 'scenery',
  'ocean', 'sea', 'wave', 'waves', 'beach', 'shore', 'coast', 'water', 'lake', 'river', 'waterfall', 'waterfalls',
  'mountain', 'mountains', 'hill', 'hills', 'valley', 'canyon', 'cliff', 'cliffs', 'rock', 'rocks', 'desert', 'dune',
  'dunes', 'sand', 'forest', 'forests', 'tree', 'trees', 'woods', 'jungle', 'field', 'fields', 'meadow', 'grass',
  'snow', 'snowy', 'rain', 'fog', 'foggy', 'mist', 'misty', 'mosque', 'mosques', 'minaret', 'minarets', 'dome', 'domes',
  'architecture', 'building', 'city', 'cityscape', 'skyline',
]);

/**
 * Whether a Pexels result may be a background, read from its page name
 * (`https://www.pexels.com/video/aerial-view-of-mountains-1234567/`): it must
 * say it shows scenery and must not mention a person, a body or a performance.
 * A result with no name at all is not taken on trust either.
 */
export function isScenery(pageUrl: string | undefined): boolean {
  const slug = /\/video\/([^/]+)\/?$/.exec(pageUrl ?? '')?.[1] ?? '';
  const words = slug.toLowerCase().split('-').filter(word => /^[a-z]+$/.test(word));
  if (!words.length) return false;
  if (words.some(word => PEOPLE_WORDS.has(word))) return false;
  return words.some(word => SCENERY_WORDS.has(word));
}

/** The longest a Short, a Reel or a TikTok made here runs: what a tall or square frame is ever exported at, at once. */
export const MAX_SHORT_SEC = 180;

/**
 * How long a background is wanted for: what one video made in this frame can
 * run. A tall or square frame makes Shorts, three minutes at most however
 * long the recording, so a whole surah no longer asks for a fifteen-minute
 * video -- which Pexels hardly has, leaving the same longest one every time.
 * A wide frame can be exported whole, so it asks for all of it.
 */
export function backgroundSeconds(seconds: number, aspectRatio: string): number {
  return searchOrientation(aspectRatio) === 'landscape' ? seconds : Math.min(seconds, MAX_SHORT_SEC);
}

/** The least length to ask for: the clip and the margin, in Pexels' whole seconds. */
export function leastLength(clipSeconds: number): number {
  return Math.ceil(Math.max(0, clipSeconds) + LENGTH_MARGIN_SEC);
}

/** Pexels' orientation for a frame shape. */
export function searchOrientation(aspectRatio: string): 'portrait' | 'landscape' | 'square' {
  if (aspectRatio === '16:9') return 'landscape';
  if (aspectRatio === '1:1') return 'square';
  return 'portrait';
}

/**
 * The background for a clip of `clipSeconds`: one of the `NEAREST` long enough
 * that are closest to it in length, or, none long enough, the longest. Null
 * for no candidates at all.
 */
export function chooseBackground(
  candidates: BackgroundCandidate[], clipSeconds: number, random: () => number = Math.random
): BackgroundCandidate | null {
  const unique = [...new Map(candidates.filter(c => c.url && c.seconds > 0).map(c => [c.url, c])).values()];
  const need = leastLength(clipSeconds);
  const longEnough = unique.filter(c => c.seconds >= need).sort((a, b) => a.seconds - b.seconds);
  const pool = longEnough.length ? longEnough.slice(0, NEAREST) : unique.sort((a, b) => b.seconds - a.seconds).slice(0, 1);
  return pool.length ? pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))] : null;
}

/** `count` of `items` at random, each at most once. */
export function sample<T>(items: readonly T[], count: number, random: () => number = Math.random): T[] {
  const left = [...items];
  const out: T[] = [];
  while (out.length < count && left.length) out.push(left.splice(Math.floor(random() * left.length), 1)[0]);
  return out;
}

/** The built-in backgrounds' lengths, measured with ffprobe on 2026-11-09: what is chosen from when Pexels cannot be asked. */
const BUILT_IN_SECONDS: Record<string, number> = {
  'mosque-moon': 15.2, 'starry-sky': 10.4, 'aerial-mosque': 18.9, 'milky-way': 10.0, 'clouds-night': 40.8,
  'prophet-mosque': 10.7, 'minaret-moonlit': 11.0, 'aerial-mosque-night': 17.2, 'urban-mosque-night': 12.1,
  'kaaba-pilgrims': 6.5, 'kaaba-daylight': 13.2,
};

export function builtInCandidates(): BackgroundCandidate[] {
  return BACKGROUND_VIDEOS.filter(video => BUILT_IN_SECONDS[video.id]).map(video => ({ url: video.url, seconds: BUILT_IN_SECONDS[video.id] }));
}
