'use client';

import React from 'react';
import { Check, HardDrive, ListChecks, Mic, Plus, Trash2 } from 'lucide-react';
import { clipColour } from '@/lib/clipColours';
import { clipSurahName, libraryOf, type ExportedClip, type LibraryClip, type LibraryProject, type LibraryRecording } from '@/lib/projectLibrary';
import { projectLength } from '@/lib/projectSearch';
import { formatStamp } from '@/lib/stamp';
import { useLocale, useT } from './LocaleProvider';
import { ConfirmDialog } from './ConfirmDialog';
import { RiwayahChip } from './RiwayahChip';
import { isWarsh } from '@/lib/riwayah';
import type { VerseData } from '@/lib/quranData';

/** Whether a recording's captions are Warsh. */
const inWarsh = (recording: LibraryRecording) =>
  Array.isArray(recording.project.versesJson) && isWarsh(recording.project.versesJson as VerseData[]);

export interface OpenRequest {
  project: LibraryProject;
  /** The clip to open, or null for the whole recording. */
  clipId: string | null;
  /** Open ready to choose the next clip's stretch. */
  newClip?: boolean;
}

interface RecordingLibraryProps {
  projects: LibraryProject[];
  done: ExportedClip[];
  onOpen: (request: OpenRequest) => void;
  onRemove: (recordings: LibraryRecording[]) => void;
  /** Deletes one clip cut from an uploaded recording, which is a project of its own; the recording and its other clips stay. */
  onRemoveClip?: (projectId: string) => void;
  /** The recordings being removed right now, by key. */
  removing: ReadonlySet<string>;
}

const ayahRange = (clip: Pick<LibraryClip, 'surahNumber' | 'first' | 'last'>) =>
  !clip.first ? '' : clip.first === clip.last ? `${clip.surahNumber}:${clip.first}` : `${clip.surahNumber}:${clip.first}–${clip.last}`;

/** When a clip was made and last exported, the year left out on the card and given in full on hover. */
const ClipDates: React.FC<{ clip: LibraryClip }> = ({ clip }) => {
  const t = useT();
  const { locale } = useLocale();
  return (
    <span className="mt-0.5 block font-sans text-[10px] leading-snug text-slate-400"
      title={[t.library.made(formatStamp(clip.madeAt, locale)), clip.exportedAt ? t.library.exportedOn(formatStamp(clip.exportedAt, locale)) : '']
        .filter(Boolean).join('\n')}>
      <span className="block whitespace-nowrap">{t.library.made(formatStamp(clip.madeAt, locale, true))}</span>
      {clip.exportedAt && <span className="block whitespace-nowrap text-emerald-300/80">{t.library.exportedOn(formatStamp(clip.exportedAt, locale, true))}</span>}
    </span>
  );
};

/** A clip as a small 9:16 card: its surah, its ayahs, when it was made and exported, and a tick once exported. */
const ClipCard: React.FC<{
  clip: LibraryClip; surahArabic: string; caption?: string; size: 'large' | 'small'; onOpen: () => void; onRemove?: () => void;
}> = ({ clip, surahArabic, caption, size, onOpen, onRemove }) => {
  const t = useT();
  if (!onRemove) return <ClipCardFace clip={clip} surahArabic={surahArabic} caption={caption} size={size} onOpen={onOpen} />;
  return (
    <span className="relative shrink-0">
      <ClipCardFace clip={clip} surahArabic={surahArabic} caption={caption} size={size} onOpen={onOpen} />
      <button type="button" onClick={onRemove} aria-label={t.clips.remove(t.clips.name(clip.number))} title={t.clips.remove(t.clips.name(clip.number))}
        className="absolute bottom-1 end-0 p-1 rounded text-slate-500 hover:text-red-300 hover:bg-slate-800">
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    </span>
  );
};

/** The card itself: opens the clip. */
const ClipCardFace: React.FC<{
  clip: LibraryClip; surahArabic: string; caption?: string; size: 'large' | 'small'; onOpen: () => void;
}> = ({ clip, surahArabic, caption, size, onOpen }) => {
  const t = useT();
  const large = size === 'large';
  return (
    <button type="button" onClick={onOpen} className={`group shrink-0 text-start w-28 focus-visible:outline-none`}
      title={t.clips.openTitle(t.clips.name(clip.number))}>
      <span className={`relative block ${large ? 'h-[170px]' : 'h-[112px]'} rounded-lg border-2 overflow-hidden bg-[radial-gradient(120%_70%_at_50%_110%,#123247,#08162a_55%,#050b18)] transition-transform group-hover:-translate-y-0.5 group-focus-visible:ring-2 group-focus-visible:ring-amber-400 ${
        clip.exported ? 'border-emerald-400' : 'border-dashed border-slate-600 opacity-80'
      }`}>
        <span className={`absolute inset-x-1 ${large ? 'top-14 text-base' : 'top-9 text-xs'} text-center font-display text-slate-100`} dir="rtl">{surahArabic}</span>
        <span className={`absolute inset-x-2 ${large ? 'top-[88px]' : 'top-[60px]'} h-0.5 rounded bg-slate-300/50`} />
        <span className={`absolute ${large ? 'inset-x-5 top-[96px]' : 'inset-x-3.5 top-[66px]'} h-0.5 rounded bg-slate-300/30`} />
        <span className={`absolute top-1.5 start-1.5 w-2 h-2 rounded-sm ${clipColour(clip.number - 1).dot}`} />
        {clip.exported && <Check className="absolute top-1 end-1 w-3.5 h-3.5 text-emerald-400" aria-label={t.clips.exported} />}
      </span>
      <span className={`mt-1 block font-semibold text-slate-100 ${large ? 'text-xs' : 'text-[11px]'}`}>{t.clips.name(clip.number)}</span>
      <span className="block font-mono text-[10px] text-gold" dir="ltr">{ayahRange(clip)}</span>
      {caption && <span className="block text-[10px] text-slate-400 truncate">{caption}</span>}
      <ClipDates clip={clip} />
    </button>
  );
};

/** Which ayahs of the surah are in a clip: a cell per ayah, in its first clip's colour. */
const SurahCoverage: React.FC<{ recording: LibraryRecording }> = ({ recording }) => {
  const t = useT();
  const total = recording.coverage.length;
  if (!total) return null;
  const clipped = recording.coverage.filter(cell => cell.length > 0).length;
  const s = recording.surahNumber;
  return (
    <div className="max-w-2xl">
      <div className="flex h-3 rounded overflow-hidden border border-slate-800 bg-slate-900" dir="ltr" role="img" aria-label={t.clips.coverage(clipped, total)}>
        {recording.coverage.map((cell, i) => (
          <span key={i} title={`${s}:${i + 1}${cell.length ? ` · ${cell.map(n => t.clips.name(n)).join(', ')}` : ''}`}
            className={`flex-1 ${cell.length ? clipColour(cell[0] - 1).dot : ''}`} />
        ))}
      </div>
      <div className="mt-1 flex justify-between gap-2 font-mono text-[10px] text-slate-400" dir="ltr">
        <span>{s}:1</span>
        <span className="font-sans text-slate-300">{t.clips.coverage(clipped, total)}</span>
        <span>{s}:{total}</span>
      </div>
    </div>
  );
};

/** A recording's name, its file or reciter and folder, where it is from, when, and how many of its clips are exported. */
const RecordingHead: React.FC<{ recording: LibraryRecording; select?: { selected: boolean; onToggle: () => void }; warsh?: boolean }> = ({ recording, select, warsh }) => {
  const t = useT();
  const { locale } = useLocale();
  const exported = recording.clips.filter(clip => clip.exported).length;
  return (
    <>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        {select && (
          <input type="checkbox" checked={select.selected} onChange={select.onToggle}
            aria-label={t.library.selectRecording(recording.surahNameEnglish)}
            className="self-center w-4 h-4 accent-amber-500 cursor-pointer" />
        )}
        <span className="text-[15px] font-semibold text-slate-100">{recording.surahNameEnglish}</span>
        {warsh !== undefined && <span className="self-center"><RiwayahChip warsh={warsh} /></span>}
        {recording.artist && <span className="text-[13px] font-semibold text-amber-300" dir="auto" title={t.library.artistTitle}>{recording.artist}</span>}
        {recording.folder && <span className="font-mono text-xs text-slate-300 truncate" dir="auto" title={t.library.folderTitle}>{recording.folder}/</span>}
        {recording.source &&<span className="font-mono text-xs text-slate-400 truncate" dir="auto">{recording.source}</span>}
      </div>
      <div className="flex flex-wrap gap-x-3 font-mono text-[11px] text-slate-400">
        <span>{t.library.created(formatStamp(recording.createdAt, locale))}</span>
        {recording.updatedAt !== recording.createdAt && <span>{t.library.edited(formatStamp(recording.updatedAt, locale))}</span>}
      </div>
      <div className="flex flex-wrap gap-2 text-[11px]">
        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full border border-slate-700 text-slate-300">
          {recording.kind === 'upload' ? <HardDrive className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
          {recording.kind === 'upload' ? t.library.yourRecording : t.library.builtInReciter}
        </span>
        {exported > 0 && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-emerald-500/40 text-emerald-300">
            <Check className="w-3 h-3" />{t.library.exportedCount(exported)}
          </span>
        )}
      </div>
    </>
  );
};

/** One recording: what it is, which ayahs are clipped, its clips, and opening it. */
const RecordingRow: React.FC<{
  recording: LibraryRecording; removing: boolean; onOpen: RecordingLibraryProps['onOpen']; onRemove: () => void;
  select?: { selected: boolean; onToggle: () => void };
  onRemoveClip?: (clip: LibraryClip) => void;
  /** Its riwayah, named once any recording here is Warsh. */
  warsh?: boolean;
}> = ({ recording, removing, onOpen, onRemove, select, onRemoveClip, warsh }) => {
  const t = useT();
  const length = projectLength(recording.duration);
  const projectOf = (clip: LibraryClip) => recording.projects.find(p => p.id === clip.projectId) ?? recording.project;
  return (
    <li className={`grid grid-cols-1 md:grid-cols-[9rem_minmax(0,1fr)_auto] gap-4 py-4 border-t border-slate-800 ${select?.selected ? 'bg-amber-500/5' : ''}`}>
      <div className="hidden md:flex flex-col justify-between h-24 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5">
        <span className="font-display text-lg text-amber-300" dir="rtl">{recording.surahNameArabic}</span>
        <span className="font-mono text-[11px] text-slate-400" dir="ltr">{length ?? ''}</span>
      </div>
      <div className="min-w-0 flex flex-col gap-2">
        <RecordingHead recording={recording} select={select} warsh={warsh} />
        <SurahCoverage recording={recording} />
        <div className="flex gap-2.5 overflow-x-auto pb-1">
          {recording.clips.map(clip => (
            <ClipCard key={`${clip.projectId}:${clip.clipId}`} clip={clip} surahArabic={clipSurahName(clip, recording).arabic} size="small"
              onOpen={() => onOpen({ project: projectOf(clip), clipId: clip.clipId })}
              // A clip of an upload that is a project of its own; not a window of the old layout, nor a reciter's passage.
              onRemove={onRemoveClip && recording.kind === 'upload' && clip.clipId === null ? () => onRemoveClip(clip) : undefined} />
          ))}
          <button type="button" onClick={() => onOpen({ project: recording.project, clipId: null, newClip: true })}
            className="shrink-0 w-24 text-start focus-visible:outline-none group">
            <span className="flex items-center justify-center h-[112px] rounded-lg border-2 border-dashed border-slate-600 text-amber-400 group-hover:border-amber-500 group-focus-visible:ring-2 group-focus-visible:ring-amber-400">
              <Plus className="w-5 h-5" />
            </span>
            <span className="mt-1 block text-[11px] font-semibold text-amber-400">{t.clips.newTab}</span>
          </button>
        </div>
      </div>
      <div className="flex md:flex-col gap-2 md:w-32">
        <button type="button" onClick={() => onOpen({ project: recording.project, clipId: null })}
          className="h-9 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-[13px] font-bold">
          {t.library.open}
        </button>
        <button type="button" onClick={onRemove} disabled={removing}
          className="h-9 px-3 rounded-lg border border-slate-700 text-[12px] font-semibold text-slate-400 hover:text-red-300 hover:border-red-500/40 inline-flex items-center justify-center gap-1.5 disabled:opacity-50">
          <Trash2 className="w-3.5 h-3.5" />{t.library.remove}
        </button>
      </div>
    </li>
  );
};

/** Choosing recordings to remove together: Select, then how many are chosen, all or none, Remove and Cancel. */
const SelectControls: React.FC<{
  recordings: LibraryRecording[]; selected: ReadonlySet<string> | null; chosen: LibraryRecording[]; busy: boolean;
  onSelect: (keys: ReadonlySet<string> | null) => void; onRemove: () => void;
}> = ({ recordings, selected, chosen, busy, onSelect: setSelected, onRemove }) => {
  const t = useT();
  const allChosen = chosen.length === recordings.length;
  return (
    <>
      {selected ? (
        <>
          <span className="text-xs text-slate-400">{t.library.selectedCount(chosen.length)}</span>
          <button type="button" onClick={() => setSelected(allChosen ? new Set() : new Set(recordings.map(recording => recording.key)))}
            className="h-8 px-3 rounded-lg border border-slate-700 text-[12px] font-semibold text-slate-200 hover:bg-slate-800">
            {allChosen ? t.library.selectNone : t.library.selectAll}
          </button>
          <button type="button" disabled={!chosen.length || busy}
            onClick={onRemove}
            className="h-8 px-3 rounded-lg border border-red-500/40 text-[12px] font-semibold text-red-300 hover:bg-red-500/10 inline-flex items-center gap-1.5 disabled:opacity-50">
            <Trash2 className="w-3.5 h-3.5" />{t.library.removeSelected(chosen.length)}
          </button>
          <button type="button" onClick={() => setSelected(null)}
            className="h-8 px-3 rounded-lg text-[12px] font-semibold text-slate-400 hover:text-slate-100">
            {t.common.cancel}
          </button>
        </>
      ) : recordings.length > 1 && (
        <button type="button" onClick={() => setSelected(new Set())}
          className="h-8 px-3 rounded-lg border border-slate-700 text-[12px] font-semibold text-slate-200 hover:bg-slate-800 inline-flex items-center gap-1.5">
          <ListChecks className="w-3.5 h-3.5" />{t.library.select}
        </button>
      )}
    </>
  );
};

/**
 * Projects as a library of recordings (`projectLibrary.ts`): the latest clips
 * first, after Video-Clipper's shorts, then each recording once with every
 * clip made from it and which ayahs of its surah are clipped already -- so a
 * long recording on this computer is opened again, not uploaded and cut again.
 */
/** Asks before a clip is deleted from its card. */
const RemoveClipConfirm: React.FC<{ clip: LibraryClip | null; onRemove?: (projectId: string) => void; onDone: () => void }> = ({ clip, onRemove, onDone }) => {
  const t = useT();
  return (
    <ConfirmDialog
      isOpen={clip !== null}
      title={clip ? t.clips.remove(t.clips.name(clip.number)) : ''}
      message={t.clips.removeMessage}
      confirmLabel={t.clips.removeConfirm}
      onConfirm={() => { if (clip) onRemove?.(clip.projectId); onDone(); }}
      onCancel={onDone}
    />
  );
};

export const RecordingLibrary: React.FC<RecordingLibraryProps> = ({ projects, done, onOpen, onRemove, onRemoveClip, removing }) => {
  const t = useT();
  /** The clip asked to be deleted, until that is confirmed or cancelled. */
  const [removingClip, setRemovingClip] = React.useState<LibraryClip | null>(null);
  const { recordings, latestClips } = libraryOf(projects, done);
  /** Choosing recordings to remove together: null when not choosing, else the keys chosen. */
  const [selected, setSelected] = React.useState<ReadonlySet<string> | null>(null);
  const toggle = (key: string) => setSelected(prev => {
    const next = new Set(prev);
    if (!next.delete(key)) next.add(key);
    return next;
  });
  // Only what is listed: a search may have hidden some of what was chosen.
  const chosen = selected ? recordings.filter(recording => selected.has(recording.key)) : [];
  const anyWarsh = recordings.some(inWarsh);
  return (
    <div className="flex flex-col gap-6">
      {latestClips.length > 0 && (
        <section aria-label={t.library.latest}>
          <h4 className="font-display text-2xl text-slate-100 mb-3">{t.library.latest}</h4>
          <div className="flex gap-3 overflow-x-auto pb-1">
            {latestClips.slice(0, 10).map(clip => (
              <ClipCard key={`${clip.projectId}:${clip.clipId}`} clip={clip} surahArabic={clipSurahName(clip, clip.recording).arabic} size="large"
                caption={clipSurahName(clip, clip.recording).english}
                onOpen={() => onOpen({ project: clip.recording.projects.find(p => p.id === clip.projectId) ?? clip.recording.project, clipId: clip.clipId })} />
            ))}
          </div>
        </section>
      )}
      <section aria-label={t.library.recordings}>
        <div className="flex flex-wrap items-center gap-2">
          <h4 className="font-display text-2xl text-slate-100 me-auto">{t.library.recordings}</h4>
          <SelectControls recordings={recordings} selected={selected} chosen={chosen} busy={removing.size > 0}
            onSelect={setSelected} onRemove={() => { onRemove(chosen); setSelected(null); }} />
        </div>
        <p className="mt-0.5 mb-2 text-xs text-slate-400">{t.library.recordingsNote}</p>
        <ul>
          {recordings.map(recording => (
            <RecordingRow key={recording.key} recording={recording} warsh={anyWarsh ? inWarsh(recording) : undefined} removing={removing.has(recording.key)}
              onOpen={onOpen} onRemove={() => onRemove([recording])} onRemoveClip={onRemoveClip ? setRemovingClip : undefined}
              select={selected ? { selected: selected.has(recording.key), onToggle: () => toggle(recording.key) } : undefined} />
          ))}
        </ul>
      </section>
      <RemoveClipConfirm clip={removingClip} onRemove={onRemoveClip} onDone={() => setRemovingClip(null)} />
    </div>
  );
};
