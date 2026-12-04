import { describe, it, expect } from 'vitest';
import {
  BACKGROUND_QUERIES, LENGTH_MARGIN_SEC, isScenery, MAX_SHORT_SEC, backgroundSeconds, builtInCandidates, chooseBackground, leastLength, sample, searchOrientation
} from './backgroundMatch';

const video = (seconds: number) => ({ url: `https://videos.example/${seconds}.mp4`, seconds });
const first = () => 0;
const last = () => 0.999;

describe('chooseBackground', () => {
  const pool = [10, 25, 33, 40, 41, 60, 120].map(video);

  it('picks among the nearest that are long enough, never a short one or a far longer one', () => {
    // A 30 s clip needs 32 s: 33, 40, 41 and 60 are the nearest four; 120 is not among them.
    expect(chooseBackground(pool, 30, first)?.seconds).toBe(33);
    expect(chooseBackground(pool, 30, last)?.seconds).toBe(60);
    const seen = new Set(Array.from({ length: 50 }, (_, i) => chooseBackground(pool, 30, () => i / 50)?.seconds));
    expect([...seen].sort((a, b) => a! - b!)).toEqual([33, 40, 41, 60]);
  });

  it('takes the longest, to loop, when none is long enough', () => {
    expect(chooseBackground(pool, 200, first)?.seconds).toBe(120);
  });

  it('chooses from fewer when fewer are long enough', () => {
    expect(chooseBackground(pool, 100, last)?.seconds).toBe(120);
  });

  it('counts a video twice offered once, and none for nothing', () => {
    expect(chooseBackground([video(40), video(40)], 30, last)?.seconds).toBe(40);
    expect(chooseBackground([], 30)).toBeNull();
  });

  it('asks for the margin beyond the clip, so a video as long as the clip is not chosen to loop', () => {
    expect(leastLength(30)).toBe(30 + LENGTH_MARGIN_SEC);
    expect(chooseBackground([video(30), video(90)], 30, first)?.seconds).toBe(90);
  });
});

describe('searchOrientation', () => {
  it('follows the frame', () => {
    expect(searchOrientation('9:16')).toBe('portrait');
    expect(searchOrientation('4:5')).toBe('portrait');
    expect(searchOrientation('16:9')).toBe('landscape');
    expect(searchOrientation('1:1')).toBe('square');
  });
});

describe('sample', () => {
  it('takes each at most once', () => {
    const picked = sample(BACKGROUND_QUERIES, 3, () => 0.5);
    expect(new Set(picked).size).toBe(3);
    expect(sample(['a'], 3)).toEqual(['a']);
  });
});

describe('builtInCandidates', () => {
  it('offers every built-in with its length', () => {
    const builtIns = builtInCandidates();
    expect(builtIns.length).toBe(11);
    expect(Math.max(...builtIns.map(c => c.seconds))).toBe(40.8);
  });
});

describe('backgroundSeconds', () => {
  // Reported: a whole surah drew the same background every time, the only one Pexels had that long.
  it('asks a tall or square frame for no more than a Short can run', () => {
    expect(backgroundSeconds(854, '9:16')).toBe(MAX_SHORT_SEC);
    expect(backgroundSeconds(854, '4:5')).toBe(MAX_SHORT_SEC);
    expect(backgroundSeconds(854, '1:1')).toBe(MAX_SHORT_SEC);
    expect(backgroundSeconds(45, '9:16')).toBe(45);
  });

  it('asks a wide frame for the whole length, as it can be exported whole', () => {
    expect(backgroundSeconds(854, '16:9')).toBe(854);
  });
});

describe('isScenery', () => {
  // Reported: a search for "stars" put a performer behind Al-Fatihah. Every result is now read before it is used.
  const page = (slug: string) => `https://www.pexels.com/video/${slug}-12345678/`;

  it('refuses anything that names a person, a body or a performance', () => {
    for (const slug of [
      'drag-queen-performing-on-stage', 'woman-in-black-dress-holding-a-glass-of-wine', 'a-singer-under-blue-lights',
      'man-walking-on-the-beach', 'silhouette-of-a-person-at-sunset', 'hands-against-the-night-sky', 'girl-dancing-in-the-rain',
      'couple-watching-the-stars', 'pilgrims-around-the-mosque', 'a-face-in-the-clouds',
      // Seen in live results for these themes: figures, riders, drivers, animals and book covers.
      'palm-trees-and-statues', 'starry-night-with-silhouetted-trees', 'atv-ride-across-desert-dunes-at-sunset',
      'camel-caravan-crossing-desert-dunes-at-sunset', 'suv-driving-through-sandy-desert-landscape',
      'a-fishing-boat-near-the-shore-at-sunset', 'the-cover-of-the-book-star-trails',
    ]) expect(isScenery(page(slug))).toBe(false);
  });

  it('refuses a result whose page says nothing of what it shows', () => {
    expect(isScenery('https://www.pexels.com/video/12345678/')).toBe(false);
    expect(isScenery(undefined)).toBe(false);
    expect(isScenery(page('blue-curtain-and-lights'))).toBe(false);
  });

  it('takes scenery that names no one', () => {
    for (const slug of [
      'aerial-view-of-mountains', 'timelapse-of-clouds-over-the-sea', 'milky-way-over-the-desert', 'mosque-at-night',
      'waterfall-in-a-green-forest', 'waves-crashing-on-rocks',
    ]) expect(isScenery(page(slug))).toBe(true);
  });

  it('words no theme so that it could be read as people', () => {
    expect(BACKGROUND_QUERIES).not.toContain('stars');
    for (const query of BACKGROUND_QUERIES) expect(query.split(' ').some(word => ['stars', 'star', 'models', 'queen'].includes(word))).toBe(false);
  });
});
