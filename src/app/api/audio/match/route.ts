import { NextRequest, NextResponse } from 'next/server';
import { sidecarStatus } from '@/lib/sidecarHealth';
import { SURAHS_LIST } from '@/lib/quranData';
import { runGeminiMatch } from '@/lib/geminiMatcher';
import { AlignRequestError, runForcedAlignMatch, screenBreaksFrom } from '@/lib/forcedAligner';
import {
  fetchVersesByDetectedSegments,
  enforceTimelineOrder,
  reachClipEnds,
  getPrimaryTimelineSummary,
  estimateDurationFromSegments
} from '@/lib/matchTimeline';
import type { MatchResult } from '@/lib/matchTypes';
import type { VerseData } from '@/lib/quranData';
import { publishedPassage } from '@/lib/publishedTiming';
import { timedFromPublished } from '@/lib/publishedPhrases';
import { alignerAudioUrl, publicAudioUrlAllowed } from '@/lib/alignerAudio';
import { studioMode } from '@/lib/studioMode';
import { openingVerses, passageAfterOpenings } from '@/lib/openings';
import { getVerseByKey } from '@/lib/quranCorpus';
import { cutUploadWindow, MAX_UPLOAD_WINDOW_SEC } from '@/lib/uploadWindow';
import { shiftTimeline } from '@/lib/verseEdits';
import { findFfmpeg } from '@/lib/renderRunner';
import { PHONEME_PROVIDERS, asLab, isPhonemeProvider, labStages, phonemeTrialOffered, type PhonemeProvider } from '@/lib/phonemeTrial';
import { matchQueue, ticketFrom, visitorFrom, QueueFullError, VisitorBusyError, AbandonedError } from '@/lib/matchQueue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * `align` force-aligns the known text against the audio locally and is the
 * accurate path -- it cannot drop or garble a word. `gemini` is the zero-setup
 * cloud option, at the cost of estimated rather than measured timing. `qul`
 * is `align` with range detection consulting QUL's morphology and
 * mutashabihat -- a separate option so the two can be compared on the same
 * recording. See docs/ALIGNMENT.md.
 */
type Provider = 'gemini' | 'align' | 'qul' | PhonemeProvider;

const PROVIDERS: Provider[] = ['gemini', 'align', 'qul', ...PHONEME_PROVIDERS];

/** The longest stretch of a reciter's chapter one match may read on a public studio. */
const PUBLIC_MAX_WINDOW_SEC = 600;

/** Both local providers run the forced aligner; they differ only in how the passage is found. */
const isLocal = (provider: Provider) => provider === 'align' || provider === 'qul' || isPhonemeProvider(provider);

/**
 * Whether the UI should ask the user to check the result before publishing.
 *
 * Deliberately not a single threshold: the two providers' `confidence` values
 * are not the same kind of number, and only `align` can come back clean.
 */
function needsReview(provider: Provider, confidence: number, warned: boolean): boolean {
  // The sidecar's coverage check found the text didn't match the audio.
  if (warned) return true;

  switch (provider) {
    // Timing is an LLM estimate every single time -- there is no run where it
    // was measured. Gemini's self-reported score runs high regardless (0.97 on
    // a response whose final segment had to be clamped from 108s to 68.5s), so
    // gating on it would stay silent on exactly the least accurate provider.
    case 'gemini':
      return true;
    // The user asserted the range themselves and the coverage check passed, so
    // there is nothing left to flag.
    default:
      return false;
  }
}

export function defaultAsrServiceUrl() {
  return process.env.ASR_SERVICE_URL || 'http://127.0.0.1:8000';
}

/** Model IDs are retired regularly -- keep this current, and see .env.example. */
const DEFAULT_GEMINI_MODEL = 'gemini-3.6-flash';

function geminiModel() {
  return process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
}

function resolveProvider(requested: string | null): Provider {
  const normalized = (requested || '').trim().toLowerCase() as Provider;
  if (PROVIDERS.includes(normalized)) return normalized;
  const envDefault = (process.env.AUDIO_MATCH_PROVIDER || 'gemini').trim().toLowerCase() as Provider;
  return PROVIDERS.includes(envDefault) ? envDefault : 'gemini';
}


/**
 * How long the audio the timeline plays against is.
 *
 * Three sources disagree and the order matters, because the timeline is
 * clamped to this and a wrong value silently empties it.
 *
 * The sidecar's figure is a measurement -- it decodes the file -- so it wins,
 * **except when the request named a window**. There it decodes only the slice
 * it was given and reports that slice's length, while the times it returns are
 * shifted back onto the whole recording's clock. Aligning 10:26-27 of Surah
 * Yunus asks for 456.7-550.5s and the sidecar answers "93.9 seconds" alongside
 * segments starting at 456.7s; clamping those against 93.9 drops every one of
 * them, and the studio reports an empty timeline. Adding the window's start
 * back puts the figure on the same clock as the times it has to bound.
 *
 * Gemini only *estimates* duration -- 108s for a 68.5s clip, measured -- and
 * stretches its segment times to match, so there the browser's own decode of
 * the uploaded file is the better source.
 */
export function timelineDuration(params: {
  provider: string;
  reported: number;
  windowStart: number;
  client: number;
}): number {
  const client = Number.isFinite(params.client) && params.client > 0 ? params.client : 0;
  if (params.provider === 'gemini') return client || params.reported || 0;
  if (!params.reported) return client;
  return params.windowStart > 0 ? params.windowStart + params.reported : params.reported;
}

/** The verses a match result's segments become, clamped to the audio they play against. */
async function timelineOf(
  result: MatchResult,
  params: { provider: string; selectedSurah: number; windowStart: number; clientDuration: number }
) {
  const segments = result.segments;
  // Order matters, because the timeline gets clamped to this value and a
  // wrong one silently truncates a correct result. See `timelineDuration`.
  const audioDuration =
    timelineDuration({
      provider: params.provider,
      reported: Number(result.audioDuration || 0),
      windowStart: params.windowStart,
      client: params.clientDuration
    }) ||
    estimateDurationFromSegments(segments) ||
    segments.length * 5;
  const rawTimeline = await fetchVersesByDetectedSegments({ segments, selectedSurah: params.selectedSurah, audioDuration });
  return { audioDuration, rawTimeline, timeline: enforceTimelineOrder(rawTimeline, audioDuration) };
}

/** What was said before the passage -- isti'adha, basmala -- leading it, and ending where it begins. */
async function withOpenings(result: MatchResult, passage: VerseData[]): Promise<VerseData[]> {
  if (!result.openings?.length) return passage;
  // The basmala is drawn from 1:1's own page, like any ayah.
  const basmala = result.openings.some(opening => opening.kind === 'basmala') ? await getVerseByKey('1:1') : null;
  const starting = passageAfterOpenings(passage, result.openings);
  return [...openingVerses(result.openings, starting[0]?.startTime ?? 0, basmala?.words), ...starting];
}

/**
 * The passage with what was said before it, reaching the clip's start and end
 * when the clip is the upload itself. A reciter's window is padded into the
 * ayahs either side, and the passage's cards must not cover those.
 */
async function onScreen(result: MatchResult, passage: VerseData[], wholeClip: boolean, audioDuration: number): Promise<VerseData[]> {
  const timeline = await withOpenings(result, passage);
  return wholeClip ? reachClipEnds(timeline, 0, audioDuration) : timeline;
}

/** The provider's own confidence where it gave one, otherwise the timeline's average. */
function matchConfidence(result: MatchResult, timeline: { matchConfidence?: number }[]): number {
  if (typeof result.confidence === 'number') return Math.max(0, Math.min(1, result.confidence));
  return timeline.length ? timeline.reduce((sum, verse) => sum + (verse.matchConfidence || 0), 0) / timeline.length : 0;
}

/**
 * The timeline a match result plays as, or why it has none.
 *
 * Shared with `/api/audio/regroup`, which re-cuts an alignment the sidecar
 * still holds and has to answer exactly as a first match does.
 */
export async function timelineBody(
  result: MatchResult,
  params: { provider: string; selectedSurah: number; windowStart: number; clientDuration: number; wholeClip: boolean }
): Promise<{ error: string; status: number } | { confidence: number; body: Record<string, unknown> }> {
  const { provider, selectedSurah } = params;
  const segments = result.segments;
  if (segments.length === 0) {
    const providerLabel = provider === 'gemini' ? 'Gemini' : 'The forced aligner';
    return { status: 422, error: `${providerLabel} did not return any detected ayah segments. Try a clearer/shorter audio clip or use manual matching.` };
  }
  const { audioDuration, rawTimeline, timeline: passage } = await timelineOf(result, params);
  const timeline = await onScreen(result, passage, params.wholeClip, audioDuration);

  // `enforceTimelineOrder` drops segments that start past the end of the
  // audio. If that emptied a timeline that had rows going in, the duration is
  // far more likely wrong than every segment -- say so instead of returning
  // `success: true` with nothing to show.
  if (rawTimeline.length > 0 && timeline.length === 0) {
    return {
      status: 422,
      error:
        `Every detected segment starts after the ${audioDuration}s end of the audio, so the timeline is empty. ` +
        `The audio duration and the segment times disagree -- try re-uploading the file, or use manual matching.`
    };
  }

  const summary = getPrimaryTimelineSummary(segments, selectedSurah);
  const confidence = matchConfidence(result, timeline);

  return {
    confidence,
    body: {
      confidence,
      warning: result.warning || null,
      transcript: result.transcript || '',
      notes: result.notes || '',
      timelineTitle: summary.timelineTitle,
      surahNumber: summary.surahNumber,
      surahNameArabic: summary.surahNameArabic,
      surahNameEnglish: summary.surahNameEnglish,
      ayahStart: summary.ayahStart,
      ayahEnd: summary.ayahEnd,
      audioDuration,
      /** Lets Fewer / More re-cut this alignment without matching again; null where it cannot. */
      regroupId: result.regroupId ?? null,
      verses: timeline
    }
  };
}

export async function POST(req: NextRequest) {
  let provider: Provider = 'gemini';
  try {
    /**
     * A body too large to have arrived whole reads as a parse failure.
     *
     * Middleware runs on every path here, so the framework buffers the request
     * body up to `proxyClientMaxBodySize` (`next.config.ts`) and *truncates*
     * past it rather than refusing -- the route then sees a half-written
     * multipart stream and throws "Failed to parse body as FormData", which
     * says nothing about the actual cause. Name it.
     */
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch (parseError) {
      const size = Number(req.headers.get('content-length') || 0);
      const megabytes = size > 0 ? Math.round(size / 1_048_576) : 0;
      return NextResponse.json(
        {
          success: false,
          provider,
          error: megabytes
            ? `The upload (${megabytes} MB) did not arrive whole. Raise \`experimental.proxyClientMaxBodySize\` in next.config.ts, or send a shorter recording.`
            : `Could not read the upload: ${(parseError as Error)?.message || 'unknown error'}`
        },
        { status: 413 }
      );
    }
    provider = resolveProvider(String(formData.get('provider') || req.nextUrl.searchParams.get('provider') || ''));
    let audio = formData.get('audio');
    // Either an upload, or one of the built-in reciters: a URL plus the window
    // of it to read. The reciter's file is the whole chapter, so sending it
    // here would mean carrying up to 87 MB through this process to use half a
    // minute of it.
    const audioUrl = alignerAudioUrl(String(formData.get('audioUrl') || '').trim());
    const windowStart = Number(formData.get('windowStart') ?? NaN);
    const windowEnd = Number(formData.get('windowEnd') ?? NaN);
    const hasWindow = !!audioUrl && Number.isFinite(windowStart) && Number.isFinite(windowEnd) && windowEnd > windowStart;
    /**
     * One stretch of an upload -- a clip of a long surah file -- matched on
     * its own (`uploadWindow.ts`): the file sent with the request, or the one
     * a personal studio keeps for it (`sourceId`). Its times come back on the
     * stretch's clock and are moved onto the recording's below.
     */
    const sourceId = studioMode() === 'public' ? '' : String(formData.get('sourceId') || '');
    const uploadWindow = !audioUrl && (audio instanceof File || !!sourceId)
      && Number.isFinite(windowStart) && Number.isFinite(windowEnd) && windowEnd > windowStart && windowStart >= 0;
    if (uploadWindow) {
      if (windowEnd - windowStart > MAX_UPLOAD_WINDOW_SEC) {
        return NextResponse.json({ success: false, provider, error: `Match at most ${MAX_UPLOAD_WINDOW_SEC / 60} minutes of a recording at a time.` }, { status: 400 });
      }
      const ffmpeg = findFfmpeg();
      if (!ffmpeg) return NextResponse.json({ success: false, provider, error: 'ffmpeg is not installed on this server.' }, { status: 500 });
      const cut = await cutUploadWindow(ffmpeg, audio instanceof File ? { file: audio } : { sourceId }, windowStart, windowEnd);
      // The kept copy has been let go: the studio sends the file instead.
      if (!cut) return NextResponse.json({ success: false, provider, error: 'source gone' }, { status: 404 });
      audio = cut;
    }

    // A public studio has no Gemini (its key is the owner's, and its free tier
    // is not a shared one) and hands the sidecar only reciter audio -- see
    // `publicAudioUrlAllowed`.
    // The phoneme lab is a development tool; see `phonemeTrial`.
    if (isPhonemeProvider(provider) && !phonemeTrialOffered(studioMode(), process.env.NODE_ENV)) {
      return NextResponse.json({ success: false, provider, error: 'The phoneme lab runs only in a personal studio under npm run dev.' }, { status: 403 });
    }
    const lab = isPhonemeProvider(provider) ? asLab(formData.get('lab')) : null;

    if (studioMode() === 'public') {
      if (provider === 'gemini') {
        return NextResponse.json({ success: false, provider, error: 'Gemini matching is not offered on this public studio.' }, { status: 403 });
      }
      if (provider === 'qul') {
        return NextResponse.json({ success: false, provider, error: 'This public studio matches with its one engine only.' }, { status: 403 });
      }
      if (audioUrl && !publicAudioUrlAllowed(audioUrl, req.nextUrl.origin)) {
        return NextResponse.json({ success: false, provider, error: 'That audio address is not one this studio reads.' }, { status: 400 });
      }
      // One visitor's window of a reciter's chapter should not hold the queue
      // for everyone behind them.
      if (hasWindow && windowEnd - windowStart > PUBLIC_MAX_WINDOW_SEC) {
        return NextResponse.json(
          { success: false, provider, error: `Match at most ${PUBLIC_MAX_WINDOW_SEC / 60} minutes of a recitation at a time on this public studio.` },
          { status: 400 }
        );
      }
    }

    if (!(audio instanceof File) && !hasWindow) {
      return NextResponse.json(
        { success: false, error: 'Send an audio file, or an audioUrl with windowStart and windowEnd.' },
        { status: 400 }
      );
    }
    if (hasWindow && !isLocal(provider) && !(audio instanceof File)) {
      // Only the local aligner can be pointed at a URL. Gemini needs the bytes
      // inline, and sending it two hours of chapter to match three ayahs is
      // neither affordable nor within its upload limit.
      return NextResponse.json(
        { success: false, error: 'Matching a built-in reciter needs the local aligner. Choose "Local", or upload the audio.' },
        { status: 400 }
      );
    }

    const selectedSurah = parseInt(String(formData.get('surah') || '1'), 10);
    const selectedSurahMeta = SURAHS_LIST.find(s => s.number === selectedSurah) || SURAHS_LIST[0];
    const selectedStart = Math.max(1, parseInt(String(formData.get('start') || '1'), 10));
    const selectedEnd = Math.min(
      selectedSurahMeta.numberOfAyahs,
      Math.max(selectedStart, parseInt(String(formData.get('end') || String(selectedSurahMeta.numberOfAyahs)), 10))
    );
    const reciter = String(formData.get('reciter') || '');

    let result: MatchResult;
    /**
     * A timed reciter's own recording: its published word timings, whose
     * source is named in the response. The aligner is then only asked where
     * the reciter paused -- see `publishedPhrases`.
     */
    const timedReciter = isLocal(provider) && hasWindow && String(formData.get('timing') || '') === 'published';
    const published = timedReciter ? await publishedPassage(audioUrl, selectedSurah, { start: selectedStart, end: selectedEnd }) : null;
    /** Whether the captions were cut at pauses the aligner heard, rather than only per ayah. */
    let pausesFromAudio = false;

    // The studio can ask for the published timings alone (Local + QUL's
    // setting): no aligner, so each ayah is one caption split only at repeats.
    const skipAligner = !!published && String(formData.get('aligner') || '') === 'skip';

    if (isLocal(provider)) {
      const serviceUrl = defaultAsrServiceUrl();
      try {
        // Auto-detect by default: the sidecar reads the audio and finds the
        // passage itself. Send `autoDetect=false` to align the range the user
        // picked in the UI instead. Published timings are for exactly that
        // range, so they are always aligned against it.
        const autoDetect = !published && String(formData.get('autoDetect') ?? 'true').toLowerCase() !== 'false';
        // The sidecar reads one recording at a time; everyone else waits their
        // turn here, and can see where they stand -- see `matchQueue`.
        const ticket = ticketFrom(formData.get('ticket'));
        result = skipAligner ? { segments: [] } : await matchQueue.run(ticket, () => runForcedAlignMatch({
          serviceUrl,
          ticket,
          source: audio instanceof File
            ? { kind: 'file', audio }
            : { kind: 'url', audioUrl, windowStart, windowEnd },
          autoDetect,
          surah: selectedSurah,
          start: published?.aligned.start ?? selectedStart,
          end: published?.aligned.end ?? selectedEnd,
          assist: provider === 'qul' ? 'qul' : undefined,
          breaks: screenBreaksFrom(formData.get('breaks')),
          retime: lab?.starts,
          lab: lab ? labStages(lab) : undefined,
          // The ayahs before a built-in passage are in the aligner's text as heard already (`publishedPassage`).
          heardBefore: published?.aligned.heardBefore
        }), {
          // On a public studio each visitor holds only a small share of the
          // queue, and a visitor who closes the tab gives up their place.
          visitor: studioMode() === 'public' ? visitorFrom(req.headers) ?? undefined : undefined,
          signal: req.signal,
        });
      } catch (err) {
        if (err instanceof QueueFullError) {
          return NextResponse.json({ success: false, provider, error: err.message }, { status: 503 });
        }
        if (err instanceof VisitorBusyError) {
          return NextResponse.json({ success: false, provider, error: err.message }, { status: 429 });
        }
        // Nobody is left to read this answer.
        if (err instanceof AbandonedError) {
          return NextResponse.json({ success: false, provider, error: err.message }, { status: 499 });
        }
        const error = err as Error;
        // The aligner's code with it, so a caller can tell a stretch with no Quran in it from a failure.
        const code = err instanceof AlignRequestError ? err.code : undefined;
        if (!published) return NextResponse.json({ success: false, provider, error: error.message, ...(code && { code }) }, { status: 502 });
        // The published timings stand on their own; without the aligner each
        // ayah is simply one caption, split only where the reciter repeated.
        console.warn(`[match] aligner unavailable, timing from ${published.provider} alone: ${error.message}`);
        result = { segments: [] };
      }
      if (published) ({ result, pausesFromAudio } = timedFromPublished(published, result));
    } else {
      const geminiApiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
      if (!geminiApiKey) {
        return NextResponse.json(
          {
            success: false,
            provider,
            error:
              'Gemini matcher is not configured. Set GEMINI_API_KEY or GOOGLE_API_KEY to enable it, or switch the provider to "align" (requires the asr-service sidecar). Manual matching is available now.'
          },
          { status: 503 }
        );
      }
      // Narrowing for the compiler and a real guarantee for the reader: the
      // guards above have already turned away every path that reaches here
      // without a file, since Gemini needs the bytes inline.
      if (!(audio instanceof File)) {
        return NextResponse.json(
          { success: false, provider, error: 'Gemini matching needs an uploaded audio file.' },
          { status: 400 }
        );
      }
      try {
        result = await runGeminiMatch({
          apiKey: geminiApiKey,
          model: geminiModel(),
          audio,
          selectedSurah,
          selectedStart,
          selectedEnd,
          reciter
        });
      } catch (err) {
        const error = err as Error;
        return NextResponse.json({ success: false, provider, error: error.message }, { status: 502 });
      }
    }

    // A timing that came partly from published data cannot be re-cut from the
    // aligner's grouping alone, so only a pure alignment offers it.
    if (published) result = { ...result, regroupId: undefined };
    const built = await timelineBody(result, {
      provider,
      selectedSurah,
      windowStart: hasWindow ? windowStart : 0,
      clientDuration: uploadWindow ? windowEnd - windowStart : Number(formData.get('audioDuration') || 0),
      wholeClip: !hasWindow && !uploadWindow
    });
    if ('error' in built) {
      return NextResponse.json({ success: false, provider, error: built.error }, { status: built.status });
    }

    return NextResponse.json({
      success: true,
      method: isLocal(provider) ? 'ctc_forced_alignment' : 'gemini_quran_audio_timeline_alignment',
      provider,
      model: provider === 'gemini' ? geminiModel() : undefined,
      needsReview: needsReview(provider, built.confidence, Boolean(result.warning)),
      ...built.body,
      // A stretch's captions on the recording's clock, which it alone does not
      // span; no re-cut, which would answer with the stretch's clock again.
      ...(uploadWindow ? {
        verses: shiftTimeline(built.body.verses as VerseData[], windowStart),
        audioDuration: null,
        regroupId: null,
        window: { start: windowStart, end: windowEnd },
      } : {}),
      /** Whose published timings the captions use, or null when the aligner timed them. */
      timedFrom: published?.provider ?? null,
      pausesFromAudio,
      /** The published timings were asked for alone, so no pauses were looked for. */
      alignerSkipped: skipAligner
    });
  } catch (err: unknown) {
    const error = err as Error;
    console.error('Audio match API failed:', error);
    return NextResponse.json({ success: false, provider, error: error.message }, { status: 500 });
  }
}

/** Lets the UI show which providers are actually usable before the user picks one. */
export async function GET() {
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY);
  const asrServiceUrl = defaultAsrServiceUrl();
  let reachable = false;
  let health: unknown = null;
  try {
    // The sidecar resolves its align backend at startup so this stays a few
    // milliseconds, but allow headroom for a loaded host -- timing out here
    // greys out every local provider in the UI on a service that is actually up.
    const res = await fetch(`${asrServiceUrl.replace(/\/$/, '')}/health`, { signal: AbortSignal.timeout(4000) });
    reachable = res.ok;
    if (res.ok) health = await res.json().catch(() => null);
  } catch {
    reachable = false;
  }
  const sidecar = sidecarStatus(reachable, health);

  return NextResponse.json({
    providers: {
      gemini: { configured: geminiConfigured },
      // `configured` means the provider can actually run, so a sidecar whose
      // align backend won't load is reported as not configured rather than as
      // online-but-failing.
      align: {
        configured: sidecar.asrAvailable && sidecar.alignReady,
        serviceUrl: asrServiceUrl,
        canAutoDetectRange: sidecar.canAutoDetectRange,
        alignReady: sidecar.alignReady,
        alignError: sidecar.alignError
      },
      qul: {
        configured: sidecar.asrAvailable && sidecar.alignReady && sidecar.qulAssist,
        canAutoDetectRange: sidecar.canAutoDetectRange,
        qulAssist: sidecar.qulAssist,
        qulSupported: sidecar.qulSupported
      }
    },
    defaultProvider: resolveProvider(null)
  });
}
