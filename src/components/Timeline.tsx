'use client';

import { isOpening, type OpeningKind } from '@/lib/openings';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { mushafCaption, QPC_V2 } from '@/lib/mushafFonts';
import { useStudioConfig } from '@/hooks/useStudioConfig';
import { Play, Pause, RotateCcw, Zap, ZoomIn, ZoomOut, Volume2, VolumeX, Scissors, Link2, Link2Off, AlertTriangle, AudioLines, Loader2 } from 'lucide-react';
import { captionChecks, toCheckCount } from '@/lib/captionChecks';
import { VerseData } from '@/lib/quranData';
import { loadWaveform, type Waveform as WaveformData } from '@/lib/waveform';
import type { ClipWindow } from '@/lib/clipWindow';
import { formatTime, MIN_SEGMENT } from '@/lib/verseEdits';
import { BackgroundSegment, backgroundLabel, moveSegmentTo, resizeSegment } from '@/lib/backgroundTimeline';
import { formatClipLength, repeatCount } from '@/lib/mediaDuration';
import { useMediaDurations } from '@/hooks/useMediaDurations';
import { useLoopWindows } from '@/hooks/useLoopWindows';
import { loopFor } from '@/lib/clipLoop';
import { useT } from './LocaleProvider';
import { ClipSelectionBar } from './ClipSelectionBar';
import { TimelineOverview } from './TimelineOverview';
import { ayahList, ayahRangeWindow, ayahsHeld, clipLabel, snapToAyahs } from '@/lib/recordingClips';
import { pauseNear, snapToPauses, type Pause as RecordingPause } from '@/lib/pauses';
import { AyahRangePicker } from './ClipSelectionBar';
import { LengthReadout } from './LengthReadout';
import { TimelineSkeleton } from './Skeleton';
import { fittingZoom } from '@/lib/timelineZoom';
import { useBlockReorder, dropMarker } from '@/hooks/useBlockReorder';
import { usePalette, paletteColor } from '@/hooks/usePalette';


interface TimelineProps {
  /** Selects and plays from the next caption marked for checking; the button shows only while one is. */
  onNextToCheck?: () => void;
  verses: VerseData[];
  audioUrl: string;
  audioDuration: number;
  currentTime: number;
  isPlaying: boolean;
  selectedIndex: number;
  onSelect: (index: number) => void;
  onSeek: (time: number) => void;
  onPlayPause: () => void;
  /** Drag of a segment edge. Committed continuously so the preview tracks it. */
  onMoveBoundary: (index: number, edge: 'startTime' | 'endTime', value: number) => void;
  /** B key / button: end the current segment here and start the next. */
  onMarkHere: () => void;
  /** Whether moving a segment's end carries the segments after it along. */
  rippleEdits: boolean;
  onToggleRippleEdits: () => void;
  /** Opens the trim modal. Omitted when there is no uploaded file to trim. */
  onTrim?: () => void;
  /** Opens Edit audio. Omitted when there is no recording the studio can edit. */
  onEditAudio?: () => void;
  /** How long the video exports at, shown against each platform's limit; omitted while there is nothing to export. */
  exportSeconds?: number;
  /**
   * Cuts the uploaded audio down to `[start, end]` of the current clip -- or,
   * for a built-in reciter, the captions, the recording itself left whole.
   *
   * The same edit the trim dialog makes, reachable without covering the thing
   * being trimmed: the handles live on this timeline, and dragging one moves the
   * playhead with it, so the preview above shows the moment being cut to.
   */
  onTrimRange?: (start: number, end: number) => void;
  /** Length of the uploaded clip, shown on the trim button. */
  trimHint?: string;
  isMuted: boolean;
  volume: number;
  onToggleMute: () => void;
  onVolume: (v: number) => void;
  /**
   * Where each background sits in time, so the clip changes are visible against
   * the ayahs rather than only discoverable by watching the preview.
   */
  backgroundSegments?: BackgroundSegment[];
  /** Drag of a background block's body: where the user wants it to start. */
  onMoveBackground?: (index: number, desiredStart: number) => void;
  /** Drag of a background block's edge. Extending simply loops the clip. */
  onResizeBackground?: (index: number, edge: 'start' | 'end', value: number) => void;
  /** Selecting a block, so the panel can act on the same one the eye is on. */
  selectedBackground?: number | null;
  onSelectBackground?: (index: number | null) => void;
  /**
   * The passage is loading or being matched. The ayah blocks give way to a
   * skeleton of themselves until the new timeline arrives.
   */
  loading?: boolean;
  /** Drag of a block's body: move that caption to another place in the order. */
  onReorder?: (from: number, to: number) => void;
  /**
   * The clip inside a longer recording -- a built-in reciter's passage in its
   * chapter file -- and the stretch of the recording to draw around it. The
   * timeline shows `view` rather than the whole file, dims what lies outside
   * `clip`, and goes back to the clip's start rather than to 0:00. Both absent
   * for an upload, whose file is the clip.
   */
  clip?: ClipWindow | null;
  view?: ClipWindow | null;
  /**
   * Makes the stretch between the clip handles a clip of its own -- a project
   * of its own (`makeClipProject`) -- under `makeText` when it is something
   * other than making a new one.
   */
  onAddClip?: (start: number, end: number) => void;
  makeText?: string;
  /** A stretch to start with selected, until another is dragged: a clip being adjusted in its recording. */
  selection?: { start: number; end: number } | null;
  /**
   * A stretch to bring into view, zoomed so it fills about a third of it:
   * ayahs just chosen in Source. Framed again each time `seq` changes.
   */
  frame?: { start: number; end: number; seq: number } | null;
  /** Clips suggested from the recording's map, drawn as bars under the strip: a click ticks or unticks one. */
  suggestions?: { id: string; start: number; end: number; label: string; ticked: boolean }[];
  onToggleSuggestion?: (id: string) => void;
  /** Makes the ticked suggestions clips, from beside their bars, as Make clips under Suggested clips does. */
  onMakeSuggestions?: () => void;
  /** The recording's pauses (`pauses.ts`): where a stretch with no captions in it is let go, so it ends between words. */
  pauses?: RecordingPause[];
  /** Said where a stretch is chosen until one is, after Projects' New clip asks for one. */
  selectHint?: boolean;
  /** Stretches no Quran was heard in (`nonRecitation.ts`), shaded so they can be cut out or left out of clips. */
  notQuran?: { start: number; end: number }[];
  /** Cuts every one of `notQuran` out of the recording. */
  onCutNotQuran?: () => void;
  /** Makes the recitation between them clips, `notQuranClips` of them. */
  onClipsWithoutNotQuran?: () => void;
  notQuranClips?: number;
}

const ZOOMS = [1, 2, 4, 8];
/** A long recording zooms further: at 8x a two-hour file still shows fifteen minutes at once. */
const LONG_ZOOMS = [1, 2, 4, 8, 16, 32, 64];
/** Longer than this, a recording gets `LONG_ZOOMS`. */
const LONG_RECORDING_SEC = 600;
/**
 * Selecting on the strip past the edge of a zoomed timeline scrolls it: from
 * this close to the edge, faster the further in, up to `EDGE_SCROLL_PX_PER_SEC`
 * at the edge itself -- slow enough to stop on an ayah, quick enough to cross a page.
 */
const EDGE_SCROLL_ZONE_PX = 48;
const EDGE_SCROLL_PX_PER_SEC = 600;

/**
 * The timeline.
 *
 * The studio's central object is ayahs positioned in time, and it used to be
 * drawn as a vertical stack of 353px cards in a 420px column -- 2577px of
 * scroll to see 36 seconds. Nothing about that showed duration, order or
 * proportion, and a boundary could only be changed by typing a number.
 *
 * Here each ayah is a block whose width *is* its duration, sitting on the
 * waveform of the actual audio. Dragging an edge is the timing edit. One
 * playhead is the only clock in the app.
 */
/**
 * A block's caption, drawn the way the canvas will draw it.
 *
 * The mushaf's own glyphs where the page fonts can supply them, so the
 * timeline and the frame never disagree about what a caption looks like; the
 * Unicode text otherwise.
 */
function CaptionText({ verse }: { verse: VerseData }) {
  const glyphs = !useStudioConfig().missingFonts.has(QPC_V2);
  const drawn = glyphs ? mushafCaption(verse.words, QPC_V2) : null;
  return (
    <span
      className={`${verse.riwayah ? 'font-warsh' : 'font-quran'} text-[13px] truncate w-full text-parchment/90`}
      dir="rtl"
      style={drawn ? { fontFamily: drawn.family } : undefined}
    >
      {drawn ? drawn.text : verse.displayTextUthmani || verse.textUthmani}
    </span>
  );
}

/** A caption block's label: its ayah, or the opening it is, and ↻ when the reciter is going back over it. */
function CaptionLabel({ verse, active }: { verse: VerseData; active: boolean }) {
  const t = useT();
  return (
    <span className={`font-mono text-[10px] truncate w-full ${active ? 'text-gold-bright' : 'text-slate-300'}`}>
      {verse.repeat && <span aria-label={t.timeline.repeat} title={t.timeline.repeat}>↻ </span>}
      {isOpening(verse) ? t.timeline.opening[verse.verseKey as OpeningKind] : verse.verseKey}
    </span>
  );
}

/** The dot on a caption marked for checking, and the words a screen reader reads for it. */
function CheckMark({ label }: { label: string }) {
  return (
    <>
      <span className="sr-only">{label}</span>
      <span aria-hidden className="absolute top-1 end-2.5 w-2 h-2 rounded-full bg-amber-400 ring-2 ring-slate-900 pointer-events-none" />
    </>
  );
}

export const Timeline: React.FC<TimelineProps> = ({
  verses, audioUrl, audioDuration, currentTime, isPlaying,
  selectedIndex, onSelect, onSeek, onPlayPause, onMoveBoundary, onMarkHere, rippleEdits, onToggleRippleEdits,
  onTrim, onEditAudio, exportSeconds, onTrimRange, trimHint, isMuted, volume, onToggleMute, onVolume,
  backgroundSegments = [], onMoveBackground, onResizeBackground,
  selectedBackground = null, onSelectBackground, loading = false, onReorder, clip: passage = null, view = null,
  onNextToCheck, onAddClip, makeText, selection = null, frame = null, pauses = [], selectHint = false,
  suggestions = [], onToggleSuggestion, onMakeSuggestions,
  notQuran = [], onCutNotQuran, onClipsWithoutNotQuran, notQuranClips = 0
}) => {
  const t = useT();
  const toCheck = useMemo(() => toCheckCount(verses), [verses]);
  /** Named once here so every block, handle and tooltip agrees on what a clip is called. */
  const nameOf = (url: string) => backgroundLabel(url, t.backgrounds);
  /**
   * How long each background clip runs, so a block that outlasts its footage
   * can say where the footage starts again.
   *
   * Stretching a block past the clip's own length loops it -- both in the
   * preview and, frame for frame, in the export, which takes
   * `(time - block start) % clip length`. Until now that repetition was
   * invisible: a five-second clip under a thirty-second block looked exactly
   * like thirty seconds of footage, so there was no way to see how far to drag
   * an edge for a clean loop.
   */
  const clipLengths = useMediaDurations(backgroundSegments.map(seg => seg.url));
  // What actually loops: a clip's black ends are left out (see `clipLoop`).
  const loopWindows = useLoopWindows(backgroundSegments.map(seg => seg.url));
  /** How long one pass of a clip lasts on screen: its file, less any black ends. */
  const playedLength = (url: string): number | undefined => {
    const fileLength = clipLengths[url];
    if (!fileLength) return fileLength;
    const loop = loopFor(loopWindows[url], fileLength);
    return loop.end - loop.start;
  };
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  // The load result is stamped with the url it belongs to, so "still loading"
  // is derived rather than stored -- setting a loading flag synchronously
  // inside the effect is what react-hooks/set-state-in-effect rejects, and
  // deriving it also cannot go stale when the url changes mid-flight.
  const [loaded, setLoaded] = useState<{ url: string; waveform: WaveformData | null } | null>(null);
  const [zoom, setZoom] = useState(1);
  /** The part of the track scrolled into view, as fractions of its width, for the overview. */
  const [visible, setVisible] = useState({ left: 0, width: 1 });
  const measureVisible = useCallback(() => {
    const vp = viewportRef.current;
    if (!vp || !vp.scrollWidth) return;
    setVisible({ left: vp.scrollLeft / vp.scrollWidth, width: vp.clientWidth / vp.scrollWidth });
  }, []);
  useEffect(() => { measureVisible(); }, [zoom, measureVisible]);
  const [drag, setDrag] = useState<{ index: number; edge: 'startTime' | 'endTime' } | null>(null);

  // A ref, not state: the ruler captures the pointer, so this only has to
  // survive between events -- re-rendering the whole timeline on every
  // pointermove of a scrub would be the one thing that makes it feel heavy.
  const scrubbingRef = useRef(false);

  /**
   * A background block being dragged: which one, which handle, and -- for a
   * body drag -- how far into the block the pointer landed, so it does not
   * jump its own left edge under the cursor on the first move.
   */
  const [bgDrag, setBgDrag] = useState<{
    index: number;
    edge: 'start' | 'end' | 'move';
    grabOffset: number;
    /** The lane the drag is measured against, frozen when it started. */
    base: BackgroundSegment[];
    /** The clip length the same moment, since both clamp the result. */
    span: number;
  } | null>(null);
  /**
   * The lane as it looks mid-drag, and the one edit that will be committed
   * when the drag ends.
   *
   * A drag used to be written back to the studio on every pointermove: sixty
   * times a second the canvas config was replaced, which rebuilt the autosave
   * draft, re-recorded the undo step and repainted the preview. React counts
   * an update scheduled during a commit as a nested one and throws "Maximum
   * update depth exceeded" past fifty of them -- so dragging a background
   * block for about a second took the page down.
   *
   * A drag is one edit, so it is committed once. The block follows the pointer
   * from state that lives here, and the final position goes up on release.
   * That is exact rather than approximate: `moveSegmentTo` and `resizeSegment`
   * clamp against neighbours, and no neighbour moves during the drag, so
   * applying the last value once lands where applying every intermediate value
   * did. The cost is that the preview above shows the change on release rather
   * than during -- the block, its times and the ayahs it now covers are all on
   * this lane, which is what the gesture is being aimed with.
   */
  const [bgPreview, setBgPreview] = useState<BackgroundSegment[] | null>(null);
  /** The last position the pointer asked for; null when the drag never moved. */
  const bgPendingRef = useRef<{ index: number; edge: 'start' | 'end' | 'move'; value: number } | null>(null);
  const bgDragRef = useRef(bgDrag);
  const bgMoveRef = useRef(onMoveBackground);
  const bgResizeRef = useRef(onResizeBackground);
  useEffect(() => {
    bgDragRef.current = bgDrag;
    bgMoveRef.current = onMoveBackground;
    bgResizeRef.current = onResizeBackground;
  }, [bgDrag, onMoveBackground, onResizeBackground]);

  /**
   * The stretch of audio to keep, while it is being chosen.
   *
   * Stamped with the url it was chosen against, so it is discarded rather than
   * misapplied when the audio changes underneath it -- including the moment a
   * trim lands, which replaces the file with the shorter one.
   */
  const [clip, setClip] = useState<{ url: string; start: number; end: number } | null>(null);
  const [clipDrag, setClipDrag] = useState<'start' | 'end' | 'new' | null>(null);
  /** Where the pointer is while a stretch is selected, and how a spot under it moves the selection. */
  const dragXRef = useRef<number | null>(null);
  const applyDragRef = useRef<(clientX: number) => void>(() => {});
  /** Where a fresh selection was started, which its other end is dragged away from. */
  const anchorRef = useRef(0);
  /** Whether a selection lets go on whole ayahs (`snapToAyahs`). */
  const [snap, setSnap] = useState(true);

  // Read by the pointer handler so a drag does not rebuild its listeners on
  // every frame as the verses change underneath it.
  const dragRef = useRef(drag);
  const movedRef = useRef(onMoveBoundary);
  useEffect(() => {
    dragRef.current = drag;
    movedRef.current = onMoveBoundary;
  }, [drag, onMoveBoundary]);

  useEffect(() => {
    if (!audioUrl) return;
    // Ignore a late answer rather than cancelling it -- the fetch is shared and
    // cached, so cancelling would rob any other listener of the same result.
    let stale = false;
    loadWaveform(audioUrl).then(result => {
      if (!stale) setLoaded({ url: audioUrl, waveform: result });
    });
    return () => { stale = true; };
  }, [audioUrl]);

  const settled = loaded?.url === audioUrl;
  const waveform = settled ? loaded!.waveform : null;
  const waveformState: 'idle' | 'loading' | 'ready' | 'unavailable' =
    !audioUrl ? 'idle' : !settled ? 'loading' : loaded!.waveform ? 'ready' : 'unavailable';

  const duration = audioDuration || Math.max(...verses.map(v => v.endTime), 1);
  /**
   * The stretch of time drawn across the track. Held still while an ayah edge
   * is dragged: the view follows the passage, so letting it move under the
   * pointer would map the same spot to an ever-earlier time and run the edge
   * away to the start of the file.
   */
  const [heldView, setHeldView] = useState<ClipWindow | null>(null);
  if (drag && view && !heldView) setHeldView(view);
  if (!drag && heldView) setHeldView(null);
  const shown = heldView ?? view;
  const viewStart = shown?.start ?? 0;
  const viewSpan = Math.max(0.1, (shown?.end ?? duration) - viewStart);
  /** Which of the waveform's buckets the view covers, since the peaks span the whole file. */
  const waveSlice = waveform
    ? {
        first: (viewStart / waveform.duration) * waveform.peaks.length,
        last: ((viewStart + viewSpan) / waveform.duration) * waveform.peaks.length,
      }
    : null;
  /** The lane to draw: where the pointer has it, or where the studio has it. */
  const lane = bgPreview ?? backgroundSegments;
  /**
   * Starts a block drag, freezing the lane it is measured against.
   *
   * Every move is applied to this same base rather than to the previous
   * result, which is what makes committing only the last one equivalent to
   * committing all of them.
   */
  const beginBgDrag = (index: number, edge: 'start' | 'end' | 'move', grabOffset: number) =>
    setBgDrag({ index, edge, grabOffset, base: backgroundSegments, span: duration });
  const pct = useCallback((t: number) => ((t - viewStart) / viewSpan) * 100, [viewStart, viewSpan]);

  const xToTime = useCallback((clientX: number) => {
    const el = trackRef.current;
    if (!el) return viewStart;
    const rect = el.getBoundingClientRect();
    return viewStart + Math.max(0, Math.min(1, (clientX - rect.left) / rect.width)) * viewSpan;
  }, [viewStart, viewSpan]);

  const reorderDrag = useBlockReorder({ spans: verses, xToTime, onReorder });

  // Edge dragging via window listeners, so the pointer can leave the 8px grab
  // strip without dropping the drag.
  useEffect(() => {
    if (!drag) return;
    const move = (e: PointerEvent) => {
      const d = dragRef.current;
      if (d) movedRef.current(d.index, d.edge, xToTime(e.clientX));
    };
    const up = () => setDrag(null);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [drag, xToTime]);

  // Background blocks drag the same way, through the same window listeners --
  // but they are shown from local state until the pointer comes up, and only
  // then committed. See `bgPreview`.
  useEffect(() => {
    if (!bgDrag) return;
    // A fresh drag has asked for nothing yet. `up` clears this too, but a
    // pointer released outside the window never fires one -- and a leftover
    // value would then be committed by the *next* drag's release, moving a
    // block nobody touched.
    bgPendingRef.current = null;
    const move = (e: PointerEvent) => {
      const d = bgDragRef.current;
      if (!d) return;
      const value = d.edge === 'move' ? xToTime(e.clientX) - d.grabOffset : xToTime(e.clientX);
      bgPendingRef.current = { index: d.index, edge: d.edge, value };
      setBgPreview(
        d.edge === 'move'
          ? moveSegmentTo(d.base, d.index, value, d.span)
          : resizeSegment(d.base, d.index, d.edge, value, d.span)
      );
    };
    const up = () => {
      const pending = bgPendingRef.current;
      bgPendingRef.current = null;
      // Nothing is sent for a press that never moved. The lane would otherwise
      // be baked into `custom` mode by a click that changed nothing, quietly
      // ending the automatic layout it was still following.
      if (pending) {
        if (pending.edge === 'move') bgMoveRef.current?.(pending.index, pending.value);
        else bgResizeRef.current?.(pending.index, pending.edge, pending.value);
      }
      setBgPreview(null);
      setBgDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [bgDrag, xToTime]);

  /** Read when a selection is let go, without rebuilding the drag's listeners. */
  const snapRef = useRef(snap);
  const pausesRef = useRef(pauses);
  const versesRef = useRef(verses);
  useEffect(() => {
    snapRef.current = snap;
    pausesRef.current = pauses;
    versesRef.current = verses;
  });

  /**
   * Dragging a clip handle also seeks.
   *
   * That is the whole point of trimming here rather than in a dialog: the
   * preview is right above this, so the frame and the sound at the cut are
   * visible while it is being placed.
   */
  useEffect(() => {
    if (!clipDrag) return;
    const apply = (clientX: number) => {
      const t = xToTime(clientX);
      setClip(prev => {
        // The same test `clipRange` makes below, and for the same reason: a
        // selection made against another file is no selection at all. Falling
        // back only on null kept the *previous* file's start alive here while
        // the lane drew this file's 0 -- so the first drag of the end handle
        // after a trim or a re-upload snapped the start to wherever the last
        // clip's had been, which reads as the start moving on its own.
        const current = prev && prev.url === audioUrl
          ? prev
          : { url: audioUrl, start: passage?.start ?? 0, end: passage?.end ?? duration };
        const next = clipDrag === 'new'
          ? { url: audioUrl, start: Math.min(anchorRef.current, t), end: Math.max(anchorRef.current, t, Math.min(anchorRef.current, t) + MIN_SEGMENT) }
          : clipDrag === 'start'
            ? { ...current, url: audioUrl, start: Math.min(t, current.end - MIN_SEGMENT) }
            : { ...current, url: audioUrl, end: Math.max(t, current.start + MIN_SEGMENT) };
        return { ...next, start: Math.max(0, next.start), end: Math.min(duration, next.end) };
      });
      onSeek(Math.max(0, Math.min(t, duration)));
    };
    applyDragRef.current = apply;
    const move = (e: PointerEvent) => {
      dragXRef.current = e.clientX;
      apply(e.clientX);
    };
    // Let go on whole ayahs, when that is asked for and there are ayahs to snap to.
    const up = () => {
      dragXRef.current = null;
      setClipDrag(null);
      if (!snapRef.current) return;
      setClip(prev => {
        if (!prev || prev.url !== audioUrl) return prev;
        const snapped = snapToAyahs(versesRef.current, prev.start, prev.end, duration) ?? snapToPauses(pausesRef.current, prev.start, prev.end);
        return snapped ? { url: audioUrl, ...snapped } : prev;
      });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
    };
  }, [clipDrag, xToTime, duration, audioUrl, onSeek, passage]);

  /**
   * Held near an edge, the timeline scrolls on at a steady pace, and the
   * selection with it. Its own effect, kept for the whole drag: the one above
   * starts over at every re-render the selection makes.
   */
  useEffect(() => {
    if (!clipDrag) return;
    let frame = 0;
    let before = 0;
    // Scroll positions are whole pixels on some screens: the fraction is carried, so a slow pace still moves.
    let carry = 0;
    const tick = (now: number) => {
      const vp = viewportRef.current;
      const x = dragXRef.current;
      const seconds = before ? Math.min(0.05, (now - before) / 1000) : 0;
      before = now;
      if (vp && x !== null && seconds > 0) {
        const box = vp.getBoundingClientRect();
        const into = x < box.left + EDGE_SCROLL_ZONE_PX ? x - (box.left + EDGE_SCROLL_ZONE_PX)
          : x > box.right - EDGE_SCROLL_ZONE_PX ? x - (box.right - EDGE_SCROLL_ZONE_PX) : 0;
        const room = into < 0 ? vp.scrollLeft : vp.scrollWidth - vp.clientWidth - vp.scrollLeft;
        if (into !== 0 && room > 0) {
          const pace = Math.min(1, Math.abs(into) / EDGE_SCROLL_ZONE_PX) * EDGE_SCROLL_PX_PER_SEC;
          carry += Math.sign(into) * Math.min(room, pace * seconds);
          const step = Math.trunc(carry);
          if (step) {
            vp.scrollLeft += step;
            carry -= step;
            applyDragRef.current(x);
          }
        } else carry = 0;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clipDrag]);

  // Keep the playhead in view when zoomed in -- not while a stretch is selected,
  // which scrolls at its own pace: jumping half a view at each seek ran it away.
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || zoom === 1 || !isPlaying || clipDrag) return;
    const x = ((currentTime - viewStart) / viewSpan) * vp.scrollWidth;
    const margin = vp.clientWidth * 0.15;
    if (x < vp.scrollLeft + margin || x > vp.scrollLeft + vp.clientWidth - margin) {
      vp.scrollLeft = Math.max(0, Math.min(x - vp.clientWidth / 2, vp.scrollWidth - vp.clientWidth));
    }
  }, [currentTime, viewStart, viewSpan, zoom, isPlaying, clipDrag]);

  /**
   * Where the clock reads 0:00, and how long the clip is. A built-in reciter's
   * passage starts and ends in the ayah files' own silence, which the captions
   * and the export leave out, so the transport and the ruler count from its
   * first caption to its last: 32:19 alone read 31s of a 28s clip.
   */
  const origin = passage?.start ?? 0;
  const length = passage ? passage.end - passage.start : duration;
  const clock = useCallback((time: number) => formatTime(time - origin), [origin]);

  const ticks = useMemo(() => {
    const visible = viewSpan / zoom;
    const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find(s => s >= visible / 8) ?? 300;
    const out: number[] = [];
    // Not so close to the end that its label runs into the end's own -- see below.
    const end = Math.min(viewStart + viewSpan, origin + length);
    const first = Math.max(0, Math.ceil((viewStart - origin) / step) * step);
    for (let t = origin + first; t <= end - step * 0.4; t += step) out.push(t);
    return out;
  }, [viewStart, viewSpan, zoom, origin, length]);

  const zooms = duration > LONG_RECORDING_SEC ? LONG_ZOOMS : ZOOMS;
  // A zoom another recording had, past this one's levels, would leave neither button working.
  if (!zooms.includes(zoom)) setZoom(zooms[zooms.length - 1]);
  const zoomIndex = zooms.indexOf(zoom);

  /**
   * Each recording opens at the least zoom at which nearly all its captions
   * are wide enough to read: no zoom when they fit already, and no more
   * scrolling than reading them needs.
   */
  const fitZoom = useCallback(() => {
    const lengths = verses
      .filter(verse => verse.endTime > viewStart && verse.startTime < viewStart + viewSpan)
      .map(verse => verse.endTime - verse.startTime);
    const fitted = fittingZoom(lengths, viewSpan, viewportRef.current?.clientWidth ?? 0, zooms);
    if (fitted !== null) setZoom(fitted);
  }, [verses, viewStart, viewSpan, zooms]);
  // Fitted again once its length is known, not to the length of the recording before it.
  const fittedFor = useRef<string | null>(null);
  const fitKey = `${audioUrl}|${Math.round(duration)}`;
  useEffect(() => {
    if (!audioUrl || !verses.length || fittedFor.current === fitKey) return;
    fittedFor.current = fitKey;
    fitZoom();
  }, [audioUrl, fitKey, verses.length, fitZoom]);

  // A stretch chosen elsewhere is framed: zoomed in until it fills about a third of the view, then scrolled to.
  const [framedSeq, setFramedSeq] = useState<number | null>(null);
  if (frame && frame.seq !== framedSeq) {
    setFramedSeq(frame.seq);
    const fitting = zooms.filter(level => viewSpan / level >= Math.max(1, frame.end - frame.start) * 3);
    setZoom(fitting.length ? fitting[fitting.length - 1] : zooms[0]);
  }
  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp || !frame || frame.seq !== framedSeq) return;
    const x = ((frame.start - viewStart) / viewSpan) * vp.scrollWidth;
    vp.scrollLeft = Math.max(0, Math.min(x - vp.clientWidth / 3, vp.scrollWidth - vp.clientWidth));
  }, [framedSeq, zoom]); // eslint-disable-line react-hooks/exhaustive-deps -- once a frame is asked for, at the zoom it set


  // A selection made against another file is no selection at all.
  // A built-in reciter's handles start at its clip, not the recording's ends,
  // which a cut has taken out of view.
  const uncut = passage ?? { start: 0, end: duration };
  const clipRange = clip && clip.url === audioUrl ? clip : selection ?? uncut;
  const clipIsWhole = clipRange.start <= uncut.start + 0.05 && clipRange.end >= uncut.end - 0.05;
  /** Whether stretches are chosen here at all: to cut the recording, or to make clips of it. */
  const selecting = !!(onTrimRange || onAddClip);
  const makeClip = () => {
    if (!onAddClip || clipIsWhole) return;
    onAddClip(clipRange.start, clipRange.end);
    setClip(null);
  };
  /** The recording's ayahs, for choosing a stretch by its first and last. */
  const ayahKeys = useMemo(() => ayahList(verses).map(ayah => ayah.key), [verses]);
  const chooseAyahs = (from: string, to: string) => {
    const chosen = ayahRangeWindow(verses, from, to, duration);
    if (!chosen) return;
    setClip({ url: audioUrl, ...chosen });
    onSeek(chosen.start);
  };
  const makeRef = useRef(makeClip);
  useEffect(() => { makeRef.current = makeClip; });
  /** Enter makes the selection a clip, unless a field or a button has the key. */
  useEffect(() => {
    if (!onAddClip) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== 'Enter' || e.defaultPrevented || el?.closest('input, textarea, select, button, [contenteditable="true"], [role="dialog"]')) return;
      e.preventDefault();
      makeRef.current();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onAddClip]);
  /**
   * I and O mark where a stretch starts and ends, at the playhead -- in the
   * nearest pause to it, where there is one -- so a recording can be marked
   * while it plays, nothing dragged. Each keeps the other end where it is.
   */
  const markRef = useRef((edge: 'start' | 'end') => { void edge; });
  useEffect(() => {
    markRef.current = edge => {
      const at = pauseNear(pauses, currentTime, 2) ?? currentTime;
      const from = edge === 'start' ? at : Math.min(clipRange.start, at - MIN_SEGMENT);
      const to = edge === 'end' ? at : Math.max(clipRange.end, at + MIN_SEGMENT);
      const whole = clipIsWhole;
      setClip({
        url: audioUrl,
        start: Math.max(0, edge === 'start' ? from : whole ? Math.max(0, at - 30) : from),
        end: Math.min(duration, edge === 'end' ? to : whole ? Math.min(duration, at + 30) : to),
      });
    };
  });
  useEffect(() => {
    if (!onAddClip) return;
    const key = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || el?.closest('input, textarea, select, [contenteditable="true"], [role="dialog"]')) return;
      const edge = e.code === 'KeyI' ? 'start' : e.code === 'KeyO' ? 'end' : null;
      if (!edge) return;
      e.preventDefault();
      markRef.current(edge);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onAddClip]);

  return (
    <section aria-label={t.timeline.label} className="shrink-0 border-t border-slate-800 bg-slate-900/70 backdrop-blur-sm">
      {/* Transport. Everything that controls time is on this bar, so there is
          one clock rather than a scrubber here and nudge buttons elsewhere. */}
      <div className="flex items-center gap-1.5 sm:gap-2 px-2 sm:px-3 py-2 border-b border-slate-800/70">
        <button
          onClick={onPlayPause}
          aria-label={isPlaying ? t.timeline.pauseRecitation : t.timeline.playRecitation}
          className="p-2 bg-gold hover:bg-gold-bright text-ink rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold-bright focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
        >
          {isPlaying ? <Pause className="w-4 h-4 fill-current" /> : <Play className="w-4 h-4 fill-current ml-0.5" />}
        </button>
        <button
          onClick={() => onSeek(passage?.start ?? 0)}
          aria-label={t.timeline.backToStart}
          title={t.timeline.backToStart}
          // Below `sm` the ruler is the way back: tapping 0:00 seeks there.
          className="hidden sm:inline-flex p-2 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors"
        >
          <RotateCcw className="w-4 h-4" />
        </button>

        <span className="font-mono text-xs text-slate-300 tabular-nums px-1 whitespace-nowrap">
          {clock(currentTime)} <span className="text-slate-400">/ {formatTime(length)}</span>
        </span>

        {/* Tap-to-sync lives on the timeline, next to the thing being marked --
            it used to sit in the far panel while the preview played opposite. */}
        <button
          onClick={onMarkHere}
          title={t.timeline.markAyahEndTitle}
          className="ms-1 flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold rounded-lg border border-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
        >
          <Zap className="w-3.5 h-3.5 text-amber-400" />
          <span className="hidden sm:inline">{t.timeline.markAyahEnd}</span>
          <kbd className="hidden md:inline font-mono text-[11px] text-slate-400 border border-slate-600 rounded px-1">B</kbd>
        </button>

        {/* Reviewing a match starts with the few captions it was least sure of,
            rather than a watch-through -- see `captionChecks`. */}
        {onNextToCheck && toCheck > 0 && (
          <button
            onClick={onNextToCheck}
            title={t.timeline.nextToCheckTitle(toCheck)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-amber-500/10 hover:bg-amber-500/20 text-amber-200 text-xs font-semibold rounded-full border border-amber-500/50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{t.timeline.nextToCheck(toCheck)}</span>
            <span className="sm:hidden tabular-nums">{toCheck}</span>
            <kbd className="hidden md:inline font-mono text-[11px] text-slate-400 border border-slate-600 rounded px-1">N</kbd>
          </button>
        )}

        {/* Next to marking because it changes what marking and dragging *do*.
            Its state has to be visible without hovering -- the same drag moves
            one block or twenty depending on it, and finding out afterwards is
            the whole complaint this answers. */}
        {/* Said as what it does rather than as "Linked" / "Unlinked". */}
        <label
          title={rippleEdits ? t.timeline.rippleOnTitle : t.timeline.rippleOffTitle}
          className="flex items-center gap-1.5 px-2 py-1.5 text-xs text-slate-300 rounded-lg cursor-pointer hover:bg-slate-800 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-gold"
        >
          <input
            type="checkbox"
            checked={rippleEdits}
            onChange={onToggleRippleEdits}
            aria-label={t.timeline.rippleLabel}
            className="w-4 h-4 accent-amber-500"
          />
          {rippleEdits ? <Link2 className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" /> : <Link2Off className="w-3.5 h-3.5" aria-hidden="true" />}
          <span className="hidden lg:inline" aria-hidden="true">{t.timeline.rippleLabel}</span>
        </label>

        {/* Trimming belongs beside marking: both are edits to where the audio
            starts and stops, and both are things you reach for repeatedly
            while working the timeline. */}
        {onTrim && (
          <button
            onClick={onTrim}
            title={t.timeline.trimAudioTitle}
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold rounded-lg border border-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <Scissors className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{t.timeline.trimAudio}</span>
            {trimHint && <span className="hidden md:inline font-mono text-[11px] text-slate-400" dir="ltr">{trimHint}</span>}
          </button>
        )}

        {exportSeconds !== undefined && <LengthReadout seconds={exportSeconds} />}

        {onEditAudio && (
          <button
            onClick={onEditAudio}
            title={t.editAudio.openTitle}
            className="flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-semibold rounded-lg border border-slate-700 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold"
          >
            <AudioLines className="w-3.5 h-3.5 text-amber-400" />
            <span className="hidden sm:inline">{t.editAudio.open}</span>
          </button>
        )}

        <span className="flex-1" />

        <button
          onClick={onToggleMute}
          aria-label={isMuted ? t.timeline.unmute : t.timeline.mute}
          title={isMuted ? t.timeline.unmute : t.timeline.mute}
          // A phone has its own volume keys, and the row needs the width.
          className="hidden sm:inline-flex p-1.5 text-slate-400 hover:text-slate-100 rounded-lg hover:bg-slate-800 transition-colors"
        >
          {isMuted ? <VolumeX className="w-4 h-4 text-red-400" /> : <Volume2 className="w-4 h-4" />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={isMuted ? 0 : volume}
          onChange={e => onVolume(parseFloat(e.target.value))}
          aria-label={t.timeline.volume}
          className="hidden sm:block w-16 accent-amber-500"
        />

        <span className="hidden md:inline text-xs text-slate-400">
          {waveformState === 'unavailable' && t.timeline.waveformUnavailable}
        </span>
        <button
          onClick={() => setZoom(zooms[zoomIndex - 1])}
          disabled={zoomIndex <= 0}
          aria-label={t.timeline.zoomOut}
          className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-lg border border-slate-700 transition-colors"
        >
          <ZoomOut className="w-3.5 h-3.5" />
        </button>
        <span className="hidden sm:inline font-mono text-xs text-slate-400 w-7 text-center" dir="ltr">{zoom}x</span>
        <button
          onClick={() => setZoom(zooms[zoomIndex + 1])}
          disabled={zoomIndex >= zooms.length - 1}
          aria-label={t.timeline.zoomIn}
          className="p-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-200 rounded-lg border border-slate-700 transition-colors"
        >
          <ZoomIn className="w-3.5 h-3.5" />
        </button>
      </div>

      {selecting && (!clipIsWhole || selectHint) && (
        clipIsWhole ? (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-1.5 border-b border-amber-500/30 bg-amber-500/[0.06]">
            <p className="text-xs text-amber-200">{t.clips.newTabHint}</p>
            {ayahKeys.length > 0 && <AyahRangePicker ayahs={ayahKeys} held={null} onAyahs={chooseAyahs} />}
          </div>
        ) : (
          <ClipSelectionBar
            start={clipRange.start}
            end={clipRange.end}
            origin={origin}
            label={clipLabel(verses, clipRange)}
            ayahs={ayahKeys}
            held={ayahsHeld(verses, clipRange)}
            onAyahs={chooseAyahs}
            snap={snap}
            onSnap={on => {
              setSnap(on);
              const snapped = on ? snapToAyahs(verses, clipRange.start, clipRange.end, duration) ?? snapToPauses(pauses, clipRange.start, clipRange.end) : null;
              if (snapped) setClip({ url: audioUrl, ...snapped });
            }}
            onRange={(start, end) => {
              const from = Math.max(0, Math.min(start, end));
              const to = Math.min(duration, Math.max(start, end, from + MIN_SEGMENT));
              setClip({ url: audioUrl, start: from, end: to });
              onSeek(from);
            }}
            makeText={onAddClip ? makeText ?? t.clips.makeAClip : undefined}
            onMake={onAddClip ? makeClip : undefined}
            keepLabel={onTrimRange && !selection ? t.timeline.keep(formatTime(clipRange.end - clipRange.start)) : undefined}
            onKeep={onTrimRange && !selection ? () => { onTrimRange(clipRange.start, clipRange.end); setClip(null); } : undefined}
            onReset={() => setClip(null)}
          />
        )
      )}

      {zoom > 1 && (
        <TimelineOverview
          start={viewStart}
          span={viewSpan}
          pauses={pauses}
          currentTime={currentTime}
          visible={visible}
          onJump={fraction => {
            const vp = viewportRef.current;
            if (vp) vp.scrollLeft = Math.max(0, fraction * vp.scrollWidth - vp.clientWidth / 2);
          }}
        />
      )}

      <div ref={viewportRef} dir="ltr" onScroll={measureVisible} className="overflow-x-auto overflow-y-hidden">
        <div ref={trackRef} className="relative select-none" style={{ width: `${zoom * 100}%` }}>
          {/* Clip handles.

              A strip of its own above the ruler, so grabbing one can never be
              confused with scrubbing, dragging an ayah edge or moving a
              background block. What falls outside is dimmed all the way down
              the timeline -- the cut has to be legible against the ayahs it
              will take with it, not just against its own row. */}
          {(onTrimRange || onAddClip) && (
            <div
              className="relative h-5 border-b border-slate-800/70 bg-slate-950/60 cursor-crosshair touch-none"
              title={t.clips.stripTitle}
              onPointerDown={e => {
                if (e.button !== 0) return;
                const at = xToTime(e.clientX);
                anchorRef.current = at;
                setClip({ url: audioUrl, start: at, end: Math.min(duration, at + MIN_SEGMENT) });
                setClipDrag('new');
                onSeek(at);
              }}
            >
              <span
                className="absolute inset-y-0 left-0 bg-slate-950/70 pointer-events-none"
                style={{ width: `${pct(clipRange.start)}%` }}
              />
              <span
                className="absolute inset-y-0 right-0 bg-slate-950/70 pointer-events-none"
                style={{ width: `${Math.max(0, 100 - pct(clipRange.end))}%` }}
              />
              <span
                className="absolute inset-y-0 border-x-2 border-gold/80 pointer-events-none"
                style={{ left: `${pct(clipRange.start)}%`, width: `${Math.max(0, pct(clipRange.end) - pct(clipRange.start))}%` }}
              />
              {(['start', 'end'] as const).map(edge => (
                <span
                  key={edge}
                  onPointerDown={e => {
                    e.stopPropagation();
                    setClipDrag(edge);
                    onSeek(xToTime(e.clientX));
                  }}
                  role="separator"
                  aria-label={edge === 'start' ? t.timeline.moveClipStart : t.timeline.moveClipEnd}
                  title={edge === 'start' ? t.timeline.dragClipStart : t.timeline.dragClipEnd}
                  className="absolute inset-y-0 -ml-2 w-4 cursor-ew-resize touch-none hover:bg-gold/40"
                  style={{ left: `${pct(edge === 'start' ? clipRange.start : clipRange.end)}%` }}
                />
              ))}
              <span className="absolute left-1 top-0 text-[9px] font-mono leading-5 text-slate-400 pointer-events-none">
                {clipIsWhole && onAddClip ? t.clips.stripHint : t.timeline.clip}
              </span>
            </div>
          )}
          {suggestions.length > 0 && onToggleSuggestion && (
            <div className="relative h-3 border-b border-slate-800/70 bg-slate-950/40" aria-label={t.clips.suggested}>
              {suggestions.map(each => (
                <button key={each.id} type="button" onClick={() => onToggleSuggestion(each.id)}
                  aria-pressed={each.ticked} title={`${each.label} · ${formatTime(each.end - each.start)}`}
                  className={`absolute top-0.5 bottom-0.5 rounded-sm border ${each.ticked ? 'bg-gold/70 border-gold' : 'border-dashed border-amber-400/60 hover:bg-amber-400/20'}`}
                  style={{ left: `${pct(each.start)}%`, width: `calc(${Math.max(0, pct(each.end) - pct(each.start))}% - 2px)` }} />
              ))}
            </div>
          )}
          {onMakeSuggestions && suggestions.some(each => each.ticked) && (
            <div className="flex px-1 py-0.5 border-b border-slate-800/70 bg-slate-950/40">
              {/* Held at the visible edge, however far the zoomed timeline is scrolled. */}
              <button type="button" onClick={onMakeSuggestions}
                className="sticky left-1 h-6 px-2.5 rounded-md bg-gold text-slate-950 text-[11px] font-bold hover:brightness-110">
                {t.clips.makeMany(suggestions.filter(each => each.ticked).length)}
              </button>
            </div>
          )}
          {/* Not Quran: what no caption was placed on, shaded down the whole
              timeline so what a cut takes is plain against the ayahs, and
              named in a lane of its own; a press there plays it. */}
          {notQuran.length > 0 && (
            <>
              {notQuran.map(each => (
                <span key={`shade-${each.start}`} aria-hidden
                  className="absolute inset-y-0 z-0 bg-red-500/[0.07] border-x border-red-400/30 pointer-events-none"
                  style={{ left: `${pct(each.start)}%`, width: `${Math.max(0, pct(each.end) - pct(each.start))}%` }} />
              ))}
              <div className="relative h-4 border-b border-slate-800/70 bg-slate-950/40" aria-label={t.timeline.notQuran}>
                {notQuran.map(each => (
                  <button key={each.start} type="button" onClick={() => onSeek(each.start)}
                    title={t.timeline.notQuranTitle(formatTime(each.end - each.start))}
                    className="absolute top-0.5 bottom-0.5 overflow-hidden rounded-sm border border-red-400/60 bg-[repeating-linear-gradient(135deg,rgba(248,113,113,0.35)_0_4px,transparent_4px_8px)] text-[9px] leading-3 font-semibold text-red-200 px-1 text-start whitespace-nowrap hover:bg-red-500/30"
                    style={{ left: `${pct(each.start)}%`, width: `calc(${Math.max(0, pct(each.end) - pct(each.start))}% - 2px)` }}>
                    {t.timeline.notQuran}
                  </button>
                ))}
              </div>
              {(onCutNotQuran || (onClipsWithoutNotQuran && notQuranClips > 0)) && (
                <div className="flex gap-1.5 px-1 py-0.5 border-b border-slate-800/70 bg-slate-950/40">
                  {/* Held at the visible edge, however far the zoomed timeline is scrolled. */}
                  <div className="sticky left-1 flex gap-1.5">
                    {onCutNotQuran && (
                      <button type="button" onClick={onCutNotQuran}
                        className="h-6 px-2.5 rounded-md border border-red-400/60 text-red-200 text-[11px] font-bold hover:bg-red-500/20">
                        {t.timeline.cutNotQuran(notQuran.length)}
                      </button>
                    )}
                    {onClipsWithoutNotQuran && notQuranClips > 0 && (
                      <button type="button" onClick={onClipsWithoutNotQuran}
                        className="h-6 px-2.5 rounded-md bg-gold text-slate-950 text-[11px] font-bold hover:brightness-110">
                        {t.timeline.clipsWithoutNotQuran(notQuranClips)}
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
          {/* Ruler. Click or drag anywhere along it to move the playhead --
              the tick labels are inert so a click near "10.0s" scrubs rather
              than landing on the label and doing nothing. */}
          <div
            className="relative h-5 border-b border-slate-800/70 cursor-ew-resize touch-none"
            role="slider"
            aria-label={t.timeline.playhead}
            aria-valuemin={Math.round(viewStart)}
            aria-valuemax={Math.round(viewStart + viewSpan)}
            aria-valuenow={Math.round(currentTime)}
            aria-valuetext={clock(currentTime)}
            tabIndex={0}
            onPointerDown={e => {
              // Seek first. Capture is what keeps a drag alive once the pointer
              // leaves the 20px strip, but it is also the one call here that can
              // throw -- and a throw before the seek would lose the click.
              scrubbingRef.current = true;
              onSeek(xToTime(e.clientX));
              try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* drag ends at the strip edge */ }
            }}
            onPointerMove={e => { if (scrubbingRef.current) onSeek(xToTime(e.clientX)); }}
            onPointerUp={e => {
              scrubbingRef.current = false;
              try { e.currentTarget.releasePointerCapture(e.pointerId); } catch { /* never captured */ }
            }}
            onPointerCancel={() => { scrubbingRef.current = false; }}
            onKeyDown={e => {
              const step = e.shiftKey ? 1 : 0.1;
              if (e.key === 'ArrowLeft') { e.preventDefault(); onSeek(Math.max(viewStart, currentTime - step)); }
              if (e.key === 'ArrowRight') { e.preventDefault(); onSeek(Math.min(viewStart + viewSpan, currentTime + step)); }
            }}
          >
            {ticks.map(t => (
              <span
                key={t}
                className="absolute top-0 bottom-0 border-l border-slate-800 pl-1 text-[9px] font-mono text-slate-400 leading-5 whitespace-nowrap pointer-events-none"
                style={{ left: `${pct(t)}%` }}
              >
                {clock(t)}
              </span>
            ))}
            {/* The end, labelled at the edge: the ticks fall on round numbers,
                so the last one stopped short and the timeline's full length
                could not be read anywhere. */}
            <span
              className="absolute top-0 bottom-0 -translate-x-full border-r border-slate-700 pr-1 text-[9px] font-mono text-slate-300 leading-5 whitespace-nowrap pointer-events-none"
              style={{ left: `${Math.min(100, pct(origin + length))}%` }}
            >
              {formatTime(length)}
            </span>
            <span
              className="absolute inset-y-0 -ml-px w-0.5 bg-lapis-bright pointer-events-none"
              style={{ left: `${pct(currentTime)}%` }}
            />
          </div>

          {/* Background lane.

              Each block is where one clip plays. In the automatic modes it is
              read-only -- the times come from the ayahs or a timer, so there is
              nothing to drag. Once a block is dragged the layout is baked to a
              hand-cut lane and stays where it is put. Empty space is a real
              gap: nothing plays there and the frame falls back to its gradient.
              Not on a phone, where the timeline is a slim strip under the
              pinned preview and the blocks are too small to place by touch. */}
          {lane.length > 0 && (
            <div
              className="relative h-7 border-b border-slate-800/70 bg-slate-950/40 max-lg:hidden"
              aria-label={t.timeline.backgrounds}
              onPointerDown={e => { if (e.target === e.currentTarget) onSelectBackground?.(null); }}
            >
              {lane.map((seg, i) => {
                const left = pct(seg.start);
                const width = Math.max(0, pct(seg.end) - left);
                const editable = Boolean(onMoveBackground && onResizeBackground);
                const active = selectedBackground === i;
                const span = seg.end - seg.start;
                const clipLength = playedLength(seg.url);
                const times = repeatCount(span, clipLength);
                // Where the footage starts over, in the block's own width. Only
                // whole restarts are marked -- the tail of the last pass is
                // where the block ends, which the edge already shows -- and a
                // block chopped into more marks than it has pixels is noise, so
                // past a point they are dropped and the count alone says it.
                const restarts = times > 1 && clipLength
                  ? Array.from({ length: Math.floor(span / clipLength) }, (_, k) => ((k + 1) * clipLength) / span)
                      .filter(fraction => fraction < 0.995)
                  : [];
                return (
                  <div
                    key={`${seg.url}-${i}`}
                    title={`${nameOf(seg.url)} · ${clock(seg.start)} – ${clock(seg.end)}${
                      clipLength ? ` · ${t.timeline.clipLength(formatClipLength(clipLength))}` : ''
                    }${times > 1 ? ` · ${t.timeline.clipRepeats(String(times))}` : ''}${
                      editable ? t.timeline.dragToEdit : ''
                    }`}
                    onPointerDown={e => {
                      onSelectBackground?.(i);
                      if (!editable) return;
                      e.stopPropagation();
                      beginBgDrag(i, 'move', xToTime(e.clientX) - seg.start);
                    }}
                    className={`absolute inset-y-0.5 rounded-sm border overflow-hidden flex items-center touch-none ${
                      editable ? 'cursor-grab active:cursor-grabbing' : ''
                    } ${
                      active
                        ? 'border-lapis-bright bg-lapis-bright/30 ring-1 ring-lapis-bright/60 z-10'
                        : 'border-lapis-bright/40 bg-lapis-bright/15 hover:bg-lapis-bright/25'
                    }`}
                    style={{ left: `${left}%`, width: `max(${width}%, 2px)` }}
                  >
                    <span className="px-1 text-[9px] leading-none text-slate-300 truncate pointer-events-none">
                      {nameOf(seg.url)}
                    </span>

                    {/* Where the clip begins again. Dashed rather than solid so
                        it never reads as a block boundary: the same footage
                        continues across it. */}
                    {restarts.length <= 40 && restarts.map((fraction, k) => (
                      <span
                        key={`loop-${k}`}
                        aria-hidden="true"
                        className="absolute inset-y-0 w-px pointer-events-none bg-[repeating-linear-gradient(to_bottom,rgb(148_163_184/0.85)_0_3px,transparent_3px_6px)]"
                        style={{ left: `${fraction * 100}%` }}
                      />
                    ))}

                    {/* How many times over, for a block too narrow to count the
                        marks in -- and the only indication left once there are
                        more of them than pixels. */}
                    {times > 1 && width > 6 && (
                      <span
                        dir="ltr"
                        aria-label={t.timeline.clipRepeatsAria(nameOf(seg.url), String(times))}
                        className="absolute end-1 top-1/2 -translate-y-1/2 px-1 rounded-sm bg-slate-950/70 text-[9px] leading-none py-0.5 text-slate-300 pointer-events-none"
                      >
                        ×{times}
                      </span>
                    )}

                    {/* Resize handles, inside the block and above the body drag
                        so grabbing an edge never turns into a move. */}
                    {editable && (['start', 'end'] as const).map(edge => (
                      <span
                        key={edge}
                        onPointerDown={e => {
                          e.stopPropagation();
                          onSelectBackground?.(i);
                          beginBgDrag(i, edge, 0);
                        }}
                        role="separator"
                        aria-label={
                          edge === 'start'
                            ? t.timeline.moveStartOf(nameOf(seg.url))
                            : t.timeline.moveEndOf(nameOf(seg.url))
                        }
                        className={`absolute inset-y-0 w-2 cursor-ew-resize touch-none hover:bg-lapis-bright/60 ${
                          edge === 'start' ? 'left-0' : 'right-0'
                        }`}
                      />
                    ))}
                  </div>
                );
              })}
            </div>
          )}

          {/* Waveform + ayah blocks. Clicking empty track seeks. */}
          <div
            className="relative h-14 lg:h-20 touch-none cursor-text"
            onPointerDown={e => { if (e.target === e.currentTarget) onSeek(xToTime(e.clientX)); }}
          >
            <Waveform peaks={waveform?.peaks ?? null} first={waveSlice?.first ?? 0} last={waveSlice?.last ?? 0} zoom={zoom} />
            {/* Said where the waveform will be, held at the visible edge however far the track is scrolled:
                a long recording takes a while to read, and an empty lane looked like nothing was happening. */}
            {waveformState === 'loading' && (
              <div role="status" className="sticky left-2 z-10 mt-1.5 inline-flex items-center gap-1.5 rounded-md border border-amber-500/30 bg-slate-950/85 px-2 py-1 text-[11px] text-amber-300 pointer-events-none">
                <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden />
                {t.timeline.readingWaveform}
              </div>
            )}

            {loading && (
              <TimelineSkeleton
                spans={verses.map(verse => ({
                  left: pct(verse.startTime),
                  width: Math.max(0.4, pct(verse.endTime) - pct(verse.startTime))
                }))}
              />
            )}

            {!loading && verses.map((verse, i) => {
              const left = pct(verse.startTime);
              // Its own length, never a share of the track: a floor of 0.4% was 8 s of a long recording at 16x, over the next caption.
              const width = Math.max(0, pct(verse.endTime) - left);
              const active = i === selectedIndex;
              const flagged = captionChecks(verse).length > 0;
              return (
                <div
                  key={`${verse.verseKey}-${i}`}
                  className={`absolute top-1 bottom-1 rounded-md border overflow-hidden transition-colors ${verse.repeat ? 'border-dashed' : ''} ${
                    active
                      ? 'bg-gold/25 border-gold ring-1 ring-gold/50 z-10'
                      : 'bg-slate-800/55 border-slate-600 hover:bg-slate-700/60'
                  } ${reorderDrag.dragging?.from === i ? 'opacity-40' : ''}`}
                  style={{ left: `${left}%`, width: `max(${width}%, 2px)` }}
                >
                  <button
                    onPointerDown={e => { if (e.button === 0) reorderDrag.begin(i, e.clientX); }}
                    onClick={() => {
                      if (reorderDrag.consumeClick()) return;
                      onSelect(i);
                      onSeek(verse.startTime);
                    }}
                    title={`${verse.verseKey} · ${formatTime(verse.endTime - verse.startTime)}${flagged ? ` · ${t.timeline.toCheck}` : ''}${onReorder ? ` · ${t.timeline.dragToReorder}` : ''}`}
                    className="absolute inset-0 px-2 flex flex-col justify-center items-start text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-gold-bright"
                  >
                    <CaptionLabel verse={verse} active={active} />
                    <CaptionText verse={verse} />
                    {flagged && <CheckMark label={t.timeline.toCheck} />}
                  </button>

                  {/* Grab strips. Inside the block so they can never be orphaned
                      from it, and above the seek surface so a drag never seeks. */}
                  <span
                    onPointerDown={e => { e.stopPropagation(); onSelect(i); setDrag({ index: i, edge: 'startTime' }); }}
                    role="separator"
                    aria-label={t.timeline.moveStartOf(verse.verseKey)}
                    className="absolute inset-y-0 left-0 w-2 pointer-coarse:w-4 cursor-ew-resize touch-none hover:bg-gold/50"
                  />
                  <span
                    onPointerDown={e => { e.stopPropagation(); onSelect(i); setDrag({ index: i, edge: 'endTime' }); }}
                    role="separator"
                    aria-label={t.timeline.moveEndOf(verse.verseKey)}
                    className="absolute inset-y-0 right-0 w-2 pointer-coarse:w-4 cursor-ew-resize touch-none hover:bg-gold/50"
                  />
                </div>
              );
            })}

            {/* Where a dragged block will land. */}
            {reorderDrag.dragging && (
              <span
                aria-hidden
                className="absolute inset-y-0 -ml-px w-1 rounded bg-amber-400 shadow-[0_0_8px_rgba(251,191,36,0.8)] pointer-events-none z-30"
                style={{ left: `${pct(dropMarker(verses, reorderDrag.dragging.from, reorderDrag.dragging.to))}%` }}
              />
            )}

            {/* The recording either side of a reciter's passage: shown, so an
                edge can be dragged into it, but not part of the clip. */}
            {passage && (
              <>
                <span
                  className="absolute inset-y-0 left-0 bg-slate-950/65 pointer-events-none z-10"
                  style={{ width: `${Math.max(0, pct(passage.start))}%` }}
                />
                <span
                  className="absolute inset-y-0 right-0 bg-slate-950/65 pointer-events-none z-10"
                  style={{ width: `${Math.max(0, 100 - pct(passage.end))}%` }}
                />
              </>
            )}

            {/* What the clip handles above would cut away. */}
            {(onTrimRange || onAddClip) && !clipIsWhole && (
              <>
                <span
                  className="absolute inset-y-0 left-0 bg-slate-950/65 pointer-events-none z-10"
                  style={{ width: `${pct(clipRange.start)}%` }}
                />
                <span
                  className="absolute inset-y-0 right-0 bg-slate-950/65 pointer-events-none z-10"
                  style={{ width: `${Math.max(0, 100 - pct(clipRange.end))}%` }}
                />
              </>
            )}

            {/* Playhead */}
            <span
              className="absolute inset-y-0 -ml-px w-0.5 bg-lapis-bright pointer-events-none z-20 shadow-[0_0_7px_rgba(109,149,224,0.8)]"
              style={{ left: `${pct(currentTime)}%` }}
            />
          </div>
        </div>
      </div>

      {verses.length === 0 && !loading && (
        <p className="px-3 py-4 text-[11px] text-slate-400 text-center">{t.timeline.empty}</p>
      )}
    </section>
  );
};

/** Static peak bars. Redrawn only when the peaks change. */
/** Widest canvas to allocate. 8x zoom on a wide screen lands well inside this. */
const MAX_WAVEFORM_CANVAS = 16_384;

/**
 * `first` and `last` are the buckets at the track's two edges -- fractional,
 * and past either end of the peaks where the view runs off the file.
 */
const Waveform = React.memo(function Waveform({ peaks, first, last, zoom }: {
  peaks: Float32Array | null; first: number; last: number; zoom: number;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  // Follows the zoom, because the track is `zoom * 100%` wide: a fixed canvas
  // is stretched by the browser, so zooming in used to magnify the same coarse
  // drawing rather than reveal anything.
  const width = Math.min(MAX_WAVEFORM_CANVAS, Math.round(1800 * zoom));
  const palette = usePalette();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!peaks || peaks.length === 0) return;
    // The scheme's muted text, faded: it was a fixed purple-grey, which on a
    // light scheme's paper all but vanished.
    ctx.fillStyle = paletteColor('--p-muted', '#948aa8');
    ctx.globalAlpha = 0.45;
    const mid = height / 2;

    // One filled column per canvas pixel, each the loudest of the buckets that
    // land in it. Drawing one bar per bucket instead meant that once buckets
    // outnumbered pixels -- which is now the normal case -- every bar was
    // clamped to a minimum width and painted over its neighbours, so a quiet
    // bucket was simply overwritten by the loud one beside it. That is the
    // mechanism that filled pauses in and moved the dips.
    const perPixel = (last - first) / width;
    for (let x = 0; x < width; x++) {
      const from = Math.floor(first + x * perPixel);
      const to = Math.max(from + 1, Math.floor(first + (x + 1) * perPixel));
      let peak = 0;
      for (let i = Math.max(0, from); i < to && i < peaks.length; i++) {
        if (peaks[i] > peak) peak = peaks[i];
      }
      const h = Math.max(0.5, peak * mid * 0.92);
      ctx.fillRect(x, mid - h, 1, h * 2);
    }
    ctx.globalAlpha = 1;
  }, [peaks, first, last, width, palette]);

  return <canvas ref={canvasRef} width={width} height={80} className="absolute inset-0 w-full h-full" />;
});
