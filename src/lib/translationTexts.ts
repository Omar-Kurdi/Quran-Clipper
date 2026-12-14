/**
 * Translation text and the list of editions that still exist, server side.
 *
 * Shared by `/api/quran/translation`, which the studio asks when a language is
 * chosen, and by the content sync, which asks the same question on a schedule.
 * One implementation, so a sync cannot disagree with what the picker would
 * have fetched.
 */

import { quranApiJson } from './quranApi';
import { cleanHtml } from './quranCorpus';
import { localSurah, localEditions } from './localTranslations';
import { autoSpan, sliceText } from './translationSplit';

export interface ApiVerse {
  verse_key?: string;
  verse_number?: number;
  translations?: { resource_id?: number; text?: string }[];
  /** Asked for only where an edition's passages are shared out by it (`GROUPED_EDITION_IDS`). */
  text_uthmani?: string;
}

/** `{ "2:255": { "20": "…", "85": "…" } }` -- by verse key, then by edition id. */
export type TranslationTexts = Record<string, Record<string, string>>;

/**
 * Fills in any requested edition this machine holds a copy of.
 *
 * Applied after the upstream rather than instead of it, so an upstream that
 * carries the edition is preferred. Written from the *local* surah's own
 * length rather than from the response, because the response may hold no
 * verses at all -- an upstream asked only for an edition it does not serve
 * comes back empty, which is the case this exists for.
 */
function fillLocal(into: TranslationTexts, surah: number, start: number, end: number, ids: string[]): TranslationTexts {
  for (const id of ids) {
    const local = localSurah(id, surah) || [];
    for (let ayah = Math.max(1, start); ayah <= Math.min(end, local.length); ayah++) {
      const text = local[ayah - 1];
      const key = `${surah}:${ayah}`;
      if (text && !into[key]?.[id]) into[key] = { ...into[key], [id]: text };
    }
  }
  return into;
}

/**
 * Editions that explain some ayahs together in one passage: Tafsir
 * al-Muyassar, served as a translation. It has Al-Furqan 68-71 as one text,
 * given under 68 and again under 69 and not at all under 70 or 71. An ayah
 * with no text of its own is in the passage of the nearest one before it, as
 * `groupedTafsir` reads the tafsir itself, and an ayah giving the same text
 * again is in it too -- for these editions only: a translation missing an
 * ayah has not explained it with the one before.
 *
 * Each ayah of a passage is then given its own share of the text, not the
 * whole of it (`passageShares`), so a caption of 70 shows what is said of 70.
 */
export const GROUPED_EDITION_IDS: ReadonlySet<string> = new Set(['1014']);

/**
 * The share of a passage's text each of its ayahs takes: cut where the
 * passage's sentences break, nearest where each ayah's Arabic ends in the
 * whole -- the same choice of cut the studio makes between one ayah's
 * captions (`autoSpan`), with each ayah standing for one word. The whole text
 * for each when there is nothing to go by.
 */
export function passageShares(text: string, arabic: string[]): string[] {
  if (arabic.length < 2 || arabic.some(each => !each)) return arabic.map(() => text);
  return arabic.map((_, index) => {
    const span = autoSpan(text, arabic.map((each, at) => ({ arabic: each, excluded: at !== index })));
    return span ? sliceText(text, span) : text;
  });
}

/**
 * An upstream answer, reduced to the texts of ayahs `start`..`end` by verse
 * key and id. The whole chapter is read in order, so a passage begun before
 * `start`, or running past `end`, is shared out as a whole.
 */
export function textsFromResponse(list: ApiVerse[], start: number, end: number, ids: string[] = []): TranslationTexts {
  const grouped = ids.filter(id => GROUPED_EDITION_IDS.has(id));
  const ordered = [...list].sort((a, b) => (a.verse_number ?? 0) - (b.verse_number ?? 0));
  const all = ordered.map(verse => {
    const texts: Record<string, string> = {};
    for (const translation of verse.translations || []) {
      const text = typeof translation?.resource_id === 'number' ? cleanHtml(translation.text || '') : '';
      if (text) texts[String(translation.resource_id)] = text;
    }
    return texts;
  });
  for (const id of grouped) {
    // Runs of ayahs in one passage: each starts where a text differs from the one before.
    let from = 0;
    for (let at = 1; at <= ordered.length; at++) {
      if (at < ordered.length && (!all[at][id] || all[at][id] === all[from][id])) continue;
      const text = all[from][id];
      if (text && at - from > 1) {
        const shares = passageShares(text, ordered.slice(from, at).map(verse => verse.text_uthmani || ''));
        shares.forEach((share, offset) => { all[from + offset][id] = share; });
      }
      from = at;
    }
  }
  const verses: TranslationTexts = {};
  ordered.forEach((verse, index) => {
    const number = verse.verse_number ?? 0;
    if (!verse.verse_key || number < start || number > end) return;
    if (Object.keys(all[index]).length) verses[verse.verse_key] = all[index];
  });
  return verses;
}

/**
 * The text of `ids` for ayahs `start`..`end` of one surah, or null when the
 * upstream could not answer and nothing was held locally either.
 *
 * An id the upstream no longer serves simply does not come back; the caller
 * decides what that means.
 */
export async function fetchTranslationTexts(
  surah: number,
  start: number,
  end: number,
  ids: string[]
): Promise<TranslationTexts | null> {
  // Through `quranApiJson` with an acceptance test, not a bare fetch. The
  // Quran Foundation's pre-live sandbox answers 200 for chapters it holds
  // without carrying the translation asked for, which read as "the extra
  // translation is broken for Al-Fatihah" rather than as an upstream that
  // should have been passed over. An answer without a single requested id is
  // not an answer.
  const requested = new Set(ids);
  const { data } = await quranApiJson<{ verses?: ApiVerse[] }>(
    `/verses/by_chapter/${surah}?translations=${ids.join(',')}&fields=${ids.some(id => GROUPED_EDITION_IDS.has(id)) ? 'verse_key,text_uthmani' : 'verse_key'}&per_page=300`,
    { next: { revalidate: 86400 } },
    body =>
      (body.verses || []).some(verse =>
        (verse.translations || []).some(entry => entry?.text && requested.has(String(entry.resource_id)))
      )
  );

  // A failed upstream still leaves a local edition answerable, which is the
  // difference between a caption in one language and no caption at all.
  if (!data) {
    const local = fillLocal({}, surah, start, end, ids);
    return Object.keys(local).length ? local : null;
  }
  const list = Array.isArray(data.verses) ? data.verses : [];
  return fillLocal(textsFromResponse(list, start, end, ids), surah, start, end, ids);
}

/**
 * Every edition id still served anywhere this studio reads from, or null when
 * neither upstream could be asked.
 *
 * The union of the configured upstream, the open API and this machine's own
 * editions -- deliberately generous, because what it decides is deletion. The
 * Foundation's pre-live sandbox lists fourteen editions; reading its list
 * alone would "delete" every other translation from every saved project.
 * An id is gone only when nobody serves it.
 */
export async function availableTranslationIds(): Promise<Set<string> | null> {
  type Catalogue = { translations?: { id?: number }[] };
  const idsOf = (body: Catalogue | null) =>
    (body?.translations || []).map(item => item?.id).filter((id): id is number => typeof id === 'number').map(String);

  const [configured, open] = await Promise.all([
    quranApiJson<Catalogue>('/resources/translations', { next: { revalidate: 86400 } })
      .then(result => result.data)
      .catch(() => null),
    // A fixed address, spelled out: this is the open API specifically, whichever
    // upstream is configured.
    fetch('https://api.quran.com/api/v4/resources/translations', { next: { revalidate: 86400 } } as RequestInit)
      .then(res => (res.ok ? (res.json() as Promise<Catalogue>) : null))
      .catch(() => null)
  ]);
  if (!configured && !open) return null;

  const ids = new Set<string>([...idsOf(configured), ...idsOf(open)]);
  // An empty list is an upstream fault, not a world with no translations in it.
  if (!ids.size) return null;
  for (const edition of localEditions()) ids.add(edition.id);
  return ids;
}
