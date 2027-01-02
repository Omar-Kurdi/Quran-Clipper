# Quran Clipper Studio — a Quran video and clip maker

<p align="center">
  <img src="docs/screenshots/Banner.jpg" alt="Quran Clipper Studio, a Quran video and clip maker for short-form recitation videos.">
</p>

**English · [العربية](README.ar.md)**

**Turn any Quran recitation into a captioned short video for TikTok, Instagram Reels and YouTube
Shorts.** Pick the ayahs and a reciter, or upload your own recitation. Quran-Clipper times every
word to the audio, sets the Arabic in the Madani mushaf's own script with a translation beneath
it, and exports the finished clip, all in the browser. Free for personal and non-commercial use
(see [LICENSE](LICENSE)).

**Try it:** **[quran.furqanlabs.com](https://quran.furqanlabs.com)**, free, with no account and nothing to install. Feedback is
welcome at **hello@furqanlabs.com**.

**Watch:** Shorts made with it, on **[YouTube](https://www.youtube.com/@Quran-Clipper/shorts)**.

- **Your own recording, timed word by word:** the ayahs it contains are found and every word placed on the audio.
- **Built-in reciters recorded ayah by ayah,** so a passage starts and ends exactly where you chose.
- **Two riwayat: Hafs, and Warsh in testing.** Each has its own text, typeface, ayah numbers and reciters. See [Warsh](#warsh-in-testing).
- **Mushaf typography:** the Madani mushaf's page glyphs, IndoPak, Digital Khatt.
- **Translations** from 126 editions in any language quran.com publishes, up to three under each caption.
- **Captions that follow the recitation:** gentle fades or slides between captions, and words revealed or highlighted as they are recited.
- **Every frame:** 9:16, 1:1, 4:5 and 16:9 presets for TikTok, Reels, Shorts and YouTube, exported up to 4K.
- **English and Arabic interface,** eight themes.

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/QuranClipper_Demo_Passage.gif" alt="The Source panel, both ways in. First a built-in reciter: Surah Al-Mulk, ayahs 1 to 2, Load ayahs and audio, and the passage appears on the timeline. Then My recording: an uploaded recitation of Al-Falaq, the Trim it first step, Match recording, and the timeline fills with the isti'adha, the basmala and the five ayahs, each timed to the audio."><br><sub><b>Pick a reciter, or upload your own recitation.</b> Uploads are matched: the passage is found and every word timed to your audio.</sub></td>
    <td width="50%"><img src="docs/screenshots/QuranClipper_Demo_Captions.gif" alt="Playing the clip with Highlight as recited: each word lights up in gold as it is recited, the playhead moves along the timeline, and clicking the second caption opens its words in the Captions panel."><br><sub><b>Check the captions.</b> Words light up as they are recited.</sub></td>
  </tr>
  <tr>
    <td width="50%"><img src="docs/screenshots/QuranClipper_Demo_Style.gif" alt="The Presets panel: choosing the Gold Kaaba and then the Starlight preset changes the preview's background, fonts and card; then the Text panel's Motion chip jumps to its Motion group, and the words are set to highlight as recited."><br><sub><b>Make it yours.</b> Presets, fonts, translations, backgrounds and motion.</sub></td>
    <td width="50%"><img src="docs/screenshots/QuranClipper_Demo_Export.gif" alt="The Export dialog: YouTube Shorts and Instagram Feed are picked and Render 2 videos queues them; the first finishes as a 25 MB file, ready to send to YouTube, while the second renders."><br><sub><b>Export.</b> Rendered in your browser, for every platform at once.</sub></td>
  </tr>
</table>

Its distinguishing feature is how it times uploaded audio. Instead of asking a model to guess
what was recited and when, it takes the *known* Quran text as a fixed constraint and solves
only for timing. A word cannot go missing, come back garbled, or land in the wrong surah —
those are structural properties of the method, not tuning. See [docs/ALIGNMENT.md](docs/ALIGNMENT.md).

<p align="center">
  <img src="docs/screenshots/QuranClipper_Studio.png" alt="The studio with a matched recording of Surah Al-Falaq: the side rail and the Captions panel on the left showing the selected caption, 113:2, with its words, translation and timing, the preview with the frame bar above it, and the timeline across the bottom with the isti'adha, the basmala and the five ayahs.">
</p>
<p align="center"><sub>One screen: the side rail and its panel (Source, Captions, and each part of the look), the preview, the timeline. Eight themes ship, seven dark and one light, switchable at runtime from the header's ⋯ menu.</sub></p>

---

## Contents

- [Features](#features)
- [Quick start](#quick-start)
- [Environment variables](#environment-variables)
- [Audio matching](#audio-matching)
- [Translations](#translations)
- [Warsh, in testing](#warsh-in-testing)
- [Using the studio](#using-the-studio)
- [Export](#export)
- [API reference](#api-reference)
- [Project structure](#project-structure)
- [Database (optional)](#database-optional)
- [Troubleshooting](#troubleshooting)
- [Limitations](#limitations)

---

## Features

**Quran content**
- All 114 surahs with Arabic/English metadata, Uthmani text, word-level data, and a
  translation under the Arabic — chosen from 126 editions in any language quran.com
  publishes, up to three on the card at once. Which one is the default depends on which
  upstream is configured; see [Translations](#translations).
- **Hafs ʿan ʿĀsim, and Warsh ʿan Nāfiʿ in testing.** Hafs is the reading the Madani mushaf is
  printed in and the one most published recitations use, and everything here works in it. Warsh is
  offered with its own built-in reciters, and is **still being tested**: see
  [Warsh, in testing](#warsh-in-testing). The other riwayat differ in the letters themselves, not
  merely in pronunciation, so each would need its own text and font. None of them is offered.
- **Most built-in reciters are the Quran Foundation's recordings of each ayah on its own** -- every
  recitation it publishes one file per ayah (`src/lib/qfReciters.json`). A passage plays as its ayah files laid end to end
  (`/api/audio/ayahs`), so each ayah starts exactly where its file starts: nothing is measured or
  estimated to find it. Inside an ayah, the Foundation's word timings give each word its time,
  and the local aligner splits a long ayah where the reciter pauses or repeats. The files are
  downloaded by `./install.sh` and kept in `~/.local/share/quran-clipper/qf-audio/` -- outside the checkout, which `next build` reads whole (`QC_QF_AUDIO_DIR` moves it); a surah not yet there is fetched the
  first time it is loaded. `./start.sh` says when the Foundation publishes a reciter the studio
  does not offer yet, and `./add_new_reciters` adds it. The recordings kept are synced with the
  Foundation at least weekly through its Content Sync API, as its Developer Terms require of stored
  content: `./start.sh` and the running studio sync them when due, fetching again any file the
  Foundation changed. This needs the Quran Foundation client id and secret in `.env.local`.

  | Reciter | Arabic | Style |
  |---|---|---|
  | Abdul Rahman Al-Sudais | عبد الرحمن السديس | Murattal |
  | Saud Al-Shuraim | سعود الشريم | Murattal |
  | Abu Bakr Al-Shatri | أبو بكر الشاطري | Murattal |
  | Hani Ar-Rifai | هاني الرفاعي | Murattal |
  | Abdul Basit Abdul Samad | عبد الباسط عبد الصمد | Murattal, Mujawwad |
  | Mahmoud Khalil Al-Husary | محمود خليل الحصري | Murattal, Muallim |
  | Mohamed Siddiq Al-Minshawi | محمد صديق المنشاوي | Murattal, Mujawwad |
  | Mohamed Al-Tablawi | محمد الطبلاوي | Murattal |

  And the Foundation's reciters published only as whole-surah recordings, cut here into the same
  one file per ayah (ids `qfc-…`; Al-Minshawi with children is left out):

  | Reciter | Arabic | Style |
  |---|---|---|
  | Maher Al-Muaiqly | ماهر المعيقلي | Murattal |
  | Saad Al-Ghamdi | سعد الغامدي | Murattal |
  | Yasser Ad-Dossary | ياسر الدوسري | Murattal |
  | Khalifa Al-Tunaiji | خليفة الطنيجي | Murattal |
  | Ahmed Al-Ajmy | أحمد بن علي العجمي | Murattal |
  | Abdullah Ali Jabir | عبد الله علي جابر | Murattal |
  | Bandar Baleela | بندر بليلة | Murattal |
  | Abdullah Abu Sharida | عبد الله أبو شريدة | Murattal |
  | Ahmed Tahoun (the Foundation's beta) | أحمد عبد الحميد طاحون | Murattal |

  Their ayah timings are not trusted to cut by -- some are another recording's -- so the local
  aligner places every ayah, and each join is cut only where the recording pauses and the phoneme
  model hears nothing said, or where the Foundation's timings or a second reading put it too. A
  surah that cannot be cut that way is not offered for that reciter, and says so when chosen.
  Cutting needs the alignment service, so `./install.sh` leaves them to the running studio: a surah
  is cut the first time it is loaded (seconds for a short one, 26 minutes for Al-Muaiqly's
  Al-Baqarah on an RTX 5080), or ahead of time with `./cut_reciters`. A public studio never cuts on a
  visitor's request: a surah not cut ahead of time says it is not ready yet, so run `./cut_reciters` there. It runs in the background on aligners of its own (two by default, so the
  studio's stays free) on the GPU, each working at most half the time on two CPU cores at low
  priority; it waits while
  another program uses the GPU hard, and `./cut_reciters pause`, `resume`, `stop` and `status` do
  what they say -- run again, it carries on where it stopped. They are kept and synced with the
  Foundation like the others (`chapter_recitations:<id>`).

  And four recorded by the surah that are not the Foundation's (`ownReciters`, ids `own-…`), cut the
  same way with `./cut_reciters folders`:

  | Reciter | Arabic | Style |
  |---|---|---|
  | Abdullah Almusa | عبد الله الموسى | Murattal |
  | Obaida Muafaq | عبيدة موفق | Murattal |
  | Mukhtar Al Hajj | مختار الحاج | Murattal |
  | Alaa Aqel (Rawafed Media) | علاء عقل | Murattal |

  Their recordings are not downloaded by anything here: a studio offers them only for the surahs found
  in `qf-audio/own-…/`, so a fresh copy does not list them, and the hosted one does. Almusa's recording
  ends at 37:177, and Al Hajj's passes over 55:64-65.

**Timing your own audio**
- Two interchangeable matching providers behind one endpoint — see [Audio matching](#audio-matching).
- Forced alignment runs locally, on GPU or CPU, and never sends your audio anywhere.
- **Match several recordings at once.** *Match several recordings…* under the upload takes a
  set of files, matches each in turn with the local matcher (which finds the passage by itself),
  and lists what it found. Open any result in the studio, or save them all as projects styled as
  the studio is now. It runs in the open tab, one file at a time.
- Repeated phrases are detected acoustically and get their own segments.
- Phrase-level display: each segment carries only the words actually spoken, so a repeated
  half-ayah shows exactly those words rather than the whole verse.
- Full-ayah English translation under the Arabic.
- **Multiple backgrounds, five ways** — one clip, one per segment, cycling on a timer,
  shuffled (repeatably, so a re-export matches the preview), or cut by hand: any number of
  clips, each for as long as you like, dragged and resized as blocks on the timeline. Picking
  the hand-cut lane takes whatever layout is on screen and makes it movable, so choosing it
  changes nothing about the video until you drag something. In the automatic modes the play
  order is a list you can drag to rearrange. Video and stills mix freely in one sequence.
  Every selected background is preloaded in its own element for the preview, so switching never
  stalls. The export does not hold them that way: it keeps a couple of clips open at a time and
  re-reads one if the lane comes back to it, because an open clip is the whole video file plus a
  decoder and its raw frames, and seven of those at once killed the tab.
- **Your own backgrounds, kept between sessions.** Uploading a file or pasting a link adds it
  to the list beside the presets, and to whichever mode is selected — the sequence in the multi
  modes, the lane in a hand-cut one. Uploaded files are stored in the browser's IndexedDB, so
  they are still there after a restart; links are stored as links. An entry whose file can no
  longer be found — cleared browser storage, a link that stopped working — is kept as a
  placeholder rather than silently dropped, so you can add it again or remove it deliberately.
  Deleting a background from the list asks for confirmation and takes it out of the sequence
  and the lane with it. Taking one *out of the sequence* does not ask — nothing is lost, the
  clip is still in the list, and <kbd>Ctrl</kbd>+<kbd>Z</kbd> puts it back.
- **Each background says what it is and how long it runs.** The gallery prints the clip's
  length under its label, an uploaded file keeps its own file name rather than reading
  "Uploaded clip", and a lane block stretched past the end of its footage marks where the clip
  starts over and how many times it plays — so extending or shortening one is a decision you
  can see rather than guess at.

  Saved *projects* still reference backgrounds by URL, so a project that used an uploaded file
  will not find it again in a later session — the background list will have it, but the project
  will not re-select it.

<p align="center">
  <img src="docs/screenshots/QuranClipper_BackgroundPicker.png" alt="The Background panel: how backgrounds are used, dim and blur, and the gallery with each clip’s length under its label.">
</p>

- **A real timeline.** Each ayah is a block whose width is its actual duration, drawn over the
  waveform of the recitation. Drag an edge to retime it, or tap **B** at each boundary while
  the audio plays (SPACE plays and pauses). Changes cascade so the timeline stays contiguous.
  Drag a block by its middle to move it elsewhere in the order; the captions are laid end to end
  again in the new order, each keeping its length.

<p align="center">
  <img src="docs/screenshots/QuranClipper_Timeline.png" alt="The timeline: transport controls with Mark caption end, the drag setting and Trim audio, a time ruler ending at the clip's length, the background lane, and one block per caption drawn over the waveform: the isti'adha, the basmala and Al-Falaq 113:1 to 113:5.">
</p>
<p align="center"><sub>The lane above the ayah blocks names the background and marks each repeat — <code>×2.1</code> here means the clip plays through twice and a bit.</sub></p>

- **Trim / crop uploaded audio** with a waveform editor — a scrubbable playhead and a time
  ruler show exactly where you are, zoom (up to 16×) resolves the waveform for fine cuts, and
  start/end are entered as timecodes (`3:31.7`). Drag the handles, or park the playhead and
  press *Start here* / *End here*. Works before matching (cut dead air first) or after (cut the
  matched timeline down); the segment times adjust to the new clip automatically either way.
  Preview plays the decoded buffer the cut is taken from, not the original container, so what
  you hear is sample-for-sample what you get. Runs entirely in the browser, no upload or server
  round-trip, and is reachable from the header's ⋯ menu at any step.
- **Trim from the timeline too.** With an uploaded file loaded, a clip lane sits above the
  ruler; drag either handle and the playhead follows it, so the preview shows the frame and
  the sound at the cut while you place it. **Keep 0:09.0** applies it — the same edit the
  dialog makes, without covering the thing being trimmed.
- **Several clips from one recording.** Match a long upload once, then make as many clips
  from it as you like: drag the clip handles and choose **New clip**, or pick a first and last
  ayah under *Clips from this recording* in Source. Each clip is a window on the recording, not
  a copy, so clips may overlap and a caption fixed in one is fixed in every clip that holds it.
  Opening a clip plays, previews and exports just its stretch. Every clip has the look you are
  editing unless you tick *Own look* for it; then it keeps only what you change, and a change to
  the shared look still reaches the rest. *Every clip* in the export dialog renders them all, one
  after another, each named by its ayahs and number. The clips are saved with the project (run
  `npm run db:push` once for the new column). While a recording has clips, trimming and Edit audio
  are off, since both would move every clip.
- **Edit audio**, for a built-in reciter or your own recording: select any stretch of the
  waveform and delete it or shorten it, or click a caption to cut that ayah with its audio.
  *Shorten long pauses* shortens the pauses, and *Shorten silence* only those inside a
  selection. Only silence is cut — 30 dB under the reciter's level, or just over a noisy
  recording's hiss — so the voice, every madd and ghunnah, is never touched; and no pause is
  closed: at least 0.7s at an ayah's end, 0.5s at a stop sign, 0.35s at a breath. *Speed* goes up to 1.25× without the
  pitch moving (Rubber Band), so the reciter keeps his voice. *Fit to a length* (60s, 90s or
  your own) shortens the pauses first, then adds the least speed-up needed, and says which ayahs
  to leave out when even 1.25× is too long. *Even out loudness* brings it to -16 LUFS, and
  *Clean up my recording* takes out hum and room noise. *Loop-friendly ending* is for Shorts
  and Reels, which play again from the start: a gentle fade at each end and half a second of
  silence after the last word, with the last caption held over it. It is on when a recording
  is first edited. *Fade in and out* fades the clip's first and last moments, 0.3s each unless
  you set it longer; it is off unless ticked. The server renders the edit (lossless,
  so the captions stay on the sound) and Undo puts it back. A built-in reciter's edit is rebuilt
  from the synced recordings rather than kept as a copy. On a built-in reciter the timeline now
  counts from the first caption, so its length is the clip's, not the ayah files' silence.

<p align="center">
  <img src="docs/screenshots/QuranClipper_Trimmer.png" alt="The trim editor: a waveform with drag handles, a time ruler, and start, end and selected length as timecodes.">
</p>

- **Upload video as well as audio** (MP4 / MOV / WebM / MKV). The audio track drives the
  timing, and the footage can double as the clip background — kept frame-synced to playback
  rather than looped, so a recorded recitation stays in sync. Trimming the audio offsets the
  background automatically instead of discarding it.

**Styling and export**
- **Presets**: twelve complete looks (font, colours, card, layout, badge, background and its dimming) in
  the Presets panel, each shown as a miniature of the frame it makes. A preset never changes the
  aspect ratio, the translations, the badge text or the watermark, and applying one is a single undo.
- **The frame is chosen as a platform**, above the preview: YouTube Shorts · 9:16, Instagram
  Feed · 1:1 and so on, in 9:16, 16:9, 1:1 and 4:5. Export opens on the same platform, so the
  shape is decided once. For the vertical feeds, *Show what the app covers* outlines where each one
  — Shorts, TikTok, Reels, Facebook Reels — draws its own header, caption and buttons, from
  published safe-zone guides, so the ayah can be kept clear of them.
- 11 Pexels video backgrounds, plus any video or image you paste a link to or upload — stills
  render exactly like footage.
- **Undo and redo** across the timeline, the selection and the styling, with
  <kbd>Ctrl</kbd>+<kbd>Z</kbd> and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd>. Edits within
  600 ms fold into one step, so dragging a slider is a single undo rather than fifty.
- **The work in progress is saved to this browser** a couple of seconds after it stops
  changing, and offered back on the next visit — offered, never applied on its own. Uploaded
  files cannot survive a reload, so their names are kept instead, which at least says what to
  pick again.
- **<kbd>?</kbd> lists every keyboard shortcut.** Among them <kbd>[</kbd> and <kbd>]</kbd> for
  the caption before and after the selected one, and <kbd>Ctrl</kbd>+<kbd>S</kbd> to save the clip
  to Projects.
- **A save that fails says why, and stays until you have read it:** a strip under the header
  with the reason and *Try again*, on a phone as well. Closing the tab while a video is
  rendering in it asks first.
- **A short guided tour on the first visit,** in each language: it points at Source, Captions,
  Style, the timeline and Export in turn. Skip it, or take it again from the header's Help menu.
- **Works on a phone.** The bottom bar is the same Source / Captions / Style as on a desktop. On
  Captions and Style the preview stays pinned above the panel, over a slimmer timeline; on Source
  the form gets the whole height. The header keeps Undo and Export in reach and moves the rest,
  Help included, into its ⋯ menu, and the timeline's edge handles are wider under a finger.
- **Projects** is a dialog of its own: search by surah, reciter or file, **New clip**, and a row
  per clip with its frame shape, passage, audio, length, the shapes it was rendered in and when
  it was last edited. Rendered videos are a tab of the same dialog.
- **Background blur on the GPU where that is faster.** The first blurred frame times the canvas
  blur against a WebGL one and keeps whichever is quicker in this browser. Where Chrome already
  draws canvases on the GPU the two are within a millisecond and the canvas blur stays; where it
  does not, the WebGL blur saves most of a frame (11 ms down to 5–7 ms at 1080×1920, measured).
- **The interface in English or Arabic**, switched from the header (from its ⋯ menu on a phone). The choice is a cookie, so
  the server renders the page in the right language and direction from the first paint rather
  than flashing English and correcting itself. Arabic gets a real RTL layout and its own
  interface face; the timeline and the trim waveform stay left-to-right, because time does. The
  *video* is untouched either way — the watermark, the surah badge and the translation are your
  content, not interface copy.
- Configurable fonts, sizes, colours, shadows, card opacity, surah badge, and watermark.
  Arabic defaults to the Madani mushaf's own glyphs (QUL's QPC V2 fonts, one per printed page),
  with Digital Khatt, Digital Khatt IndoPak and Indopak Nastaleeq as alternatives, and
  auto-shrinks to stay inside the card. With the mushaf face, **Follow the mushaf's lines** breaks
  the Arabic where the printed page does rather than where the card runs out of room; it is off by
  default, since a full printed line needs smaller type on a portrait card, and it also draws a caption that runs across a page break. Each colour
  offers eleven swatches, hue/saturation/lightness sliders, a hex field, and the system colour
  picker in the last cell of the grid.
- **Ayah ending**, with the number at the end of the ayah: the ornament with the number in it (the
  default), the mushaf page's own end glyph when the Arabic is in the Madani Mushaf face, ornate
  brackets, the number alone, or the number in a ring.
- **Brief tafsir**, under *Card*, off by default: Tafsir al-Muyassar, in Arabic, a sentence
  or two on each ayah under the translation, a size smaller, under its name. Its box in the
  Captions panel edits it for every caption of the ayah, and of the ayahs it explains together with
  it; the edit is saved with the project, as a translation's correction is, while the text as
  fetched never is.
- **Layouts**, under *Card*: the centred card; **no card**, the text set straight on the
  picture; and the **Arabic and the translation apart**, each on its own card, with the ayah
  number between them. Each is a set of positions as
  fractions of the frame, so it holds at every aspect ratio, and the text inside is still shrunk
  to fit. A project saved before layouts existed opens as the centred card.
- **Badge styles**, beside the layout: the **pill**; a **calligraphic heading** in QUL's
  surah-name face with the reference small beneath it, as a printed mushaf heads a surah; a
  **mushaf frame**, ruled twice with an ornament at each end; a small **corner tag** in whichever
  top corner the watermark is not; or none. A clip that runs from one surah into the next names
  the surah being recited on each caption. The calligraphic heading needs the surah-name font
  (see [Mushaf fonts and QUL data](#mushaf-fonts-and-qul-data)); without it the option is greyed
  out and a project that asks for it draws the pill.
- **Motion**, the last group of *Text*: how one caption gives way to the next (a **cut**, a
  **cross-fade**, a **fade through** the empty card, a **slide up** or a gentle **zoom**, at three
  speeds), and the words of an ayah **appearing as recited** or **highlighted as recited**, the
  highlight in the accent or a colour of its own. A change runs in the pause before the next
  caption when the reciter leaves one, so that caption is fully in by its first word; where
  captions run straight on, it is centred on the join. The word effects follow each word's
  recited time, which a match or a built-in reciter gives, and draw each word whole, so the
  Arabic keeps its joined letters and a mushaf glyph keeps the ink that reaches past it. The export times every
  frame the same way the preview does. A project saved before motion existed opens with a cut.

<p align="center">
  <img src="docs/screenshots/QuranClipper_Presets.png" alt="The Presets panel: the twelve looks, each drawn as a miniature of the frame it makes, the one in use marked." width="30%">
  <img src="docs/screenshots/QuranClipper_Layout.png" alt="The Text panel: a chip for each of its groups at the top -- Font, Size, Ayah number, Colours and Motion -- then the Arabic calligraphy face, the text sizes, the ayah number and its ending, the colour fields and the motion settings." width="30%">
  <img src="docs/screenshots/QuranClipper_Card_Branding.png" alt="The Card and Watermark panels: layout, badge, badge and card opacity, the badge text, the card border, the audio visualiser and the watermark." width="30%">
</p>

- **Export aimed at a platform, not at a fixed frame** — seven platforms, ticked one or several
  at a time, three resolution tiers and two frame rates, described under [Export](#export).
  The save dialog offers `[Surah]_[surah]_[first]-[last].mp4` — for example
  `Al-Fatihah_1_1-7.mp4`. There is deliberately no timestamp: re-exporting the same passage
  gives the same name, and the browser appends its own counter rather than overwriting. The
  range is read off the timeline rather than the ayahs you asked for, so a clip trimmed down to
  ayahs 2–3 is named `1_2-3` and not `1_1-7`. The extension follows the file that was actually
  written — `.mp4` frame by frame, `.webm` on the real-time fallback. The colon is stripped
  rather than kept: it is legal on Linux and macOS but not on Windows, and a name that survives
  everywhere is worth more than one that reads like a verse reference.
- Save, reopen and delete projects with PostgreSQL, or in-memory when no database is
  configured — see [Database](#database-optional) for a five-minute container setup. Deleting
  asks for confirmation and only drops the row from the drawer once the server confirms it is
  gone.

---

## Quick start

### Prerequisites

| | Needed for |
|---|---|
| **Node.js 20+** | the web app (required) |
| **Python 3.11 or 3.12** + **ffmpeg** on PATH | local forced alignment (recommended) |
| **Hugging Face account** (free) | local forced alignment — its model is gated |
| **PostgreSQL** | durable saved projects (optional) |
| **Gemini API key** | the cloud matching provider (optional) |

The app runs with Node alone. Everything else unlocks an optional capability.

### Everything at once

`./install.sh` installs the pieces below in one go -- the web app's packages, the sidecar's
virtualenv (torch and torchaudio matched to the machine, with or without a GPU), the database
and `.env.local` -- skipping whatever is already there. It asks for a Hugging Face token if it
has none (the alignment model is gated), then downloads the model to prove the token works. It
ends with a list of what it could not do for you, such as `STUDIO_TOKEN` and the fonts. It asks
which studio this is:

```bash
./install.sh --personal          # for you: saved projects in a database, every matcher
./install.sh --public --domain studio.example.com   # for anyone: see "A public studio" below
```

On Debian or Ubuntu, run as root or with sudo, it also installs whatever system packages are
missing: Node.js 22, ffmpeg, Python 3.12 or 3.11 with venv, and podman (personal) or Caddy
(public). `--no-apt` leaves the system alone and only lists what is missing. A step that fails
shows the end of its log right there. The mushaf fonts and QUL data are never downloaded for you -- see
[Mushaf fonts and QUL data](#mushaf-fonts-and-qul-data).

It asks which built-in reciters to download -- all (about 24 GB, an hour or two the first time),
some, picked from a numbered list, or none -- and downloads them last, the Quran Foundation's one
file per ayah, into `~/.local/share/quran-clipper/qf-audio/`, so the studio never waits on a CDN or
fails when one refuses. A reciter not downloaded is fetched surah by surah the first time each is
loaded, and kept. Unattended, `--reciters all`, `--reciters qf-3,qf-10` (ids from
`src/lib/qfReciters.json`) or `--no-recordings` answers it. Run again, it fetches only what is
missing. It ends with the status of every step, then the list of what is left for you -- including
any reciter the Quran Foundation has added since, which `./add_new_reciters` adds.

Once they are installed, this starts all three and says what came up:

```bash
./start.sh          # web app with hot reload, for editing
./start.sh --prod   # build once and serve it, for actually making videos
./stop.sh           # stop whatever ./start.sh started
```

```
  database   up on 127.0.0.1:5432
  sidecar    up on :8000
  web app    up on http://localhost:3000 (dev)
```

Each piece is optional, so it starts what it can and reports the rest rather than failing
everything because one thing is missing — a missing database means saves fall back to memory, a
missing sidecar means matching falls back to Gemini or a range you pick by hand. Logs go to
`.run/`. `./stop.sh` only stops processes it started, so a sidecar you are running in your own
terminal is left alone; `./stop.sh --keep-db` leaves the database up too.

The rest of this section is what each piece needs, and how to run them individually.

### 1. Install and run the web app

```bash
npm install
npm run dev
```

Open <http://localhost:3000/video-creator>. You can already browse surahs, load reciter audio,
style the canvas, manually sync timings, and export.

### 2. Get access to the alignment model

The alignment model is a **gated** Hugging Face repo, so an anonymous download returns 401.
Three one-off steps, before installing anything:

1. Accept its terms while logged in at
   <https://huggingface.co/Muno459/fastconformer-quran>, and those of the phoneme model that
   times each word's start, at <https://huggingface.co/Muno459/zipformer_p-quran>. (Without the
   second, matching still works, with the alignment model's own word starts.)
2. Create a **read** token at <https://huggingface.co/settings/tokens>.
3. Keep it to hand — you log in with it at the end of the next step.

### 3. Install the alignment sidecar (recommended)

This is what times uploaded audio accurately. It is a separate Python service.

**Python 3.11 or 3.12 specifically.** Several of its dependencies have no wheels for 3.13+ and
will try to build from source.

```bash
cd asr-service
python3.12 -m venv .venv
source .venv/bin/activate
```

**No NVIDIA GPU** (including most VPS hosts) — install the CPU-only PyTorch wheel first, which
avoids pulling ~2–3 GB of unused CUDA libraries:

```bash
pip install torch torchaudio --index-url https://download.pytorch.org/whl/cpu
```

Both from that index, together. A torchaudio installed later from PyPI is the CUDA build, and
next to a CPU torch its library will not load -- the sidecar starts but alignment fails with
`Could not load this library: ..._torchaudio.abi3.so`.

Then, on any machine:

```bash
pip install -r requirements.txt
hf auth login          # paste the read token from step 2
```

That pulls the full alignment stack, NeMo included — a few GB, and several minutes on a slow
connection. It is not optional: NeMo is the only backend that can work the surah out from the
audio for you.

### 4. Start the sidecar

```bash
cd asr-service
./run.sh
```

Use `run.sh` rather than a bare `uvicorn`: it calls the virtualenv's Python by absolute path,
which avoids the one failure that reliably breaks this service — bash resolving `uvicorn` to a
different Python, whose mismatched protobuf/onnx makes every match fail. The service detects
that at startup and tells you how to fix it.

The first start downloads model weights (~1.2 GB). Confirm it is up:

```bash
curl http://127.0.0.1:8000/health     # alignReady must be true
```

Then reload the studio page — the **Local** matcher will show "Ready".

> **CPU-only hosts:** everything here runs on CPU — a 68-second clip aligns in about 4 seconds
> on an 8-core machine, because it searches one fixed text rather than every possible sentence.
> See [asr-service/README.md](asr-service/README.md#running-without-a-gpu).

### 5. Configure keys (optional)

Copy `.env.example` to `.env.local` and fill in only what you need:

```bash
cp .env.example .env.local
```

Nothing in it is required to run the app.

### A public studio

`./install.sh --public` sets up a studio for anyone to open, with no accounts:

- **No database.** Saved projects are kept in each visitor's own browser, so nobody sees anyone
  else's. The routes that would share them -- projects, export records, ground truth, background
  renders -- answer 403.
- **One match at a time.** Alignment is the one thing visitors wait on each other for (exports
  run in their own browser), so matches queue, and each visitor sees their place and an estimate.
  At most `MATCH_QUEUE_LIMIT` (20) wait at once, and one match reads at most ten minutes of a
  reciter's recording. One visitor -- one address, as Caddy saw it -- may hold only
  `MATCH_QUEUE_PER_VISITOR` (2) of those places, waiting or running; a third is refused with 429
  until one finishes. People sharing an address (an office, a mobile carrier) share those two. The
  address comes from the `X-Forwarded-For` Caddy sets, so the cap needs Caddy (or another proxy
  that sets it) in front: with the port exposed directly there is no cap, and a client could send
  any address it liked. A
  visitor who closes the tab gives up their place, and everyone behind moves up; a match already
  running finishes, since the sidecar would go on reading it anyway.
- **Something to watch.** `/api/health` also reports the queue since the server started: what is
  running and waiting, and how many matches finished, failed, were abandoned or turned away, with
  the time of the last failure. Counts only -- no addresses or error text, because it answers
  anyone. An uptime check can alert on `waiting` nearing `limit`, or on `failed` climbing.
- **One timing engine, called "Match".** Visitors are not asked to choose: no Gemini (the key
  would be yours), and not the experimental Local + QUL either. The route refuses both. Built-in
  reciters play their ayah files as everywhere else.
- **The default translation (Saheeh International, 20),** and no locally installed edition is
  served, whatever is on the disk.
- **Only reciter audio reaches the sidecar.** A match may not point it at an arbitrary address --
  another port on the server, a local file -- only at this app's own reciter passages (`/api/audio/ayahs`).
- **HTTPS through Caddy.** With `--domain`, Caddy serves the studio on that name and renews its
  certificate; the app itself then listens on `127.0.0.1` only. An existing Caddyfile is added
  to, not replaced. If `ufw` is already on, ports 80 and 443 are opened in it; nothing else about
  the firewall is changed, and other services on the machine are left alone.

`./install.sh` records the choice in `.studio-mode`, and `./start.sh` hands it to the app as
`STUDIO_MODE=public`, with the default translation; the server reads it at run time. Setting
`STUDIO_MODE=public` in `.env.local` yourself does the same.

---

## Environment variables

All of these go in `.env.local` in the project root. **None are required** — each one enables
an optional capability, and the app degrades cleanly without it.

| Variable | Required for | Default | Notes |
|---|---|---|---|
| `ASR_SERVICE_URL` | forced alignment | `http://127.0.0.1:8000` | Where the Python sidecar is listening. `./start.sh` starts it on 8000, or on the next free port when another program has 8000, and points the studio there; set this only for an aligner somewhere else. |
| `AUDIO_MATCH_PROVIDER` | — | `gemini` | Fallback for API calls that name no provider. The studio always names one and defaults to `align`, so this only affects direct `/api/audio/match` requests. |
| `GEMINI_API_KEY` | the `gemini` provider | — | From [Google AI Studio](https://aistudio.google.com/apikey). `GOOGLE_API_KEY` also works. |
| `GEMINI_MODEL` | — | `gemini-3.6-flash` | Must be a current model that accepts audio. See the note below. |
| `GEMINI_TIMEOUT_MS` | — | `180000` | Ceiling on a single Gemini request. |
| `QURAN_FOUNDATION_CLIENT_ID` | the Quran Foundation API | — | Free client from [api-docs.quran.foundation](https://api-docs.quran.foundation). Both halves have to be set for either to count. |
| `QURAN_FOUNDATION_CLIENT_SECRET` | the Quran Foundation API | — | Read on the server only; it never reaches the browser. |
| `QURAN_FOUNDATION_ENV` | — | `live` | `prelive` is the Foundation's sandbox, which issues its own separate credentials. |
| `QURAN_TRANSLATION_ID` | — | `20` | Which translation a caption's own text is. May name an edition installed locally — see [Translations](#translations). |
| `NEXT_PUBLIC_QURAN_TRANSLATION_ID` | — | as above | The browser's copy of the line above. Set the two together; they are meant to agree. |
| `DATABASE_URL` | durable saved projects | — | Leave it **unset** to use in-memory storage. See [Database](#database-optional). |
| `PEXELS_API_KEY` | pasting Pexels *page* links; a matched clip's background | — | Without it, copy the file link from Pexels instead, and a match picks among the built-in backgrounds. |
| `STUDIO_TOKEN` | serving this beyond localhost | — | Shared secret in front of the whole studio. Unset means no authentication at all. See below. |
| `SITE_URL` | hosting a public studio of your own | `https://quran.furqanlabs.com` | The address the front page, the guides and the sitemap give search engines and link previews. |
| `STUDIO_MODE` | — | `personal` | `public` for a studio anyone can use -- see [A public studio](#a-public-studio). Passed by `./start.sh` from `.studio-mode`, which `./install.sh` writes. |
| `WARSH_SAMPLES` | — | `~/.local/share/quran-clipper/warsh-samples` | Where the [Warsh](#warsh-in-testing) recordings and captions are kept. |
| `MATCH_QUEUE_LIMIT` | — | `20` | How many matches may wait at once before the next is told to try later. |
| `MATCH_QUEUE_PER_VISITOR` | — | `2` | On a public studio, how many of those one visitor (one address) may hold, waiting or running. |
| `RENDER_CHROME` | [background renders](#rendering-in-the-background) | found | The browser that renders. Otherwise Chrome/Chromium on the `PATH`, then Playwright's Chromium. |
| `RENDER_CHROME_FLAGS` | — | — | Extra flags for it, e.g. `--use-angle=vulkan --enable-features=Vulkan` for a GPU. |
| `RENDER_FFMPEG` | background renders | `ffmpeg` on the `PATH` | Adds the recitation to the rendered picture. |
| `RENDER_ENABLED` | background renders in production | — | `1` to allow them under `next start`; development always allows them. |
| `YT_DLP` | [a recording from a link](#using-the-studio) | found | The yt-dlp that fetches a link's audio. Otherwise the one `./install.sh` puts in `asr-service/.venv`, then `yt-dlp` on the `PATH`. |

> **Do not leave `DATABASE_URL` set to a placeholder.** The app checks whether the variable is
> set, not whether it works — so `postgres://USER:PASSWORD@HOST:PORT/DATABASE` skips the
> in-memory fallback and every save fails with a 500. Either give it a real connection string
> or comment the line out.

> **Set `STUDIO_TOKEN` before letting anyone else reach this.** With it unset there is no
> authentication: `/api/projects` will list and delete any saved project for whoever asks, and
> `/api/audio/match` will spend your Gemini key. With it set, open the studio once as
> `http://host:3000/?token=<the token>` — the token is exchanged for an HttpOnly cookie and
> stripped from the URL — or send `Authorization: Bearer <the token>`. `/api/health` stays open
> so an uptime check needs no secret. Generate one with `openssl rand -hex 32`. Audio keeps
> working: `/api/audio/ayahs` is gated too, and the browser sends the cookie with the `<audio>`
> element's own request because it is same-origin.

> **The Quran Foundation credentials are optional.** With them set, every Quran fetch goes
> through that API; without them the app uses the open `api.quran.com` exactly as before. Either
> way, read the [developer terms](https://api-docs.quran.foundation/legal/developer-terms/) and
> see [Quran content terms](#quran-content-terms) for what the Foundation has confirmed for this
> studio.

> **Gemini model IDs are retired regularly.** `gemini-2.0-flash` and `gemini-2.5-flash` no
> longer exist and return HTTP 404. Check the
> [current model list](https://ai.google.dev/gemini-api/docs/models) and pick a model that
> accepts audio input. Note that `chirp_3` is a Speech-to-Text model, not a Gemini model, and
> will not work here.

Getting a Gemini key: sign in at [Google AI Studio](https://aistudio.google.com/apikey),
create an API key, and paste it as `GEMINI_API_KEY`. The free tier is enough to try the cloud
providers. **Keep `.env.local` out of version control** — it is already in `.gitignore`.

The sidecar has its own settings (backend, device, thresholds), documented in
[asr-service/README.md](asr-service/README.md).

---

## Audio matching

Upload a recitation, pick a matcher, and the studio produces a timeline of segments.
Every provider returns the same shape and flow through the same timeline-building code, so
they can be swapped freely and compared on the same clip.

| Provider | Needs | Who picks the ayah range | Timing accuracy |
|---|---|---|---|
| **Local** (`align`) | sidecar | detected from audio, or you | **Exact** — cannot drop or garble a word |
| **Local + QUL** (`qul`) | sidecar and the [QUL exports](#mushaf-fonts-and-qul-data) | detected from audio, with QUL's help, or you | **Exact** — the same aligner |
| **Online** (`gemini`) | API key | you | Approximate |

<p align="center">
  <img src="docs/screenshots/QuranClipper_Matching.png" alt="The Source panel in My recording mode with a recitation chosen: the Trim it first step, the timing engine and its state, Match recording and Time it by hand." width="30%">
</p>
<p align="center"><sub>The timing engine says whether it can run right now, and why not if it cannot — here it is ready.</sub></p>

**Local** is the recommended path. It is *given* the Quran text rather than asked to
guess it: the text becomes a fixed CTC target and the model decides only *when* each word was
spoken. Every reference word therefore gets a timestamp by construction, and there is no
corpus search that could put a phrase in the wrong surah.

**Online** does both jobs in one call. Zero local setup, but an LLM has no frame-level time
grounding, so its timestamps are plausible estimates rather than measurements — expect to
correct the boundaries by hand. Prefer `align` whenever the sidecar is available.

**Local + QUL** is **Local** with one difference, in how the passage is found. When it works
out which passage was recited, it also consults two datasets from the
[Quranic Universal Library](https://qul.tarteel.ai):
- the root and stem of every word, so a word the decoder heard in another form still matches
  by its root;
- the list of phrases the Quran repeats, so every place a repeated phrase occurs is weighed,
  and a phrase that could belong to any of them is not taken as evidence of where the
  recitation is.

Once the passage is known, both options align it identically. The option is separate so one
recording can be matched both ways and compared. To compare them across every ground-truth
recording at once, run `asr-service/.venv/bin/python scripts/compare_qul_detect.py`. On the
nine recordings measured so far, both found the same passage every time.

### Checking a match before you publish

Forced alignment cannot fail loudly: hand it any text and any audio and it returns a complete,
confident-looking timeline. A **wrong ayah range therefore produces plausible garbage, not an
error.**

The guard against that is `decodeAgreement` — how far what the recogniser *heard* in each
second agrees with what the aligner *placed* there. Two independent readings of the same audio
describe the same recitation when the text is right, and stop agreeing when it is not: measured
across two clips, 0.89 and 0.87 for the correct range against 0.01–0.12 for six wrong ones. The
sidecar raises a warning below 0.40 and the studio surfaces it.

`referenceCoverage` used to be this guard and no longer can be. Timing now comes from one
global forced alignment, which gives every reference word a timestamp by construction, so
coverage reads 1.00 for a wrong range as readily as for the right one. It is still reported as
a completeness check — how much of the text you supplied was actually recited.

The response also carries `needsReview`, which is set when:

- the sidecar warning fired, or
- the provider is `gemini` (its timing is always an estimate).

`align` with a range you chose yourself and no warning is the only combination that comes
back without a review prompt.

### Correcting a caption, and keeping the correction

Segmentation has to decide whether a given silence ends a phrase, and some of those calls cannot
be made from the audio alone. **Split** cuts the selected caption at the playhead and **Merge**
joins it to the next one, so a wrong boundary is a two-second fix rather than a bug report.

**N to check · Next** on the timeline toolbar (or <kbd>N</kbd>) steps through the captions a match was
least sure of, each marked with an amber dot: a line the aligner ended at a stop mark with no
pause heard there, or a caption scoring under 50%. It is about one caption in ten, and across our
ground-truth clips four of the ten wrong ones were among them -- a place to start, not a
guarantee. The Captions panel says why each is marked; **Looks right**, or splitting or merging it,
clears the mark.

**Shift later captions when I drag**, a checkbox on the timeline toolbar, decides what a drag
affects. Ticked (the default, and how this always behaved) is a *ripple* edit: moving a segment's end shifts every segment after
it, each keeping its length, so one drag re-seats the whole timeline. That is the wrong tool for
fixing a single boundary — shortening a segment drags everything after it earlier, and opening a
gap then extending the previous segment closes the gap again. Unticked moves one edge at a time,
and an end stops where the next segment begins. The choice is remembered per browser.

Once a timeline is right, **Ground truth** in the header's ⋯ menu (development builds) downloads it as a scoring file. Drop it
in `scripts/` and run:

```bash
./gauge.sh
```

That is the whole loop. No arguments: the file records its own clip name, passage, length and
trim window, so nothing has to be remembered or retyped. `gauge.sh` re-runs the aligner on every
recording you have ground truth for, scores each one, and also runs the two rule suites — because
a threshold can score better on every scoreable clip while breaking a case reported by ear on a
clip nobody has written ground truth for yet. Both have to be green.

To ask whether one threshold is set right:

```bash
asr-service/.venv/bin/python scripts/sweep.py MIN_UNMARKED_PAUSE_SEC
```

That re-runs the aligner across a grid of values and reports which scores best **across all
clips**. It is a parameter sweep, not advice — a value that wins on one recording and loses on
another is not an improvement, and this is what makes that visible. More ground-truth files make
it more trustworthy; with only one clip it has repeatedly preferred the wrong value.

**Ground truth** is offered in a personal studio, in development and in a production build
alike, since the file it writes is only useful next to this repository. A public studio never
shows it, and its server refuses the route.
`NEXT_PUBLIC_DEV_TOOLS=1` now only shows the preview's frame-rate readout in a build.

See [docs/ALIGNMENT.md](docs/ALIGNMENT.md#growing-the-ground-truth) for the format.

**Do not read `confidence` as "this is the right passage."** For `gemini` it is a
self-assessed score that runs high regardless. For `align` it is mean per-word
acoustic sharpness, which is useful for spotting a muddy recording but does *not* separate a
correct range from a wrong one — [docs/ALIGNMENT.md](docs/ALIGNMENT.md) has the measurements.

---

### Mushaf fonts and QUL data

Some options read exports from the [Quranic Universal Library](https://qul.tarteel.ai) (QUL),
which Tarteel publishes. QUL has no API; its downloads need a free QUL account. Nothing here
ships with the repository, because `data/` and `public/fonts/` are not tracked. Without the
exports, the options that need them say so, and everything else works as before.

**The mushaf fonts.** Without them the Arabic is drawn in Amiri, which every installation has,
and the other faces are greyed out in the Style panel. To add them, download these from QUL's
font resources into `data/qul/fonts/` and run `node scripts/qul-import.mjs`, which unpacks them
into `public/fonts/`:

| Face | File, as QUL names it |
|---|---|
| Madani Mushaf (the default) | `qpc-v2-woff2.zip` -- one font per printed page, 604 of them |
| Digital Khatt | `DigitalKhattV2.otf.zip` |
| Digital Khatt IndoPak | `DigitalKhattIndoPak.otf.zip` |
| Indopak Nastaleeq | `IndopakNastaleeqFont.woff2.zip` |
| Surah headings | `surah-name-v4.woff2.zip` and `surah-name-ligatures.json.bz2` |

Or copy `data/qul/` and `public/fonts/` from a machine that already has them. Either way, a
server that is already running needs no rebuild: it checks the files on every page load.

| For | Download from QUL | Put it in |
|---|---|---|
| **Local + QUL** | morphology (word roots, lemmas and stems) and mutashabihat | `data/qul/`, then run `node scripts/qul-import.mjs` |

**Local + QUL** works on any recording, uploads included, and needs nothing beyond those files.
The built-in reciters need nothing from QUL: they come from the Quran Foundation (see above).

## Translations

The line under the Arabic is a choice, not a constant. **Translations › Change**, in the Captions
tab right above the translation boxes, opens every edition the configured upstream publishes — 126 of them on
the open API — grouped by language and searchable by translator, because the question is rarely "where is English", it is
which of the eight Urdu translations this one is.

Up to three go on the card at once, in the order you pick them, which is how a recitation clip
reaches an audience that is not monolingual. Three is the cap because the card fits its text by
shrinking it: a fourth would not overflow, it would make all four unreadable. An Arabic-script
translation is drawn right to left in the verse face, and each block sets its own direction, so
two languages running opposite ways sit correctly on the same card.

<p align="center">
  <img src="docs/screenshots/QuranClipper_Translations.png" alt="The translation picker: the editions already on the card as numbered chips, a search field, and the full list grouped under language headings." width="62%">
</p>

A translation chosen an hour into an edit reaches a timeline the aligner built from an upload
just as readily as one that came from **Load ayahs & audio** — the text is fetched by verse key
rather than by however the captions got there. A saved project keeps the choice and the text; a
draft keeps only the choice, because three translations across Al-Baqarah is megabytes the API
will hand back on request.

### Which translation is the default

Saheeh International (`20`), which both upstreams carry. `QURAN_TRANSLATION_ID` and
`NEXT_PUBLIC_QURAN_TRANSLATION_ID` set another; the server reads the first and the browser the
second, and they are meant to agree.

Which upstream answers is decided on the *answer* rather than on the status code. A response
that comes back without a usable translation — a chapter the configured API does not hold, a
sandbox that returns ayahs with empty captions — is asked for again from the open API, and
every text request carries Saheeh International alongside the configured id. Configuring the
Foundation API cannot leave the studio worse off than it was without it.

### Editions installed locally

An installation can hold translation editions of its own, served from disk rather than
fetched: one JSON file per edition under `data/local-translations/`, listed in a
`manifest.json` beside them (`src/lib/localTranslations.ts` documents the shape). None ship
with the repository — `data/` is ignored — so a fresh clone has none and behaves exactly as
above. An installed edition appears in the picker, fills its own slot on the card, and can be
made the default through `QURAN_TRANSLATION_ID`. Installing one is your responsibility, and so
are the terms it comes under.

### Quran content terms

The Quran Foundation has confirmed two things for this studio:

- **Publishing exported videos** on YouTube Shorts, TikTok and similar platforms is permitted
  use, not redistribution. Redistribution, in their sense, is making the data available to
  others through your own API or as a dataset.
- **Saved projects may keep verse and translation text indefinitely**, provided the stored copy
  is checked against the upstream, and updates, deletions and invalidations applied, at least
  once every seven days. The studio does this — see
  [Keeping stored Quran content current](#keeping-stored-quran-content-current).

The Quran text itself is never editable in the studio. A caption chooses *which* of an ayah's
words are on screen; it cannot change them.

### Keeping stored Quran content current

Every saved project records when its Quran content was last checked (`synced_at`). Whenever the
saved-projects list is read — which is also how a project is opened — any project not checked
in the last seven days is brought up to date first: the Arabic, the word list and its mushaf
glyphs, and each chosen translation are fetched again by verse key and written over the stored
copy. Timings, which words are hidden, and your own corrections to a translation are yours and
are left alone. A translation the upstream no longer serves is removed from the project, and
if that leaves none, the default takes its place. The auto-saved draft is checked the same way
when it is older than seven days.

With the Quran Foundation's client id and secret set, the text a project is checked against is
not fetched from the ordinary API: it comes from a copy of the Foundation's text kept through
Content Sync, as its terms ask of content that is kept — the verse text and word list, the QCF V2
and Uthmani Hafs mushafs, the English word glosses and each translation a project uses (about
20 MB, in `~/.local/share/quran-clipper/qf-text/`). `./start.sh` and the running studio sync it
on the same schedule as the recordings (`node scripts/qf-text.mjs sync` by hand). A translation
no project used before is added the first time one is checked with it; until then, and whenever
the copy has gone more than seven days unsynced, projects are left unchecked and tried again.
Without the keys, projects are checked against the open API as before.

The built-in reciters' recordings on disk are kept current through the Foundation's Content Sync
API, daily: `./start.sh` and the running studio (which looks every six hours) sync
each recitation not synced in the last day, fetch again any surah whose files or word timings the
Foundation changed, and remove anything it no longer publishes (`node scripts/qf-reciters.mjs sync`
does the same by hand). With the client id and secret, a surah's first download is listed from
the same Content Sync snapshot, or from the open API when the snapshot cannot be reached. Syncing needs the client id and secret.

---

## Warsh, in testing

The studio has two riwayat. **Hafs ʿan ʿĀsim** is the one everything here was built for. **Warsh ʿan
Nāfiʿ** is new and still being tested, so check every word against a Warsh mushaf before you post.

Choose **Hafs** or **Warsh** at the top of Source. The studio is amber in Hafs and green in Warsh, and
always writes the name beside the colour.

**What is different in Warsh**
- **Its own text and font**, both the King Fahd Glorious Quran Printing Complex's (v3.0), used as
  published and unchanged.
- **Its own ayah numbers.** Warsh counts 6,214 ayahs, not 6,236: "King of the Day of Judgement" is
  1:3 in Warsh and 1:4 in Hafs. Translations and tafsir are published by the Hafs numbers, and are
  brought to the Warsh ayah they belong to.
- **Its name on the video.** رواية ورش عن نافع is written under the surah's name unless you turn it
  off, and in the description and hashtags for posting.
- **A tick box before exporting**, to say you checked the words, until the testing ends.

**What it cannot do yet**
- **Your own recordings cannot be matched.** The matcher knows only the Hafs text and would put it
  over a Warsh recitation. The studio says so rather than trying.
- **Some surahs only**, a few from each of nine reciters:

  | Reciter | Arabic | Surahs |
  |---|---|---|
  | Hisham Al Haraz | هشام الهراز | 1, 14, 25, 36, 40, 67, 70, 78 |
  | Al Uyoun Al Kushi | العيون الكوشي | 1, 18, 36, 67, 78 |
  | Yassin Al Jazairi | ياسين الجزائري | 1, 18, 36, 67, 78 |
  | Mahmoud Khalil Al-Husary | محمود خليل الحصري | 1, 36, 67, 78 |
  | Abdul Basit Abdul Samad | عبد الباسط عبد الصمد | 1, 36, 67, 78 |
  | Ibrahim Al-Dosari | إبراهيم الدوسري | 1, 36, 67, 78 |
  | Abdul Karim Al Daghoush | عبد الكريم الدغوش | 1, 16, 84 |
  | Ahmed Diban | أحمد ديبان | 1, 18 |
  | Rasheed Ifrad | رشيد إفراد | 1 |

- **A translation follows the Hafs reading.** Where Warsh has another word, the published
  translation may not say so.

**On a studio of your own**, Warsh appears only once its files are there; until then the studio is
Hafs alone and does not mention Warsh. Nothing here downloads them: the recordings and their prepared
captions go in `~/.local/share/quran-clipper/warsh-samples/studio/` (`WARSH_SAMPLES` moves
`warsh-samples`), and the Complex's font, from its
[developer platform](https://qurancomplex.gov.sa/quran-developer-platform), is
`public/fonts/unicode/kfgqpc_warsh_v30.ttf`. With a [database](#database-optional), run
`npm run db:push` once after updating.

How the riwayat differ, and what adding another would take, is in [docs/RIWAYAT.md](docs/RIWAYAT.md).

---

## Using the studio

The studio is one screen: a **side rail** of icons on the left — **Source** and **Captions**,
then the look in five parts, **Presets**, **Text**, **Background**, **Card** and **Watermark** —
each opening its own panel beside it, the **preview** in the middle, and the **timeline** running
the full width beneath them. **»** at the top of the rail shows each icon's name; it is off until
you choose it and remembered in your browser. On a phone the same panels sit under three tabs,
**Source**, **Captions** and **Style**. The rail follows the order a clip is made, but nothing is
hidden behind a step: every panel is reachable at any time, and you can change which words are shown, the timing
and the styling in any order, which is how the work actually goes.

**Source — what you are making**
Source shows one way in at a time, chosen at the top: **Built-in reciter** or **My recording**.
1. **Built-in reciter**: choose a surah, an ayah range and a reciter, then **Load ayahs & audio**.
   **Bookmark this passage** keeps the surah and ayahs a click away, and the star beside the
   reciter puts them at the top of the list, above the ones used lately. All three are kept in
   your browser.
2. **My recording**: drop or choose your own recitation — audio **or video** — pick a timing
   engine, then **Match recording** (or **Time it by hand**). For a video, its audio drives the
   timing and a checkbox offers the footage as the background, synced to playback.
   Or **paste a link** -- YouTube, SoundCloud, or any page or file yt-dlp can read -- and
   **Fetch**: the server downloads its audio only, even from a video, and it is taken as an
   upload is (local studio only; needs yt-dlp, which `./install.sh` installs). Once matched,
   any stretch of more than about four seconds with no Quran heard in it -- talk, a reminder,
   an advert -- is shaded **Not Quran** on the timeline, with buttons to cut all of them out or
   to make clips of the recitation between them.
   - **Local** detects the passage from the audio and times every word locally.
   - **Local + QUL** does the same, and also uses QUL's word roots and repeated phrases to find
     the passage. See [QUL data](#mushaf-fonts-and-qul-data).
   - **Online** works with nothing installed, but the timing is estimated rather than measured.
   - Options that need something you do not have say so, and say what to do about it.
   - **Screen breaks** (fewer / normal / more caption breaks inside an ayah) is under *Advanced*,
     and on a matched recording's summary as well, where it re-cuts the captions at once —
     about half a second, with no new match. If the captions were edited since, it asks first,
     and Ctrl+Z brings the previous cut back.
   - Once a passage is loaded or matched, Source becomes a summary of the clip — passage, audio,
     length, how it was timed — with **Edit source and match** to reopen the form with the
     recording kept and *Advanced* open, to re-match, and a
     *Next: review captions* card counting the captions marked for checking.
   - **Trim audio** is in the header's ⋯ menu and available at any point — before matching,
     after styling, even after a first export. Existing segment times are adjusted for you, so
     your timeline edits survive a re-trim.

**Timeline — when each ayah happens**
3. Each ayah is a block whose width is its real duration, drawn over the waveform of the audio.
4. Press <kbd>SPACE</kbd> to play or pause. Tap <kbd>B</kbd> at the end of each ayah to set its
   boundary and move to the next one — the recitation keeps playing while you do.
5. Drag either edge of a block to adjust it. Moving an end pushes the following ayahs along so
   the timeline stays contiguous.
6. Click a block to select it; it opens in the Captions panel, unless a part of the look is open, where
   clicking through captions is how a look is checked against each of them. Zoom in when a
   boundary needs to land between two words.

**Captions — what each caption says**
7. *Caption 3 of 7*, its ayah and times, and previous / next. A caption marked for checking says
   why, with **Looks right** and, where it applies, **Merge with next**. The badge on the tab
   counts how many are left.
8. The Arabic, read-only — it is always the corpus's text for that ayah — word by word: tap a word
   to hide it from the video. Then **Translations** — which editions every caption carries — and
   the caption's translation, fine timing nudges (±0.2 s), and
   **Split at playhead**, **Merge**, **Duplicate** and **Delete**. Moving a caption, adding one and
   renumbering its ayah are under **More**; an added caption takes the gap before the next one, or
   the second half of the caption it follows, so it never overlaps another.

**Style — how it looks**
9. A row of presets (**All 6** shows the rest), then four sections — **Text** (fonts, sizes,
   colours), **Card** (layout and
   badge), **Background** and **Watermark**. Each says what it is set to while closed.

**Above the preview**
10. **Frame** chooses the platform, and with it the shape: 9:16, 16:9, 1:1 or 4:5. Export opens on
    the same platform.

**Throughout**
11. <kbd>Ctrl</kbd>+<kbd>Z</kbd> and <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd> undo and redo
    across the timeline, the selection and the styling. <kbd>?</kbd> lists every shortcut.
12. The working project is saved to this browser a couple of seconds after it stops changing and
    offered back next visit — offered, not applied. The header says when it was last kept, and
    **Save to Projects** beside it saves the clip to the projects list.

<p align="center">
  <img src="docs/screenshots/QuranClipper_Shortcuts.png" alt="The keyboard shortcuts dialog, listing space, B, N, undo, redo, question mark and escape." width="52%">
</p>

Then save the project and export.

> A built-in reciter's ayahs start and end where their own files do, so a load is timed
> exactly; **Align to audio** splits a long ayah where the reciter pauses.

---

## Export

Two paths, chosen by what the browser can do. Where `VideoEncoder` and `VideoDecoder` exist —
Chrome and Chromium — frames are encoded one at a time with WebCodecs and muxed to **MP4**
(H.264, with AAC audio, or Opus where the browser has no AAC encoder). Nothing runs in real
time, the tab does not have to stay visible, and video backgrounds are demuxed and decoded in
order rather than seeked, so they come along. Everywhere else the canvas is recorded live with
`MediaRecorder` to **WebM** (VP9/opus, falling back to VP8/opus). That path captures the
preview, so it cannot exceed 1080p — the higher resolution buttons are disabled with the reason
attached rather than quietly producing something smaller than was asked for.

**Chrome or Chromium is recommended**, and is what gets you the first path.

<p align="center">
  <img src="docs/screenshots/QuranClipper_Export.png" alt="The export dialog: the platforms to render for, each with its shape and any re-layout or length note, quality and frame rate, a one-line summary, and Render video." width="52%">
</p>

### Before and after a render

**Before**, the dialog says what the render is about to do that nobody would choose: a stretch
of a hand-cut background lane with no block over it, which paints the plain gradient, and a
background this browser cannot read at all (the gradient again) or can only read by seeking,
which renders correctly but slowly. Each background is opened once per session to find out,
without holding up the Render button.

**After**, *Check this render* reads the finished file and compares it with what was asked for:
its length against the trim; where its first and last seconds of audio sit in the recording,
matched on the waveform, so a cut-off beginning is measured rather than noticed later; and a
strip of the frame beside the text sampled every second or so, which catches the plain gradient
where a clip should be and a clip that stopped moving for several seconds. It runs on a click,
since it reads the whole file.

**Every render saves the project it was made from** — in this tab, in a queue, or sent to the
server, where it is saved as the job is sent — as a project of its own named after the
file (`… Clip → Al-Fatihah_1_1-7.mp4`), so any exported video can be reopened and rendered
again. It never overwrites a project you saved yourself, and rendering the same thing twice
saves it once. Under *Projects → Rendered videos*, **Open the project it was rendered from**
opens it. On a public studio the project goes to the visitor's browser like any other.

### Several renders in a row

Tick more than one platform under *Where is it going?* and **Render N videos** queues one render
each and runs them one after another, switching the studio to each one's shape and back to yours
at the end. A single platform in the studio's own shape renders straight away instead, which is
what keeps the result screen with its downloads, caption and render check. Finished files stay in the list to download, named with their
shape (`…_9x16.mp4`, `…_1x1.mp4`) so they do not overwrite each other. Waiting renders can be
reordered or removed, and stopping the queue stops the one rendering. Like a single render it
runs in the open tab.

### Rendering in the background

*Render on the server, so this tab can be closed* hands the renders to the studio's own server
instead, so it carries on
after the tab is closed — or the laptop lid, or the phone screen. The studio sends the project, the
recording and any uploaded backgrounds; the server opens its own headless Chrome on a hidden render
page, which draws the clip with the same canvas code and the same frame-by-frame encoder as the
tab, so the file matches the preview. ffmpeg then puts the original recording back under the
picture as AAC (a headless Chrome can encode H.264 but not AAC). Renders run one at a time, are
listed in the export dialog with their progress, and wait there to download the next time it is
opened. A render the server was in the middle of when it stopped is run again when it comes back.

It needs Chrome or Chromium and ffmpeg on the machine the studio runs on; the option only appears
when both are found. It is **off in production** unless `RENDER_ENABLED=1`, because each render
occupies the machine for its length. Jobs and their files are kept under `data/renders/`
(gitignored); removing one from the list deletes its folder. Measured on the development machine:
36 s of 1080×1920 at 60 fps in 12–13 s.

### Where the clip is going

A platform sets the frame shape, the resolution and the bitrate together. Each one in the list says,
before anything renders, whether it will be re-laid out to its shape and whether the clip runs
longer than it accepts. Resolution used to be
welded to the aspect ratio, so "make this look good on Reels" and "make this look good on a
television" produced the same file; they are now different renders.

| Platform | Ratio | Frame rate | Platform ceiling |
|---|---|---|---|
| **YouTube Shorts** | 9:16 | 30 | 3 minutes |
| TikTok | 9:16 | 30 | 10 minutes |
| Instagram Reels | 9:16 | 30 | 90 seconds |
| Instagram Portrait | 4:5 | 30 | 90 seconds |
| Instagram Feed | 1:1 | 30 | 90 seconds |
| YouTube | 16:9 | 60 | — |
| Facebook Reels | 9:16 | 30 | 90 seconds |

Shorts leads the list, so a 9:16 project opens on it. A clip longer than the platform accepts
says so before the render rather than after the upload.

### Quality

The tier sets the long edge of the frame and how many bits each pixel gets. Higher tiers spend
fewer bits per pixel because there are far more pixels — 4K at the 1080p rate would be 40 Mbps
of a mostly still frame.

| Tier | Long edge | Bits/pixel | A 9:16 frame at 30 FPS |
|---|---|---|---|
| 1080p | 1920 | 0.16 | 1080×1920, ~10 Mbps |
| 1440p | 2560 | 0.12 | 1440×2560, ~13 Mbps |
| 4K | 3840 | 0.08 | 2160×3840, ~20 Mbps |

**Those bitrates are deliberately above what the platforms keep.** Every one of them re-encodes
an upload, and a second encode of an already-thin H.264 stream is where Arabic text goes soft at
the edges. The headroom is what survives that pass.

What stops it being unbounded is memory rather than taste, and the budget is what the render
*spends*, not what it produces. Building an MP4 here costs about four times the finished file:
the chunks are collected, `fastStart: 'in-memory'` assembles them into a second buffer so the
index sits at the front, and the Blob copies that again — measured at 179 MB of heap for a
44 MB export and 594 MB for a 129 MB one. So the ceiling is ~1.25 GB of memory, which is a file
of ~310 MB. A plan over it steps down a tier, then gives up bitrate, and says which of the two
it did; a clip that will not fit however it is planned says that too, before the render starts.
Lifting the ceiling means streaming the muxer's output rather than holding it, which costs the
index its place at the front of the file.

The frame-by-frame encoder builds its own canvas at the chosen size, so a 4K render is only
larger numbers — nothing in the painting code is written in fixed pixels.

### Uploading to YouTube

With `NEXT_PUBLIC_YOUTUBE_CLIENT_ID` set (see `.env.example`), a finished render can go straight
to your channel: private, unlisted, public or scheduled. The video goes from the browser to
Google; the studio never holds it.

Add the same OAuth client's `GOOGLE_CLIENT_SECRET` and you sign in once per browser. The server
trades that sign-in for a refresh token, sealed with AES-256-GCM in an httpOnly cookie on that
browser, and every later upload gets a fresh token from it with no pop-up. *Disconnect*, under
the upload button, revokes it at Google. Without the secret, Google asks again every hour.

Two things only you can do in Google Cloud: **publish the OAuth consent screen** (in Testing,
Google ends these sign-ins after 7 days), and pass YouTube's API audit, until which every
upload stays private whatever was chosen.

### Sending to TikTok

With `TIKTOK_CLIENT_KEY` and `TIKTOK_CLIENT_SECRET` set (see `.env.example`), a finished render,
and each clip in the export queue, can go to your TikTok inbox as a draft: you finish it in the
TikTok app, where the caption is pasted (the button beside it copies it) and nothing is public until
you press Post. TikTok allows five unfinished drafts a day.

TikTok signs in by redirect, to an **https** address registered with the app as
`https://your-studio/api/tiktok/callback`, so this works on a studio served over https, not on
plain `http://localhost`. Its token calls need the secret, so the server makes them, keeps the
tokens sealed in an httpOnly cookie on that browser, and passes the file on to TikTok in pieces of
16 MB. Until TikTok reviews the app, only the sandbox's target users can sign in.

---

## API reference

App routes:

| Method | Route | Description |
|---|---|---|
| `GET` | `/api/quran/surahs` | All 114 surahs |
| `GET` | `/api/quran/verses?surah=&start=&end=&reciter=` | Verse data and audio URL |
| `GET` | `/api/quran/translations` | Every translation the configured upstream publishes, grouped for the picker |
| `GET` | `/api/quran/translation?surah=&start=&end=&ids=` | The text of up to five translations for one passage, keyed by verse |
| `POST` | `/api/audio/match` | Match audio to a timeline (`provider=align\|qul\|gemini`) |
| `GET` | `/api/audio/match` | Which providers are configured and reachable |
| `GET` | `/api/audio/ayahs?reciter=&surah=&start=&end=` | A built-in reciter's passage: its ayah files laid end to end, range requests included |
| `GET` | `/api/background/resolve?url=` | Turns a Pexels page link into the media file link |
| `GET` | `/api/background/match?seconds=&orientation=` | A Pexels background about as long as a matched clip |
| `GET` | `/api/tiktok/connect`, `/api/tiktok/callback` | TikTok sign-in, in a pop-up |
| `POST` | `/api/tiktok/{state,init,chunk,status,disconnect}` | Sending a render to TikTok drafts (same-origin) |
| `POST` | `/api/audio/url` | A link's audio, fetched with yt-dlp, as an MP3 (local studio only) |
| `POST`, `GET` | `/api/audio/long` | Reads and cuts a recording too long to trim in the browser (local studio only) |
| `GET` `POST` | `/api/projects` | List / save projects |
| `DELETE` | `/api/projects?id=` | Delete one saved project (`404` if it is already gone) |
| `GET` `POST` | `/api/exports` | List / save export records |
| `GET` | `/api/gpu` | Encoder capability reference |
| `GET` `POST` `DELETE` | `/api/render` | Background renders: list (and whether this server can), send one, cancel or remove; `?id=` downloads the file |
| `GET` `PATCH` `PUT` | `/api/render/worker` | The headless render page's own traffic, behind each job's key |
| `GET` | `/api/health` | App, database and sidecar in one answer — the one route `STUDIO_TOKEN` leaves open |

Sidecar routes (default `http://127.0.0.1:8000`) are documented in
[asr-service/README.md](asr-service/README.md#api).

Aligning a clip without starting the web app:

```bash
curl -s -X POST http://127.0.0.1:8000/align \
  -F "audio=@clip.mp3" \
  -F $'reference=33:21\tلَّقَدْ كَانَ لَكُمْ فِى رَسُولِ ٱللَّهِ' | python3 -m json.tool
```

---

## Project structure

```
src/app/                     Next.js pages and API routes
  api/audio/match/           Matcher endpoint and provider dispatch
  video-creator/             The studio page
src/components/              VideoCanvas, Timeline, Inspector (the Captions panel),
                             StyleConfigPanel, StyleSection, PanelTabs, FrameBar, GpuExportModal,
                             ExportChoices, SavedProjectsDrawer (Projects), ProjectList, HowItWorksDialog, AudioTrimModal,
                             TranslationPicker, TranslationChooser, ShortcutsDialog,
                             HealthStrip, ColorField, Dialog, ConfirmDialog, Button, Status,
                             OverflowMenu, PaletteSwitcher, LocaleProvider, LanguageSwitcher
src/hooks/                   useAudioPlayback, useTimelineEditing, useTransportKeys,
                             useVideoExport, useEditHistory, useAutoSaveDraft,
                             useMediaDurations, useTranslationCatalogue
src/db/                      Drizzle ORM connection and schema
src/lib/
  quranData.ts               Surahs, reciters, backgrounds, fonts, sample data
  quranApi.ts                The one door every Quran fetch goes through, and the
                             open / Quran Foundation upstream choice
  quranCorpus.ts             Quran text fetch with a memoised chapter cache
  translations.ts            Picker logic: grouping, search, the three-at-once cap
  translationCatalogue.ts    The fetched edition list, cached for the session
  arabic.ts                  Arabic normalisation
  matchTypes.ts              Shared segment/result shape for every provider
  matchTimeline.ts           Provider-agnostic segment -> timeline building
                             (also trimTimeline: clips/rebases segments to a trim window)
  forcedAligner.ts           Local forced-align provider (recommended)
  geminiMatcher.ts           Online Gemini provider
  audioTrim.ts               In-browser decode/slice/re-encode for the trim editor
  waveform.ts                Cached peak data for the timeline's waveform track
  verseEdits.ts              Pure timeline edits shared by the timeline and inspector
  editHistory.ts             Undo/redo stack, with edits inside 600ms folded into one
  draftStore.ts              The auto-saved working project, kept in this browser
  backgroundTimeline.ts      Which background is on screen at a given second
  backgroundLibrary.ts       Backgrounds you added, uploads held in IndexedDB
  mediaDuration.ts           Clip lengths, and how many times one repeats in a block
  exportPresets.ts           Platform, tier and frame rate -> one export plan
  exportQueue.ts             Several renders in a row: order, cancel, per-shape file names
  exportRoute.ts             Whether an export renders now, through the queue, or on the server
  projectSearch.ts           Finding a saved clip, and the shapes it was rendered in
  frame.ts                   The platform the frame is shaped for, and what its app covers
  stylePresets.ts            The whole-look presets of the Presets panel
  batchMatch.ts              Matching several recordings, one after another
  glBlur.ts                  The background blur in WebGL, used where it is the faster one
  serverRender.ts            Background renders: the job, what travels with it, the ffmpeg step
  renderJobs.ts              Background render jobs on disk, under data/renders/
  renderRunner.ts            Runs them one at a time: headless Chrome draws, ffmpeg finishes
  offlineExport.ts           The frame-by-frame WebCodecs render
  videoFrames.ts             In-order demux/decode of a video background
  exportName.ts              The suggested file name, read off the timeline
  exportHealth.ts            What the export dialog can promise on this browser
  exportWarnings.ts          Lane gaps and unreadable backgrounds, said before a render
  renderCheck.ts             A finished render against the trim: length, edges, background
  renderCheckRunner.ts       Reads the file back in the browser for renderCheck
  frameLayout.ts             Where the text, badge and waveform sit, per layout
  surahBadge.ts              The surah badge in each of its styles
  i18n.ts                    Locale registry, cookie name, direction
  i18n.en.ts                 English interface copy -- the Dictionary type is derived from it
  i18n.ar.ts                 Arabic interface copy, typed against the English one
asr-service/                 Python sidecar
  app/align.py               CTC forced alignment, phrase segmentation, repeat detection
  app/phoneme*.py            Phoneme models: word starts, the phoneme lab, isti'adha and basmala
scripts/                     Standalone scripts reproducing the docs/ALIGNMENT.md measurements
docs/ALIGNMENT.md            Why alignment is built this way, with measurements
```

**Tech stack:** Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4,
Drizzle ORM + PostgreSQL, Quran.com API v4 and the Quran Foundation content API,
WebCodecs + `mp4-muxer` + `mp4box` for export, FastAPI + PyTorch/torchaudio, NeMo, ONNX Runtime.

Anything pure — timeline edits, export planning, draft serialisation, the translation
picker's grouping and search — is a `src/lib/*.ts` module with a `*.test.ts` beside it, run
with `npm test`.

### Development

```bash
npm run dev          # start the dev server
npm run typecheck    # tsc --noEmit
npm run lint         # eslint
npm run test:browser # the studio used in a real browser (needs a build; the matching test needs the aligner)
npm test             # vitest, over src/**/*.test.ts
npm run build        # production build
npm run db:push      # apply src/db/schema.ts to DATABASE_URL
npm run db:studio    # browse the database in Drizzle Studio
```

> Every string in the interface is written once in `src/lib/i18n.en.ts`, and the `Dictionary`
> type is derived from it. A key added there makes `src/lib/i18n.ar.ts` fail `npm run typecheck`
> until it is translated -- which is the only thing that keeps the two languages from drifting.

---

## Database (optional)

**You do not need this.** With `DATABASE_URL` unset, saved projects and export records are
kept in memory — everything works, but they disappear when the dev server restarts. Set up
Postgres only if you want saved clips to survive a restart.

Three tables are defined in [`src/db/schema.ts`](src/db/schema.ts): `projects`, `exports`,
and `preset_templates`.

### 1. Start Postgres

Any Postgres 14+ will do — a system install, a managed instance, or a container. With Podman
or Docker:

```bash
podman run -d --name quranclipper-db --restart=unless-stopped -e POSTGRES_USER=quranclipper -e POSTGRES_PASSWORD=quranclipper -e POSTGRES_DB=quranclipper -p 127.0.0.1:5432:5432 -v quranclipper-pgdata:/var/lib/postgresql/data docker.io/library/postgres:16-alpine
```

The named volume is what makes the data outlive the container. Swap `podman` for `docker` if
that is what you run; the arguments are identical.

Check it is accepting connections:

```bash
podman exec quranclipper-db pg_isready -U quranclipper
```

### 2. Point the app at it

Add the matching connection string to `.env.local`:

```bash
DATABASE_URL=postgres://quranclipper:quranclipper@127.0.0.1:5432/quranclipper
```

Use a real password if this is not a throwaway local database.

### 3. Create the tables

```bash
npm run db:push
```

This reads `DATABASE_URL` from `.env.local` and applies the schema directly — no migration
files, which suits a single-developer setup. Verify:

```bash
podman exec quranclipper-db psql -U quranclipper -d quranclipper -c '\dt'
```

You should see `exports`, `preset_templates`, and `projects`.

### 4. Restart the dev server

Next.js reads the environment at boot, so a running server will not pick up a newly added
`DATABASE_URL`. After restarting, **Save Project** reports `Project Saved!`; if it still says
`Saved (this session)`, the app is still on the in-memory fallback.

### Notes and gotchas

- **A placeholder `DATABASE_URL` is worse than none.** The API checks whether the variable is
  set, not whether it connects, so a leftover `postgres://USER:PASSWORD@HOST:PORT/DATABASE`
  bypasses the in-memory fallback and every save returns HTTP 500.
- **Re-run `npm run db:push` after editing `src/db/schema.ts`** — and after pulling a version
  that adds columns (Warsh added `show_riwayah`). Layouts and badge styles added `layout` and `badge_style` to `projects`; on a
  database created before them, both listing and saving projects fail with a 500
  (`column "badge_style" does not exist`) until `npm run db:push` has run once.
- **Exported videos are not stored in the database.** Only metadata is; the video itself is a
  browser blob URL that dies with the tab.
- **If the container is not running, saves fail with a 500.** The response says which failure
  it was — `connect ECONNREFUSED 127.0.0.1:5432 — the database named by DATABASE_URL is not
  reachable…` — and the reason is on the **Save project** button as a tooltip. Start the
  container and try again. `--restart=unless-stopped` brings it back after a reboot, but only
  once the container runtime itself starts; on a desktop that usually needs
  `systemctl --user enable --now podman-restart.service`. Check with `podman ps` before
  assuming the app is at fault.
- Stop and start the database with `npm run db:stop` / `npm run db:start`, and check it with
  `npm run db:status`. These wrap `scripts/db.sh`, which uses podman if it is installed and
  docker otherwise, and creates the container on first run — so `npm run db:start` is all you
  need whether or not it exists yet. The equivalents by hand are `podman stop quranclipper-db`
  / `podman start quranclipper-db`. To wipe it completely, `podman rm -f quranclipper-db && podman volume rm
  quranclipper-pgdata`.

---

## Troubleshooting

**`POST /api/projects 500` and saving fails**
Read the `error` in the response — it names the cause and, for the two common ones, the fix.
Hovering **Save project** in the studio shows the same line. `connect ECONNREFUSED` means the
database is not running (`npm run db:start`); `column … does not exist` means the
schema is behind (`npm run db:push`). The other frequent cause is a `DATABASE_URL` that is set
but unreachable — most often the placeholder `postgres://USER:PASSWORD@HOST:PORT/DATABASE`
left uncommented in `.env.local`. The API only falls back to in-memory storage when the
variable is *unset*, so a broken value fails every save. Either comment the line out or follow
[Database](#database-optional).

**`pip install -r requirements.txt` fails on `nemo_toolkit`**
Almost always Python 3.13+, which has no wheels for several of its dependencies and falls back
to building from source. Rebuild the virtualenv with `python3.12 -m venv .venv`. The sidecar
needs NeMo: its align model is a NeMo checkpoint.

**`/align` fails with a 401 or `GatedRepoError`**
`Muno459/fastconformer-quran` is a gated repo and the machine has no Hugging Face credential.
Accept its terms at <https://huggingface.co/Muno459/fastconformer-quran>, create a read token,
then run `hf auth login` inside `asr-service/.venv`. The sidecar warns about this at startup
when it finds no stored token.

**"Helper not running" on the Local button**
The sidecar isn't running, or `ASR_SERVICE_URL` is wrong. Start it and check
`curl http://127.0.0.1:8000/health`. The provider selector polls on page load, so reload
afterwards.

**"Backend not loaded" on Local, or `/align` returns a `VersionError` about protobuf/onnx**
The sidecar is running under the wrong Python. Even with the virtualenv activated, bash can
still use a cached path to a different `uvicorn`. Fix it with:

```bash
cd asr-service && hash -r && ./run.sh
```

The sidecar prints which interpreter it is running as at startup when this happens, and
`/health` reports `alignReady: false` with the reason.

**The detected surah doesn't appear on the timeline**
The match failed, so nothing was updated and the studio kept your manual selection. Check the
status banner under the upload panel for the error — most often it is the backend problem
above.

**"Only N% of the supplied text could be matched to this audio"**
The ayah range doesn't match the recording, or the recording covers only part of it. Narrow
or correct the range and match again. This warning is working as intended — it is the main
protection against a confident-looking but wrong timeline.

**A word is smeared across several seconds**
Usually an unmodelled repeat: the reciter said something the reference text contains only
once. Long melodic elongation (*madd*) also legitimately produces multi-second words.

**The first alignment request is slow**
Model weights download on first use and load on first request. Later requests reuse the
cached model.

**Gemini returns 404 for the model**
The model ID in `GEMINI_MODEL` has been retired. Pick a current one from
[Google's model list](https://ai.google.dev/gemini-api/docs/models) and restart the dev server.

**Gemini returns 503 "high demand"**
A transient capacity error on Google's side. The client retries once automatically; if it
still fails, switch to the **Local** matcher or try again in a minute.

**No audio after "Load Ayahs & Audio Data"**
An error banner names the specific cause. Try a different reciter or upload your own file.

**Dev server freezes**
```bash
rm -rf .next
npx next dev --webpack
```

---

## Limitations

- **Warsh is in testing**, and your own recording can be matched in Hafs only. See
  [Warsh, in testing](#warsh-in-testing).
- **Always review an AI-generated timeline before publishing.** Forced alignment cannot report
  that it was handed the wrong text; decode agreement is a strong guard, not a guarantee.
- If NeMo fails to load, the sidecar says so with the reason, and the studio shows it before
  you upload anything — most often it means the service was started outside its virtualenv.
- A built-in reciter's ayahs are exact without any alignment -- each is its own file -- but a
  long ayah is one caption until **Align to audio** (which runs after every load) reads the
  recording and splits it where the reciter pauses or repeats. Only the local aligner can do
  this; Gemini needs the audio uploaded.
- Alignment assumes the recitation follows the reference text in order. Repeats are detected
  and inserted; out-of-order recitation is not handled.
- Range detection reports the ayah cluster carrying the most matched words, so a recitation
  that deliberately jumps between distant ayahs of the same surah is narrowed to its main
  span. That trade buys immunity to a single mislocated fragment widening a correct range.
- A multi-block reference (e.g. Al-Fatihah followed by another surah) used to be fragile when
  the first block wasn't in the audio. Retested: aligning the 33:21–23 clip against a reference
  with Al-Fatihah prepended, and again with Al-Fatihah *and* Ayat al-Kursi prepended, gives
  byte-identical output to the tight range — 67 words, 10 segments, agreement 0.8837. Keying the
  phrase search on the reference position rather than the boundary alone is what fixed it.
- Word-level *timing accuracy* has been measured on one 220-second recitation against per-ayah
  ground truth: all 177 words placed, mean ayah-start error 0.48s. Segment-level accuracy is
  tracked by `scripts/eval_segments.py`, currently 9 of 11 on the reference clip — see docs/ALIGNMENT.md for why it is not tuned to 11.
- Alignment cost grows with the **square** of the recording: the Viterbi path is global, so a
  longer clip has both more frames and more text to place in them. Measured end to end at 13.8
  minutes (39s, 2.5 GB resident, of which 2.2 GB is the model); 20 minutes costs 373 MB and 40
  minutes 1.35 GB above that baseline. Anything over `ALIGN_MAX_MEMORY_GB` (default 2.0, about
  45 minutes) is refused with the figure rather than killing the service. Split a longer
  recording — halving it quarters the cost per half.
- Repeat-detection thresholds in `align.py` were tuned on a single clip. Multi-word repeats
  clear them comfortably; single-word matches on very common words sit near the threshold.
- Gemini inline audio is limited to about 18 MB (roughly 15–20 minutes of MP3). Compress or
  split longer recordings. Trimming re-encodes to uncompressed WAV, which is *larger* than the
  original MP3 even after cutting — trim well past 18 MB and you can cross that limit rather
  than get under it.
- Browser export depends on `MediaRecorder` codec support; Chrome/Chromium recommended.
- Export is encoded **frame by frame** through WebCodecs wherever the browser can: no real-time
  constraint, no dependence on the tab being visible, and MP4 out. Measured 6–10× faster than the
  clip's own length on still backgrounds, and 2.8× with a 1080×1920 video background (a 34.9s
  clip in 12.4s). Video backgrounds are demuxed and decoded **in order** rather than seeked —
  3.64ms a frame against 21.9ms for seeking, which is what made this possible at all, since
  seeking was slower than the recording it would replace.
- A browser without `VideoEncoder`/`VideoDecoder` falls back to recording the canvas in real
  time. On that path the tab must stay visible; switching away pauses the render and resumes it
  when you return, so nothing is lost but the wait is added to the total.
- MP4 exports use Opus audio when the browser has no AAC encoder, which plays in browsers and
  VLC but not in QuickTime.
- There is no authentication unless `STUDIO_TOKEN` is set. On localhost that is fine; anywhere
  else, anyone who can reach the app can list and delete saved projects and spend the Gemini and
  Pexels keys. Setting `STUDIO_TOKEN` puts a shared secret in front of everything except
  `/api/health`. It is not a login and does not meter usage per person — for that you need real
  accounts.
- In-memory saved projects are not durable — see [Database](#database-optional) for persistence.

---

## Credits

Quran text, translation, word data and published word timings from the
[Quran.com API](https://api-docs.quran.com/) and, where credentials are configured, the
[Quran Foundation content API](https://api-docs.quran.foundation) (optional; without them the open
Quran.com API serves everything). Mushaf fonts, morphology and mutashabihat from Tarteel's
[Quranic Universal Library](https://qul.tarteel.ai), which you download yourself. Reciter audio,
one file per ayah with word timings, from the Quran Foundation (verses.quran.com and
[QuranicAudio](https://quranicaudio.com/)). The Warsh text and font are the
[King Fahd Glorious Quran Printing Complex](https://qurancomplex.gov.sa/quran-developer-platform)'s,
unchanged, and the Warsh recitations come from [mp3quran.net](https://mp3quran.net).
Background footage from [Pexels](https://www.pexels.com/).

**Models.** None ships with this repository: the sidecar downloads each one from the Hugging
Face Hub, and each stays under its own licence, not this project's.

| Model | Used for | Licence |
|---|---|---|
| [Muno459/fastconformer-quran](https://huggingface.co/Muno459/fastconformer-quran) | Matching: finding the passage and timing every word | Quran-Lab No-Profit License 1.1 |
| [Muno459/zipformer_p-quran](https://huggingface.co/Muno459/zipformer_p-quran) | Reading where the reciter went back (restart by restart); each word's start (the default re-timing); isti'adha and basmala detection | Quran-Lab No-Profit License 1.1 |
| [Quran-Lab/zipformer_p-arabic-v3](https://huggingface.co/Quran-Lab/zipformer_p-arabic-v3) | Phoneme lab (development only) | Quran-Lab No-Profit License 1.2 |

fastconformer-quran is fine-tuned from NVIDIA's
[stt_ar_fastconformer_hybrid_large_pcd_v1.0](https://huggingface.co/nvidia/stt_ar_fastconformer_hybrid_large_pcd_v1.0)
(CC-BY-4.0) and trained in part on Tarteel's EveryAyah (CC-BY-4.0); the zipformers are built on
[k2-fsa/icefall](https://github.com/k2-fsa/icefall)'s Zipformer2. The Quran-Lab models are
no-profit: nothing they power may be sold, put behind a payment or subscription, or carry
advertising, and a hosted copy may recover only its running costs.

## License

Free for personal, educational, and other non-commercial use — see [LICENSE](LICENSE) for the
full terms. There is no commercial licence, and none will be granted.

**Not for monetized videos:** share what you make freely, but do not monetize it: no ad revenue,
sponsorships, paid content or sales. The studio and the speech models that time its captions are
licensed for non-commercial use only.
