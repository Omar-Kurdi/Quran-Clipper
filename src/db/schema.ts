import { pgTable, text, timestamp, integer, boolean, jsonb } from 'drizzle-orm/pg-core';
import { FONT_ARABIC_DEFAULT } from '@/lib/quranData';

export const projects = pgTable('projects', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  surahNumber: integer('surah_number').notNull(),
  surahNameArabic: text('surah_name_arabic').notNull(),
  surahNameEnglish: text('surah_name_english').notNull(),
  ayahStart: integer('ayah_start').notNull(),
  ayahEnd: integer('ayah_end').notNull(),
  reciterId: text('reciter_id').notNull(),
  reciterName: text('reciter_name').notNull(),
  audioUrl: text('audio_url').notNull(),
  audioDuration: text('audio_duration'),

  /**
   * What makes a project built from an uploaded recitation openable again.
   * All three are empty or null for a built-in reciter.
   *
   * `audioUrl` is a `blob:` url for an upload and dies with the tab, so it
   * cannot be the answer on its own. `audioKey` addresses the audio itself in
   * the browser's IndexedDB -- keyed by the recording rather than by the
   * project, since several projects can be cut from one upload. If that has
   * been evicted, `audioFileName` says which file to ask for and `trimWindow`
   * says where in it this project's audio sits, which together rebuild exactly
   * the clip the saved timeline was written against.
   */
  audioFileName: text('audio_file_name').default(''),
  audioKey: text('audio_key').default(''),
  trimWindow: jsonb('trim_window').$type<{ start: number; end: number; cuts?: { start: number; end: number }[] } | null>(),
  /**
   * The clips cut from an upload, each a window on its recording's clock with
   * whatever look it has of its own (`recordingClips.ts`). The project's own
   * style columns are the look the clips share. Empty for every row written
   * before it existed, and for a project with no clips.
   */
  clips: jsonb('clips').$type<{ id: string; start: number; end: number; style: Record<string, unknown> | null }[]>().default([]),
  /**
   * What an uploaded recording's own ID3 tag says -- its artist, title, album
   * and track (`audioTags.ts`) -- and the folder it was picked from, when it
   * was, for naming it in Projects. Null for a built-in reciter, and for an
   * upload with neither or saved before this.
   */
  audioTags: jsonb('audio_tags').$type<{ artist?: string; title?: string; album?: string; track?: number; folder?: string } | null>(),


  // Customization & Style Settings
  aspectRatio: text('aspect_ratio').notNull().default('9:16'), // '9:16', '16:9', '1:1', '4:5'
  fontArabic: text('font_arabic').notNull().default(FONT_ARABIC_DEFAULT),
  fontTranslation: text('font_translation').notNull().default('Inter'),
  arabicFontSize: integer('arabic_font_size').notNull().default(45),
  /** @deprecated The studio no longer renders transliteration. Kept so existing rows load; nothing writes it. */
  transliterationFontSize: integer('transliteration_font_size').notNull().default(24),
  translationFontSize: integer('translation_font_size').notNull().default(45),
  ayahNumberFontSize: integer('ayah_number_font_size').notNull().default(50),
  textAlignment: text('text_alignment').notNull().default('center'),
  textColor: text('text_color').notNull().default('#ffffff'),
  accentColor: text('accent_color').notNull().default('#b8c7dc'),
  translationColor: text('translation_color').notNull().default('#d5dfec'),
  textShadow: boolean('text_shadow').notNull().default(true),
  /** @deprecated The studio no longer renders transliteration. Kept so existing rows load; nothing writes it. */
  showTransliteration: boolean('show_transliteration').notNull().default(true),
  showTranslation: boolean('show_translation').notNull().default(true),
  /**
   * Which translations the card carries, in the order they are stacked.
   *
   * Stored because the choice is part of the project: reopening one that was
   * built in one translation and getting whatever the studio currently defaults
   * to is a different video. Empty means "whatever the default is", which is
   * what every row written before this column existed means.
   */
  translationIds: jsonb('translation_ids').$type<string[]>().default([]),
  /** Whether the card's English follows the word mask rather than the ayah. */
  translationFollowsWords: boolean('translation_follows_words').notNull().default(false),
  /** Whether the Arabic breaks where the printed mushaf does. Off for every row written before it existed. */
  mushafLines: boolean('mushaf_lines').notNull().default(false),
  /** Where the ayah's number is drawn (`ayahMarker.ts`): at the end of the ayah unless between the cards is chosen. */
  ayahNumberPlacement: text('ayah_number_placement').notNull().default('end'),
  /** How the number is drawn at the ayah's end (`AyahMarkerStyle`). Every row written before it existed reads as the medallion. */
  ayahMarkerStyle: text('ayah_marker_style').notNull().default('medallion'),
  /** Whether each ayah's brief tafsir is drawn under the translation. Off for every row written before it existed; its fetched text is never stored, only a caption's hand edit, in `verses`. */
  showTafsir: boolean('show_tafsir').notNull().default(false),
  /** Whether a repeat caption is marked ↻ in the video. */
  showRepeatMark: boolean('show_repeat_mark').notNull().default(true),
  showWaveform: boolean('show_waveform').notNull().default(true),
  showSurahBadge: boolean('show_surah_badge').notNull().default(true),
  /** How the badge is drawn (`surahBadge.ts`). Every row written before it existed reads as the pill. */
  badgeStyle: text('badge_style').notNull().default('pill'),
  /** 0-100, the plate behind the badge. Every older row reads as the 74 it was drawn with. */
  badgeOpacity: integer('badge_opacity').notNull().default(74),
  /** Where the text sits on the frame (`frameLayout.ts`). Every older row reads as the centred card. */
  layout: text('layout').notNull().default('card'),
  /** How one ayah gives way to the next (`captionMotion.ts`). Every older row reads as the cut it was drawn with. */
  captionTransition: text('caption_transition').notNull().default('cut'),
  /** Words revealed or picked out as they are recited. Every older row reads as neither. */
  wordEffect: text('word_effect').notNull().default('none'),
  motionSpeed: text('motion_speed').notNull().default('normal'),
  /** The highlighted word's colour; empty is the accent. */
  highlightColor: text('highlight_color').notNull().default(''),
  surahBadgeText: text('surah_badge_text').default(''),
  surahBadgeSubtitleText: text('surah_badge_subtitle_text').default(''),
  /** Whether the riwayah is named on the video; null follows the riwayah (`namesRiwayah`). */
  showRiwayah: boolean('show_riwayah'),
  
  // Background Settings
  bgType: text('bg_type').notNull().default('video'), // 'video', 'image', 'gradient', 'color'
  bgUrl: text('bg_url').notNull().default('https://videos.pexels.com/video-files/18953366/18953366-hd_1080_1920_30fps.mp4'),
  bgUrls: jsonb('bg_urls').$type<string[]>().default([]),
  bgMode: text('bg_mode').default('single'),
  /** Hand-placed background blocks: [{ url, start, end }]. Used when bgMode is 'custom'. */
  bgSegments: jsonb('bg_segments').$type<{ url: string; start: number; end: number }[]>().default([]),
  bgCycleSeconds: integer('bg_cycle_seconds').default(5),
  bgOverlayOpacity: integer('bg_overlay_opacity').notNull().default(40), // 0-100
  bgBlur: integer('bg_blur').notNull().default(0), // 0-20
  cardBgOpacity: integer('card_bg_opacity').notNull().default(30), // 0-100
  cardBorder: boolean('card_border').notNull().default(true),
  
  // Branding
  watermarkText: text('watermark_text').default('Quran-Clipper'),
  watermarkPosition: text('watermark_position').default('bottom-right'),
  
  // Timestamps JSON array: [{ verseNumber, verseKey, arabicText, translationText, startTime, endTime }]
  versesJson: jsonb('verses_json').notNull().default([]),
  
  // GPU settings
  fps: integer('fps').notNull().default(60),
  gpuAccelerated: boolean('gpu_accelerated').notNull().default(true),

  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
  /**
   * When this row's Quran content was last checked against the upstream, or
   * null if it never has been. Stored Quran text may be kept only while it is
   * re-checked at least every seven days; `contentSync.ts` does the checking,
   * and saving a project leaves this alone -- a save writes what the studio
   * held, which is not a check.
   */
  syncedAt: timestamp('synced_at'),
});

export const exports = pgTable('exports', {
  id: text('id').primaryKey(),
  projectId: text('project_id'),
  /** The clip of the project's recording this is a render of (`recordingClips.ts`), or '' for the whole of it. */
  clipId: text('clip_id').notNull().default(''),
  title: text('title').notNull(),
  /**
   * The name the export was offered under, not a link to it.
   *
   * This used to hold `URL.createObjectURL(blob)`, which is scoped to the
   * document that made it -- so the row's download button was dead as soon as
   * the page reloaded, and there was never a moment when it was more useful
   * than the export dialog's own button still on screen. The browser is never
   * told where the file was saved, so the name is the most a record can
   * honestly carry: enough to find it on disk.
   */
  fileName: text('file_name').notNull().default(''),
  aspectRatio: text('aspect_ratio').notNull().default('9:16'),
  duration: integer('duration').notNull().default(0), // seconds
  resolution: text('resolution').notNull().default('1080x1920'),
  fileSizeBytes: integer('file_size_bytes').notNull().default(0),
  fps: integer('fps').notNull().default(60),
  renderTimeMs: integer('render_time_ms').notNull().default(0),
  gpuDevice: text('gpu_device').default('Unknown GPU'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const presetTemplates = pgTable('preset_templates', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(), // 'Shorts', 'Reels', 'Widescreen', 'Minimal'
  previewImage: text('preview_image').notNull(),
  configJson: jsonb('config_json').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});
