# How recitation timing works

**English · [العربية](ALIGNMENT.ar.md)**

This document explains why the audio-matching pipeline is built the way it is, and records the
measurements behind the design. All figures come from a 68.5-second reference clip of
Al-Ahzab 33:21–23 and can be reproduced with the scripts in `scripts/`.

---

## The core idea

Timing a recitation looks like one question but is really two:

1. **What was recited?**
2. **When was each word said?**

A speech recogniser answers both at once, which sounds efficient and is the source of nearly
every failure mode. It free-decodes the audio into text, and whatever it mishears is simply
gone. Downstream code then has to reconstruct the truth by fuzzy-searching ~77,000 Quran words
for something resembling the garbled output. An LLM given the same job has the additional
problem that it has no frame-level time grounding at all, so its timestamps are plausible
estimates rather than measurements.

**But for this application the text is already known.** The user picked a surah and ayah range,
or a model can identify the passage without needing to be accurate to the millisecond. Once the
text is treated as a *fixed constraint* rather than something to guess, the second question can
be answered exactly:

> Recognition decides *what* was recited — coarse, error-tolerant, and easy to correct.
> Forced alignment decides *when* — exact, gapless, and unable to invent anything.

That split is the whole architecture.

**The known text is Hafs ʿan ʿĀsim.** Everything here -- the corpus fetched from the upstream,
the vocabulary the acoustic model was trained on, the reference the sidecar aligns to, and the
mushaf fonts the studio draws with -- is that one riwayah. It is what the Madani mushaf prints
and what nearly every published recitation uses. A recitation in another riwayah would still
align, badly: the fixed constraint would be the wrong text, which is the one failure this
method cannot detect for itself. See `FutureIdeas.md` for what supporting another would take.

---

## Why forced alignment is categorically different

Under forced alignment the Quran text becomes a fixed CTC target sequence, and the acoustic
model only chooses which audio frames belong to which character. Three failure modes of the
decode-then-search approach become *structurally impossible* rather than merely less likely:

- **A word cannot go missing.** Every reference word is in the target sequence, so the Viterbi
  path must assign frames to it.
- **A word cannot come back garbled.** The output tokens *are* the Quran text.
- **A phrase cannot land in the wrong surah.** There is no corpus search at all.

### The evidence

The same acoustic model (`jonatasgrosman/wav2vec2-large-xlsr-53-arabic`, the first align model,
since removed) was run over the reference clip both ways.

**Free decoding** produced unusable output — only fragments are recoverable:

```
يرقروا مكملهم في ومسهه نلارسلو قاد كان داداكم في يمسوه ومل نكة الممس ولاتوم كقلس مأثوملإبر ...
```

**Forced alignment of the known text**, same model, same audio:

```
words placed: 53/53
span: 0.18s .. 67.50s   (audio 68.50s)
monotonic: True
```

Read those numbers correctly: full coverage and monotonicity are *properties of the Viterbi
path*, not findings about this recording — the same lines would print even if every timestamp
were wrong. What they establish is the structural claim, which is the one that matters: every
reference word receives a timestamp by construction, and nothing can be dropped, garbled, or
misfiled.

A useful corollary: because the search covers one fixed sequence instead of every possible
sequence, **acoustic model quality matters far less here than for free decoding.** The model
whose transcript above is unreadable placed all 53 words correctly. This is also why alignment
runs comfortably on CPU — about 4 seconds for this clip on an 8-core machine.

---

## What decides what

Splitting "what was recited" from "when" is the architecture, but the split has to be
*enforced*, and for a long time it was not. Reading the audio back decided both: energy dips
fixed the phrase boundaries, each phrase's decode was searched for in the reference, and the
timeline was whatever that search returned. Every stage could go wrong, and one stage going
wrong took the rest with it.

It did, reproducibly. On a 220s recitation of Ghafir 40:13–25:

1. A candidate boundary landed **inside** the word `رِزْقًا`, leaving its tail as a phrase.
2. That tail read back as `ْقًا`, whose consonant skeleton is the single letter `ق`.
3. A one-letter skeleton carries no positional information, and against a corpus of any size it
   finds a perfect match somewhere. It matched `قُوَّةً` — eight ayahs later — at **1.00**, while
   scoring **0.00** against the `رزق` it actually came from.
4. The assignment search kept that route, because at that boundary it was worth +0.97 against
   the honest route's +0.00. The search keyed its state on the boundary alone, so the winner
   *evicted* the honest route rather than running alongside it.
5. Every later phrase then said text now "behind" the surviving route's cursor, and was dropped
   for explaining nothing new — **34 correctly-decoded phrases discarded**.
6. The gap-filling pass handed all 139 unclaimed seconds to the one 0.9s segment before it.

The result was one caption holding a single word for **111 seconds**, 10% of the reference
words placed, and a reported `referenceCoverage` of **1.00**. Every individual rule behaved as
designed; the composition was what failed.

### The order now

| Stage | Decides | Cannot decide |
|---|---|---|
| Decode + corpus search | which words, and where the reciter went back | when anything was said |
| One global forced alignment | when every word was said | which words |
| Grouping | where a line breaks | either of the above |

Three things keep stage 1 from repeating the failure. A read-out that carries no position of
its own may **continue** the reading but never relocate it (`carries_position`). The search
keys its state on the boundary *and* the reference position, so routes that are behind on score
but ahead on truth stay alive to be compared at the end, where the honest route explains ~170
words against the poisoned one's ~70. And nothing downstream reads assignment *times* any more,
so there is no gap-filling pass left to hand a segment two minutes it never earned.

Measured against per-ayah ground truth on that same 220s passage, the single alignment placed
**all 177 words**, monotonic, with a mean ayah-start error of **0.48s**.

### Going back is only over words that were said

The search may step backwards through the reference, because reciters do: a restart returns to
text already said and carries on, and a repeat says a run of it again. What it must never do is
step back into words it *skipped*. It did, on Maher al-Muaiqly's Yusuf 12:1–7 windowed to
0–158s:

1. One window read `لَ عَلَيْد`, which is `عَلَيْكَ`. It had letters enough to pass
   `carries_position`, but its match rested on the lone `ل`, and that matched 12:4's `لِى`
   **27 words ahead** at 0.65.
2. The next window read `أَحْسَنَ ٱلْقَصَصِ ...` cleanly and was credited as 12:3 said again —
   though this route had never said it. It had jumped over it.
3. So the script ran 12:3's first two words, then 12:4's `لِى`, then the rest of 12:3: a later
   ayah's word wedged inside an earlier one. With the assignments out of order,
   `_absorb_orphan_words` could not reach `عَلَيْكَ` either, and it left the script entirely.

The same recording windowed to 180.56s came out right, only because its boundaries fell
differently.

Two rules close this, and neither works alone. A window that goes back over words this route
mostly never said earns nothing, whatever it scores (`_goes_back_over_unsaid`): it is not a
restart. And a step that skips words also leaves a route in which that window stays unclaimed —
otherwise the wrong jump is the only way forward and there is nothing to compare it against.
The route that declined the jump claims `أَحْسَنَ ٱلْقَصَصِ ...` and 12:4 as new text and explains
far more, and `عَلَيْكَ` is then one stranded word between two parts of its own ayah, which is
what orphan absorption is for.

Orphan absorption caps how many words it takes back, because at the edges a reference range may
simply run past what was recited. Between two claimed phrases that cannot be the case, so the cap
there is larger (`MAX_INTERIOR_ORPHAN_WORDS`). At 4 it dropped the whole of
`وَٱللَّهُ عَلَىٰ كُلِّ شَىْءٍ قَدِيرٌ` from Ali 'Imran 3:189, which shared a window with the start of
3:190.

"Mostly" is deliberate. A window the decoder garbled leaves a few words of the first pass
unclaimed, and a reciter going back over them is still repeating.

Nothing else moved: every scoreable ground-truth clip produced identical output with the change.
Across those clips, test5 and both Yusuf windows, no later ayah's word is first placed before an
earlier ayah's, and every reference word gets a timestamp. `scripts/test_phrase_search.py` runs
the search on this recording's own read-outs, with no model and no audio.

### Where a line breaks

Segments are a grouping of consecutive aligned words, so a segment can never span audio its own
words do not cover. A line ends at an ayah boundary, where the reciter went back on themselves,
at a mushaf stop mark they paused on, or at a silence too long for anything else to explain.

**The stop mark carries most of that decision, and it has to.** Neither signal available without
it can order the cases:

- **Pause length cannot.** In one clip 0.20s of quiet after `لَكُم` and 0.26s after `رِزْقًا ۚ` are
  the same pause, and only the second ends a phrase. An earlier measurement found the same thing
  from the other direction: a 1.91s pause fell *inside* a phrase that must not be split, while a
  break the reader plainly hears had only 0.56s of quiet. What separates them is where the
  sentence ends — which the mushaf annotates and the audio does not.
- **A gap in the alignment cannot, and is worse than useless.** A hole in the path means it had
  no text for those frames, which is what a repeat or a smeared word looks like. Of the twelve
  within-ayah breaks taken from alignment holes on one 250s clip, **every one landed on no
  silence at all** — several on stretches *louder* than the clip average.

So a mark needs only weak corroboration that the reciter did stop, and the word gap supplies
that. Breaking *without* a mark carries the whole decision alone, so it demands real measured
silence, and enough of it (`ALIGN_MIN_UNMARKED_PAUSE_SEC`, 0.6s) that nothing articulatory
accounts for it.

Silence is found by rank (`ALIGN_QUIET_PERCENTILE`) rather than by an absolute drop, because how
quiet a recording gets between phrases is largely a property of the room: at the same absolute
threshold two clips here yielded 28 pauses and 4, and the second was not the one that paused
less — it was the reverberant one.

Even measured against the clip's own speech level, one drop does not fit every room. On
`Abdullah_Almusa.mp3` (Ali 'Imran 3:187-195) the stops at ayah ends, which the reciter
certainly took, fall only 8.4 dB under the speech level, while every other clip here stops
12.7 dB down or further. At the usual 10 dB not one pause inside an ayah could register, and four
real stops ran together. Lowering the drop for every clip helped that one and broke stops in
three others. So each clip is first asked how quiet its own ayah ends get (`calibrated_drop`).
Where they don't reach the usual drop, the drop follows them down, to within
`ALIGN_STOP_LEVEL_MARGIN_DB` (0.5 dB) of their level. That takes three ayah ends at least, and
the drop never goes below 6 dB. This happens inside the match, once the words are placed:
nothing is run beforehand. It took that clip from 20 to 25 of 28 and changed no other clip.

A short passage may not have three ayah ends. A restart is as certain a stop as an ayah end,
since going back means having stopped, so where the ayah ends fall short the restarts make up
the count. A YouTube recitation of Fussilat 41:30-31 has one ayah end and three restarts, each
8.3-9.7 dB down. At the usual 10 dB the clip measured two silences in 45 seconds, and the
return to وَأَبْشِرُوا۟ ran on in the previous caption. Restarts only make up a shortfall. Where
the ayah ends suffice they decide alone, because folding in a long passage's restarts as well
moved `Abdullah_Almusa.mp3`'s depth and cost it two captions. The change took that clip from
2 to 4 of 8 and `test.mp3` from 9 to 11 of 11 (246 to 250 of 273 overall), and no clip got
worse.

A deeper reading also finds quiet that the usual drop never reached. One such spot is the held
closure of the دّ in تَدَّعُونَ, the last word of that clip, and it exposed a gap in the rule
below. A silence was matched to the word it began in, but the last word was never a
candidate, so this one was credited to the word before it, and مَا ended a caption with the
last word left alone.

That still left Fussilat at 4 of 8, and the screen-break setting showed why no single bar
works. At **More** it scored 7, as did test4 and test5, while test_this, the At-Tur clip,
Al-Furqan and 038 lost captions to the same setting. Choosing the best setting per clip would
have scored 260 of 273. So a short unmarked silence (0.20-0.34s, `ALIGN_BORDERLINE_PAUSE_SEC`)
now ends a line only when three independent signals agree:
- the room goes quiet there;
- the phrase read-out, which cuts at dips and keeps a cut only where the text on both sides reads
  better for it, ended a well-matched phrase on that same word (`decoded_phrase_ends`, both
  phrases at 0.8 or better);
- the aligner placed the two words at least the clip's stop gap apart.

Each signal on its own misfires; the last one is what keeps ٱلطَّرْفِ | أَتْرَابٌ (0.08s apart) and
حُسْنُ ٱلثَّوَابِ (0.24s) together.

Before a restart, a word the aligner put wholly inside the silence goes with the words before
it, because what follows the stop is the repeat. Fussilat's فِى lay inside the 0.28s before the
return to نَحْنُ. Away from a restart the same rule would guess, so it is not applied there. An
unrestricted version cost test_this three captions and test3 two.

Together these took Fussilat to 8 of 8 and test5 to 31 of 31, 250 to 256 of 273, with no clip
worse.

**Restart by restart is the default reading (2026-10-07).** What was recited is now read by
the older phoneme model, which hears where the reciter went back, joined with the phrase
read-out where that is sure (`phoneme_reading.mixed`). Before, the phrase read-out alone was
used. Every reading and timing pairing was gauged over the same 21 clips:

| Reading | timing: fastconformer | older zipformer | zipformer v3.1 |
|---|---|---|---|
| phrase read-out | 256 | 236 | 243 |
| restart by restart | **265** | 245 | 252 |
| zipformer v3.1 | 235 | 213 | 224 |

Restart by restart gained on the two At-Tawbah clips with dense restarts (+4 and +5) and lost
on none. The timings stay fastconformer's, since every phoneme timing scored lower. Asking for
`fastconformer` (or `ALIGN_PHONEME_READING=fastconformer`) still reads by phrase alone, which
is how the lab and the gauge compare against it. If the phoneme model cannot load, the phrase
read-out is used.

A hole just before a restart may hold the reciter carrying on, not saying something twice.
On Ar-Ra'd 13:11 the read-out cut «سُوٓءًا فَلَا» short, and the hole after it read
'لا مَرَدَّ ل'. The repeat-filling pass offered only the words just said or the words about to
be said, so it put a third فَلَا مَرَدَّ لَهُۥ there at 83%. The reciter had said it twice. The
words that come next are now a candidate too (`_carried_on`), and they win where they fit
better. Here مَرَدَّ لَهُۥ fit at 100%, which took that clip from 7 to 8 of 8.

The read-out compares letter skeletons, which drop every alef so that the mushaf's spelling and
a decoder's agree. An ى carrying a small alef inside a word (وَمَأْوَىٰهُمْ) is that same long ā,
but it became ي, so the word never matched what was heard. On Ar-Ra'd 13:18 a perfectly
decoded repeat of «وَمَأْوَىٰهُمْ جَهَنَّمُ» therefore scored 0.62, under the 0.75 a repeat needs,
and the return went uncaptioned. It is now dropped with the alefs, which took that clip from
3 to 4 of 5 and the gauge to 269 of 278.

Two further rules fall out of getting this wrong once each. Quiet lying wholly inside a word is
that word's own stop consonant, not a break. And silence must actually *separate* two words —
the run-out at the end of a recording is silence after the last word, not between anything, and
without that check it cut the final word off into a caption of its own.

---

## Repeated phrases

Reciters repeat themselves, and a straight-line reference cannot represent that. Linear
alignment of the clip left five gaps, and every one of them contained speech — two of them
*louder* than the file's average speech level:

| Gap | Level vs. average speech |
|---|---|
| 5.66–6.40 s | 107.5% |
| 6.98–7.92 s | 132.3% |
| 11.86–15.98 s | 96.6% |
| 43.87–45.13 s | 78.2% |
| 63.59–64.98 s | 68.3% |

That is audio the reference has no text left to explain — the signature of a repeat.

Rather than guessing, competing hypotheses are scored acoustically over the same frames, so
total path log-likelihood is directly comparable:

| Hypothesis | total logL | per frame |
|---|---|---|
| no repeat | −403.3 | −0.5079 |
| first 4 words repeated | −358.4 | −0.4514 |
| **first 5 words repeated** | **−352.2** | **−0.4436** |
| first 6 words repeated | −355.2 | −0.4473 |
| first 9 words repeated | −411.3 | −0.5180 |

The curve has a clear interior maximum at k=5 — it climbs, peaks, then falls back below the
no-repeat baseline. That *shape* is the result: a mechanical "more tokens always score better"
bias would rise monotonically. The reciter says `لَّقَدْ كَانَ لَكُمْ فِى رَسُولِ` twice.

`_fill_gaps_with_repeats` does this, and the rule it encodes comes from the recitation tradition
rather than from the signal. Reciters resume by **going back**: having stopped for breath they
repeat the last word or two before carrying on, so the resumed phrase still reads whole. That is
*ibtidā'*, and the tradition is explicit — after a pause you return far enough for the meaning to
stand.

A straight script has each word once, so the *first* utterance of the repeated words has no text
to sit on, and the words around it get stretched over that audio. **The hole is the signal, not
the silence.** The breath before a resumed phrase is often far too short to register as a pause
at all: 33:22's `قَالُوا۟` is recited twice and no dip threshold offers a boundary between the two
utterances, yet the hole between them is 1.43s wide.

Candidates are **read**, not scored acoustically — and this is where the earlier attempt went
wrong. Against the clip-wide emission these frames carry ~0.99 blank probability despite plainly
containing speech, so every candidate scores *worse than silence*: the correct `قَالُوا۟` scores
−22.6 against the null. Decoding the hole on its own emission answers the question directly,
because NeMo normalises features over whatever window it is handed.

Two details earn their keep:

- **Read from slightly before the hole.** The aligner stretches the preceding word into it and
  swallows the repeat's onset. At the hole exactly, that `قَالُوا۟` reads back `طامُوا` and matches
  nothing; 0.2s earlier it reads `قَالُوا`.
- **Score by recall of the candidate, not similarity.** A hole's read-out carries bleed from its
  neighbours. Against `كذبقل` the correct `قَالُوا۟` recalls 1.00 where plain similarity gives 0.57
  — below any threshold that also rejects the wrong candidate at 0.25.

An earlier `detect_repeats` scored candidates acoustically and by likelihood gain *per frame*, so
a one-syllable word could win a hole many times its own length; on the reference clip it filled
two holes with `عَلَيْهِ` and found no real repeat at all. It has been removed; this replaced it.

The narrower case of a reciter repeating only the *closing* words of a phrase before going on is
handled by `_extend_over_repeated_tail`, which reads the audio between one segment's last aligned
word and the next segment's first. **Its pass order is load-bearing.** Segments are made to meet
each other (`_close_gaps`) only *after* it runs: closing first leaves it half the gap to read, and
that half decodes to `وَامٌ وَاقب`, which matches nothing, where the whole gap reads `عِلَف طَهِّرًا`
and matches at once. Getting that order wrong silently dropped `أَن طَهِّرَا` from the segment that
recited it.

---

## Recitation rules the segmenter uses

Two things the audio cannot tell you, which the text and the tradition can.

### The stop marks are not interchangeable

The mushaf's marks (U+06D6–U+06DC) were all being treated as "the reciter may stop here". They do
not all mean that, and two of them mean the opposite:

| mark | name | meaning | count in the Quran |
|---|---|---|---|
| `ۙ` | lā | **do not stop** — the meaning breaks if you do | 68 |
| `ۜ` | saktah | brief pause taken **without breathing**, phrase continues | 7 |
| `ۘ` | lāzim | **compulsory** stop | 22 |
| `ۛ` | mu'ānaqa | stop at **one** of a pair, never both | 12 |
| `ۗ` | qilā (al-waqf awlā) | stopping is better | 603 |
| `ۚ` | jīm (jā'iz) | either is allowed | 1972 |
| `ۖ` | ṣalā (al-waṣl awlā) | continuing is better | 1682 |

`_stop_licence` sorts them into what the segmenter needs: `never` (lā, saktah — no line ends here
however long the silence), `always` (lāzim — the reciter always stops, so the least hesitation
confirms it), `paired` (mu'ānaqa — used at most once per pair), and `allowed` (the rest, still
needing the reciter's own pause as corroboration).

### A reciter may stop anywhere, and repeat after any stop

Stopping is not confined to the marked places, and after any stop a reciter may go back a word or
two for context. Three rules follow:

- **A repeat needs a stop before it.** Nobody says a word twice with 0.08s between the utterances
  — that is a boundary landing beside a word so both windows read it, which split a phrase in
  33:22 that should not be split. The stop counts whether it shows as a *gap* between the two or
  as *silence the aligner covered over*: on one clip `إِلَيْكَ` was stretched across a 1.42s pause,
  leaving the real repeat after it 0.08s away and looking like an artifact.
- **A silence a stretched word was laid over is still a silence.** Refusing to break inside a word
  made that same 1.42s pause disappear, swallowed into a 21-second caption.
- **A phrase can be repeated whole, with no hole to show for it.** Forced alignment must give every
  frame to some word, so where a phrase is said twice with no silence between the passes it covers
  the first by stretching one word — `كَيْدُ` held for 8.3 seconds. Length alone proves nothing,
  since madd stretches words by design; what marks a smear is that the over-long word's own audio
  reads back as a *run* of the reference. See `_phrase_said_twice`.

### What decides a break: a ghunnah is not a silence

Every break needs evidence from the recitation itself — a mark alone never ends a line, and
breaking at `فَأَتَمَّهُنَّ ۖ` on the strength of its mark stranded that word in a caption of its own.

But the audio alone cannot settle it either, and for a while that looked like an impasse. Five
junctions with known truth, measured every way available:

| junction | quietest point | quiet frames | Silero VAD | a stop? |
|---|---|---|---|---|
| `يَنتَظِرُ ۖ` → `وَمَا` | p0.1 | 43% | gap | yes |
| `وَرَسُولُهُۥ` → `وَصَدَقَ` | p1.6 | 20% | gap | yes |
| `بِكَلِمَـٰتٍ` → `فَأَتَمَّهُنَّ` | p4.4 | 11% | gap | **no** |
| `وَرَسُولُهُۥ ۚ` → `وَمَا` | p4.5 | **0%** | no gap | yes |
| `لَكُم` → `مِّنَ` | p4.8 | 16% | gap | **no** |

Nothing orders that. A real stop has *no quiet frames at all* (reverberant room), while a
junction the reciter never stopped at is quieter than one they did. Silero VAD — then in this
repo for a `/transcribe` endpoint, since removed — scores 5 of 9 against known truth and agrees with the energy on all five.

**The answer was that two of those junctions are not silence at all.** A ghunnah is a nasal hum
held about two counts: quiet, flat and sustained, which is the same shape as silence to anything
measuring level. `لَكُم مِّنَ` merges two mīms into one held nasal (idghām mutamāthilain), and
`بِكَلِمَـٰتٍ فَأَتَمَّهُنَّ` hides the tanween's nūn behind one (ikhfā'). A **madd** does the same with a
vowel: `وَٱغْفِرْ لَنَآ ۖ إِنَّكَ` holds one across the join for several counts (madd munfasil) and shows
0.88s of gap without a single quiet frame in it — enough, before this, for the stop mark on `لَنَآ ۖ`
to put a caption boundary mid-phrase. In none of these did the reciter stop; they were still
saying the word.

Both are inaudible as breaks and entirely predictable from the text, so the text settles them.
`_sustained_junction` covers the ghunnah cases — a nūn sākinah or tanween before the idghām,
iqlāb and ikhfā' letters, and a mīm sākinah before `م` or `ب` — and the madd case, a madd letter
before hamza. Where the recitation itself accounts for the gap, the gap is not evidence of
hesitation and the mark has nothing to stand on, so the decision falls to measured silence with
`ALIGN_NASAL_JUNCTION_FACTOR` times the usual required. A reciter may still stop at such a join —
`نَارًا وَقُودُهَا` is a ghunnah join with 0.72s of real quiet, against 0.30s and 0.00s where they
did not — it simply is not *proven* by the gap being there.

### A silence has to belong to the join it is blamed for

The aligner stretches words, so "which junction is this pause at?" is not the same question as
"which word started before it". `لِّمَنِ` smeared over 1.83s has 0.4s of quiet in its first half
and 0.6s of word still to come after it; blaming that quiet on the join after `لِّمَنِ` left
`ٱلْمُلْكُ` alone in a caption. A silence the reciter really took runs *to* the end of the word
before it or past it, so one that stops more than `ALIGN_MAX_PAUSE_INSET` short of that end is
inside the word rather than at the join. The distinction matters both ways: test4's 1.42s pause
also sits inside a stretched word, but runs past its end, and must still break.

At a stop mark the word's end is less trustworthy than that. Stopping drops a final short vowel
(`وَبَيْنَكُمُ ۖ` is said `وَبَيْنَكُمْ`), but the reference still spells it, so the aligner lays
the `ـُ` somewhere -- after the silence. On Ash-Shura 42:15 that left 0.19s of "word" after a 0.74s
stop, and the next phrase was run into this caption. So a marked word ending in a vowel the stop
drops gets `ALIGN_MAX_WAQF_VOWEL_INSET` (0.25s) instead. An unmarked word keeps the tight limit,
which is what protects the held closure of `رَبَّنَا`.

### Which captions to check

Each segment the sidecar returns carries `checks`: `stop_mark` when the line ended on a mark and
the alignment's own gap, with no ayah end, restart or measured silence behind it. The studio adds
a score under 0.5, marks those captions on the timeline and steps through them with N. Across the
ground-truth clips that marks one caption in ten and four of the ten wrong ones; the calibration
is in `src/lib/captionChecks.ts`. Nothing about `checks` changes where a line breaks.

### A verified repeat needs no second proof

A backward step in the script has two possible sources, and they deserve different treatment. Two
windows of the assignment search claiming the same word 0.08s apart is a boundary artifact and
needs evidence the reciter stopped. A phrase `_fill_gaps_with_repeats` put back is one whose audio
was read and found to contain those words again — the stop is not in question, and demanding a gap
on top of it hid a second recitation of `وَلَقَدْ أَرْسَلْنَا مُوسَىٰ` behind a smeared `بِـَٔايَـٰتِنَا`,
leaving the passage on screen as though it were said once. The script now carries which words were
put back, and those are trusted.

### A repeat has to be heard twice

Both sources can write a repeat nobody recited. A cut that lands inside a word leaves two windows
that each read it whole, which scripts it twice; and a hole can hold no more than the edge of a word
already placed. A short clip has few of either, but 21 whole surahs (5.8 hours) had about twenty an hour, most of
them one word: Ya-Sin's يسٓ went on screen three times. So before anything is timed, `said_twice`
puts each step back to the audio.

- **Each saying is read by itself.** Said twice inside one window, a phrase is usually written once
  by both models, so reading the joined stretch alone would throw out most real repeats.
- **Either model will do, and so will the whole stretch if it fits better said twice.** Each misses
  real repeats the other hears.
- **Or the reciter stops, having just said the words, and begins with them again.** A word cut out of
  running speech often reads as nothing, so this one is read with four seconds of the recitation
  around it: 33:22's `قَالُوا۟` and 59:23's `هُوَ ٱللَّهُ` are heard no other way. It needs the stop,
  because half of a cut word can be guessed whole from that much context.
- **What cannot be judged stays:** a saying too long to read, or no phoneme model. Length never
  counts against a repeat; one word is as real as ten.

Set against the ground truth, which says which repeats are real: all 90 real ones stay, and 21 of the
22 false ones go. A first version, tuned only on surahs with no ground truth, took out six real ones.

### Words the reading passed by are listened for again

A quiet point beside a few words in the middle of a phrase leaves a window too short to be placed by
what it says, and the Quran often has nearly the same words elsewhere. 18:51's `وَمَا كُنتُ` was
credited to 18:43's `وَمَا كَانَ`, and 16:111's `كُلُّ نَفْسٍ` to 16:89's `فِى كُلِّ`: the earlier ayah went
on screen for a second, and the real words had no caption. `said_twice` cannot tell, since the two
sayings are minutes apart.

What gives it away is the hole. A reciter who goes back carries on from where he was; here the reading
goes back and then carries on from *past* words it never had. So `passed_by` puts each hole to the
phoneme model: the stretch is read once, with three words either side, and the script as it stands is
compared with the missing words said in place of the going back, after it, or with no going back at
all (40:41's `وَتَدْعُونَنِىٓ إِلَى ٱلنَّارِ` was jumped over on the way to 40:42's `تَدْعُونَنِى`).

- **The hole is the only thing that starts it.** With none, nothing is read and the script is
  returned untouched, so a real repeat is never looked at.
- **The words go back only where they fit better.** One sound is enough, because the alternative is
  that the reciter skipped words; but a reciter who did leave them out fits the script as it is.
- **It compares sounds, not letters.** On nine holes in Warsh recordings the phoneme model chose
  the missing words every time, and the letters were wrong on one.

`scripts/test_passed_by.py` checks which readings are offered and which is taken.

### Trimming must not change the answer

The same passage has to segment the same way whether it is read out of a 96-second excerpt or the
308-second recording it came from. It did not, and the reason was a threshold defined as a *rank*:
p16 of frame energy sat at −18.0 dB over the whole file and −17.0 dB over the excerpt, which is
enough to move marginal decisions. The speech level barely moves between the two (−10.1 dB against
−10.0 dB), being a property of the reciter and the room rather than of how much was kept, so
silence is now measured relative to that.

Two consequences worth knowing. Quiet broken by a drawn breath is rejoined
(`ALIGN_QUIET_MERGE_SEC`) — a plain 0.88s pause came back as 24 quiet frames of 46 whose longest
unbroken run was 0.16s, and was discarded for missing 0.18s by one frame. And
`ALIGN_MIN_UNMARKED_PAUSE_SEC` is deliberately **not** tuned to its best score: 0.18 scores 11/11
on the reference clip against 0.30's 9/11, and is still wrong, because it splits `ٱلْأَنْهَـٰرُ` into
a caption of its own elsewhere and reintroduces the trim/full disagreement. Marginal decisions are
exactly where the two readings differ, so the bar is kept above them.

With that distinction the remaining rules are simple, and segment accuracy on the reference clip
is 9/11:

- a **marked** place needs only the reciter's own hesitation (`ALIGN_MIN_WAQF_PAUSE_SEC`, read
  from the alignment because a real stop in a reverberant room need not go quiet at all);
- an **unmarked** place needs measured silence (`ALIGN_MIN_UNMARKED_PAUSE_SEC`, 0.38s);
- a **repeat** after a stop ends a line wherever it happens;
- a **held nasal** raises the bar rather than lowering it.

The studio's **Screen breaks** setting (`breaks=fewer|more` on `/align`) moves all three bars by
one factor (`BREAK_SCALES` in `align.py`: 1.75 and 0.6). It exists because the misses left at the
bars are judgement calls: across the ground truth, "more" makes 244 captions against 229 and
catches the quarter-second stops at 33:22 and 40:21, and "fewer" makes 217 and drops a 0.58s
breath the ground truth ignores. Normal is unchanged.

### Detection can reach past the audio

Detection reads the passage from phrase matches, so it can include an ayah at the edge that was
never recited — on one clip it reported 2:121–125 for a recording that opens at 2:122. Alignment
settles it: an edge ayah that received no words at all was not there, and `/align` narrows its
answer accordingly rather than making the caller check by ear.

Sources for the above: [Bayan Al Quran Academy on waqf and
ibtidā'](https://bayanulquran-academy.com/waqf-and-ibtida/), [Riwaq Al Quran on stopping
rules](https://riwaqalquran.com/blog/what-are-the-rules-of-stopping-when-reading-quran/),
[Quranica on tajweed symbols](https://quranica.com/articles/tajweed-symbols-and-stop-signs/).

### Detection with QUL's text data ("Local + QUL")

`detect_range` takes an optional `assist`, loaded by `asr-service/app/qul.py` from QUL's
morphology and mutashabihat exports. Only the studio's **Local + QUL** option passes it
(`assist=qul` on `/align`); without it, detection is unchanged. It does three things:

- **Candidates by root.** Each decoded word is mapped to the root (or stem) its surface form
  most often has in the corpus, and root trigrams vote for candidates beside the letter
  trigrams. A candidate is scored on whichever agrees better, and a root match counts for
  `ROOT_MATCH_WEIGHT` (0.9) of a letter match, so it can decide only where the letters could
  not.
- **Every occurrence of a repeated phrase.** Candidates are capped at `MAX_CANDIDATES`, and a
  phrase like مِن دُونِ ٱللَّهِ occurs 71 times, so the right occurrence can fall outside the
  cap. With the assist, the other occurrences of any repeated phrase the best few candidates
  sit in are scored too, and nearness to the rest of the recitation chooses between them.
- **Repeated phrases do not anchor.** A phrase that lies wholly inside a repeated phrase says
  what was recited, not where, so it does not vote on which surah the recitation is in —
  unless nothing else is left to vote.

`scripts/compare_qul_detect.py` runs detection both ways on every ground-truth recording. On
the nine measured when it was added, both found the same passage every time; the QUL option's
match confidence was slightly higher on two. `./gauge.sh` aligns a known passage, so it does
not exercise this at all.

---

## The wrong-passage problem

Forced alignment has no way to fail loudly. Give it any text and any audio and it returns a
complete, monotonic, confident-looking timeline. A user who selects the wrong ayah range
therefore gets plausible garbage rather than an error, which is the single most important
failure mode to guard against.

### Mean acoustic score does not detect it

The obvious guard — mean per-word acoustic confidence — does not work. Measured against six
deliberately wrong ranges and one range that is merely too wide:

| Reference aligned | Ref words | `meanScore` | `referenceCoverage` |
|---|---|---|---|
| **33:21–23 (correct)** | 53 | 0.2923 | **1.00** |
| 1:1–7 Al-Fatihah | 29 | 0.1475 | 0.28 |
| 2:1–10 Al-Baqarah | 92 | 0.2077 | 0.26 |
| 36:1–12 Ya-Sin | 83 | 0.2263 | 0.07 |
| 112:1–4 Al-Ikhlas | 15 | **0.2550** | 0.60 |
| 33:1–5 (same surah) | 87 | 0.2057 | 0.07 |
| 18:60–82 Al-Kahf | 303 | 0.2086 | 0.04 |
| 33:21–30 (too wide) | 159 | 0.2923 | 0.33 |

Al-Ikhlas — an unrelated 15-word surah — reaches **87% of the correct score**. No threshold on
that column can separate the cases.

The reason is that phrase assignment scores only the words it actually placed. A wrong
reference is given *short* word ranges per phrase, and those few words still score plausibly;
the mean barely moves even as the alignment becomes meaningless.

### Reference coverage used to, and no longer can

`referenceCoverage` — how far through the supplied text phrase assignment got — separated every
case in the table above, and while assignment decided the timeline that was a structural
property rather than a tuned one: a phrase was only given reference words that explained its
frames, so a wrong reference stranded most of itself.

**That reasoning does not survive the pipeline change below.** Timing now comes from one global
forced alignment, which places every reference word by construction, so coverage reads 1.00 for
a wrong range as readily as for the right one. It is still reported, and it is now computed
honestly — distinct words that received a timestamp, rather than how far into the reference the
pipeline reached — but it is a completeness check on the sidecar, not evidence about the
passage. The old measure was actively misleading: it read **1.00 on a run that placed only 10%
of the words**, because one stray match near the end was enough to make it look complete.

### Decode agreement does

The replacement compares two *independent* readings of the same seconds: what the recogniser
freely heard there, against what the aligner placed there. It involves no corpus search, so
unlike coverage it cannot be talked into agreeing with itself.

| Clip | Reference aligned | `decodeAgreement` | `meanScore` | `referenceCoverage` |
|---|---|---|---|---|
| test.mp3 | **33:21–23 (correct)** | **0.888** | 0.696 | 1.000 |
| test.mp3 | 2:1–5 | 0.020 | 0.947 | 0.028 |
| test.mp3 | 33:1–3 (same surah) | 0.121 | 0.348 | 0.097 |
| test.mp3 | 36:1–8 | 0.035 | 0.001 | 1.000 |
| test.mp3 | 18:10–12 | 0.020 | 0.947 | 0.031 |
| test.mp3 | 33:21–22 (real subset) | 0.479 | 0.651 | 1.000 |
| test3.mp3 | **2:121–125 (correct)** | **0.873** | 0.684 | 0.824 |
| test3.mp3 | 7:40–45 | 0.010 | 0.000 | 1.000 |

Read the `meanScore` column before trusting it ever again: two wrong ranges scored **0.947**
against 0.696 for a correct one. A confident path over the wrong words is still a confident
path. And `referenceCoverage` reads 1.000 on three wrong ranges.

A reference covering only *part* of its audio lands in between (0.479) rather than at either
extreme, which is the right shape — it is not a wrong passage, just a narrow one.

The sidecar warns below 0.40 (`ALIGN_MIN_DECODE_AGREEMENT`), and separately when coverage shows
supplied text that was never recited. The threshold assumes a Quran-tuned decode: a general
Arabic model would disagree just as much with a correct alignment.

### What the app does with this

`needsReview` is set when the sidecar warns, and always for `gemini` (its timing is an estimate
by construction). Only `align` with a user-chosen range and clean coverage returns without a
review prompt.

---

## Provider design

| Provider | Identifies the text | Produces timing |
|---|---|---|
| `align` ("Local") | sidecar decode, or the user | forced alignment |
| `gemini` ("Online") | Gemini | Gemini (estimated) |

Two further providers were removed: `hybrid`, which had Gemini identify the range and the local
aligner time it, and `asr`, a free decode fuzzy-searched against the whole Quran. `hybrid` was
the better idea of the two — it paired each component with the question it could answer — but
both required the sidecar anyway, which is the setup cost `align` already carries, and neither
earned its share of the provider matrix. Their reasoning is preserved in the git history.

---

## Built-in reciters

Since 2026-10-15 a built-in reciter is the Quran Foundation's recording of each ayah on its own:
every recitation it publishes one file per ayah, bar Mishari al-Afasy, who is left out on purpose
(`src/lib/qfReciters.json`). A passage is played as its ayah files laid end to end
(`qfRecitations`, `/api/audio/ayahs`), so an ayah starts where its file starts -- the bounds are
the files' own lengths, counted in MP3 frames so the stitched file lands every ayah to the sample.
Nothing is measured or estimated to find an ayah, which is why this replaced the chapter
recordings timed from quran.com's and QUL's published timings: those were right most of the time,
but every reciter had ayahs where they were not (QUL's for Khalid al-Jalil, whose recordings are
taraweeh prayers, went wrong wherever he repeated), and finding them took listening to all 6,236
starts of each reciter. The Foundation's chapter-recording timings, checked on 2026-10-15, are the
same data as QUL's, so they would have changed nothing.

Inside an ayah, the Foundation's word timings give each word its time (some recitations send
them as text, and some leave a word out -- every word is still shown), and the aligner runs only to
say where the reciter paused or went back (`publishedPhrases`): an ayah breaks inside at a stop
sign only where the reciter actually stopped -- at least 0.3s of measured quiet, or 0.6s between the
two words for a recording too echoing to measure (Al-Tablawi ran on through 32:14's ۖ with 0.25s),
or 0.4s in which the phoneme model hears nothing said with at least 0.2s of measured quiet there
too -- or at a breath with the same real quiet,
and a repeat the timings list once gets the pass the aligner
heard (`withHeardRepeats`). A repeat can be any length, one word included (Al-Shatri's 10:12
فَلَمَّا ... فَلَمَّا): there is no minimum, and none is to be added. The aligner is given exactly the passage's
ayahs, since the recording holds no others. Its reading counts when it heard most of the published
words within 2.5s of their times (`agreesWithPublished`).

The phoneme model's silence (the sidecar's `silences`: where its most likely output is CTC blank)
is the one pause signal that does not confuse a held madd with a stop: loudness reads a madd sung
softly as quiet and an echoing room's pause as sound, while the phoneme model writes a madd as its
vowel held and a pause as nothing. Voicing (pYIN) was tried first and failed both ways -- reverb
reads as voiced, an ornamented madd as unvoiced. On the owner's six ground-truth passages
(2026-10-15) the longest such silence at a stop sign is 0.68s or more where he split and at most
0.20s where he ran on, bar one (Al-Sudais's 2:255 «وَٱلْأَرْضَ ۖ», split, 0.16s), so it also adds a
cut at a stop sign the aligner did not cut at -- on that evidence alone, since the aligner's own
word edges there are no evidence of a stop. It is not enough by itself: the model also hears
nothing in a vowel held steady, and Al-Tablawi held 21:90's «وَرَهَبًا ۖ» into the next word with
0.76s of it and no quiet at all, so a murattal stop needs 0.2s of measured quiet as well (every
stop the owner kept has 0.26s or more). A sung (Mujawwad) recitation holds notes for a second or
two inside a phrase, and its echo hides quiet, so it needs 2.5s of the model's silence at any join
instead. Ground truth: 75/81 captions on seven passages (62/75 on the first six before this); the
misses left are «وَٱلْأَرْضَ ۖ», Al-Minshawi's Mujawwad 32:18 «فَاسِقًا ۚ» (a short stop by Mujawwad
measure, 0.48s) and his 32:14 repeat of «إِنَّا نَسِينَـٰكُمْ», which the aligner reads muddled.

Some of the Foundation's word times run early -- Al-Minshawi's Mujawwad 32:17 lists مَّآ for 10ms
and لَهُم over 7.2s, 2.8-6.3s before he says them. Across 882 words of every reciter the published
start was 0.5s or more early 63 times and never late, so in an ayah the aligner heard plainly
(every word once, in order) a word heard 0.5s or more after its listed start starts where it was
heard (`withHeardStarts`). And a passage's first caption starts 0.4s before its first word and its
last ends 1s into the quiet that runs to the end of the last file (`toTheVoice`), not at the files'
edges, which carry the reciter's silence -- 6.6s of it after Al-Husary's Muallim 24:35.

The files are downloaded by `./install.sh` (`scripts/qf-reciters.mjs download`, about 2 GB a
reciter) into `~/.local/share/quran-clipper/qf-audio/` -- outside the checkout, because `next build`
reads everything inside it and ran out of memory on 25 GB of recordings there -- and a surah not on disk is fetched the first time it is loaded. `./start.sh` reports any
recitation the Foundation publishes per ayah that the studio does not offer, and
`./add_new_reciters` adds it.

The Foundation's Developer Terms let stored content, audio included, be kept past a week only when
it is maintained through their Content Sync APIs, synced at least every seven days. `scripts/qf-reciters.mjs
sync` does that for every recitation on disk (`recitations:<id>`): it asks for the changes since its
last token, and on any change fetches the recitation's snapshot and compares each chapter with it --
a chapter whose files, word timings or change times differ is fetched again from the snapshot, one
no longer listed is removed, and so are the stitched passages made from either; a deleted recitation
loses its recordings. It runs from `./start.sh` and every six hours from the studio's server
(`src/instrumentation.ts`), syncing what was not synced in the last day, under a lock, and needs the client id and
secret (Content Sync has no open equivalent). State is in `qf-audio/sync.json`. A changed surah of a
chapter reciter keeps its old cut until the new one is made, so a sync with the aligner off takes
nothing away; the reciter stays due and the next sync tries again.

The chapter-recording era -- per-ayah corrections, measured stretches, the timing-pair audit and
the tools that made them -- is in the git history before this change.

### Chapter reciters, cut into ayahs

Since 2026-10-17 the Foundation's chapter-only reciters are offered too (`chapterReciters` in
`src/lib/qfReciters.json`, ids `qfc-<id>`): Al-Muaiqly, Al-Ghamdi, Ad-Dossary, Al-Tunaiji, Al-Ajmy,
Abdullah Ali Jabir, Bandar Baleela, Abu Sharida and Tahoun (the Foundation's beta). Al-Minshawi
with children and the Mishari al-Afasy stream are left out; the rest of its chapter list are
reciters already offered ayah by ayah. Each surah's recording is cut once into the same one file
per ayah and kept in `qf-audio/c<id>/`, so from there on they play exactly like the others.

Their published timings are not what they are cut by. Measured 2026-10-17 on surahs 1, 32, 36, 67
and 112: Abdullah Ali Jabir's timings are Saad al-Ghamdi's (they end where Ghamdi's files end),
Yasser ad-Dossary's run 4-6 s late on the files now served, and only Al-Muaiqly's and Al-Tunaiji's
put every join in a pause. So `scripts/qf-reciters.mjs` (decisions in `scripts/qf-chapter-plan.mjs`,
tested in `src/lib/qfChapterPlan.test.ts`):

- places every ayah with the aligner, a window of about a minute at a time read 20 s past what it
  keeps, so each join is placed with the next ayah's start in view and that ayah is placed again by
  the next window;
- cuts each join in the quietest lull of the two seconds before the next ayah's first word, the one
  nearest it -- a madd fading out stays with its ayah -- giving the next ayah at most 0.3 s of the
  pause; after an isti'adha or basmala the first ayah starts in the first pause after it, because
  the aligner, not given the opening, starts an ayah of separate letters seconds late (Al-Muaiqly's
  الٓمٓ at 14.1 s, not 9.6 s);
- keeps a join only on more than the aligner's word. Where the Foundation's timings fit the recording (90% of
  its joins), the join must be where they put it: the aligner started Al-Muaiqly's 32:19 at the
  pause after 32:18's «فَاسِقًا ۚ», reading «لَّا يَسْتَوُۥنَ» as a repeat after it, and that pause
  passed every other check. A join the aligner tangled like that is cut again where the timings put
  it, and kept if that is a pause. Elsewhere the aligner's join must be a pause the phoneme model
  hears nothing in (15 dB under the voice, or at the recording's own floor and 8 dB under it --
  Al-Ajmy's recording is compressed to within 10 dB) with nothing of the ayah before placed after
  it, or, where the reciter runs one ayah into the next, a second reading of the two ayahs alone
  must place it within 0.15 s. That second reading is the same aligner again, so such a join (and
  every join of a reciter whose timings are another recording's -- Jabir, Ad-Dossary) rests on the
  aligner, the loudness and the phoneme model, not on a second source;
- refuses the whole surah when any join, window reading (decode agreement under 0.45) or double
  placement (0.3 s apart) fails, writing why to `SSS.rejected.json`; the studio then says the surah
  is not offered for that reciter;
- cuts between MP3 frames, copied, never re-encoded, so the ayah files laid end to end are the
  recording bit for bit (checked on Al-Muaiqly's 32); a variable-bitrate recording (Abu Sharida's)
  is made constant first, since a passage of it would otherwise play without a seek table;
- keeps the Foundation's word timings where they fit the recording and the aligner's elsewhere;
- reads each surah's first window with the basmala in the text as well as without, keeping the
  reading that agrees better (not given it, the aligner lost Saad al-Ghamdi's 95:1-2, which he runs
  on from it), and tells the aligner which ends of a window are the recording's own (`/align`'s
  `whole`), so an ayah there that no phrase claimed is put back (his 107:7, run on from 107:6);
- cuts a join with no pause at the quietest point at the word boundary, not up to 2 s back, where
  the reciter runs one ayah into the next.

On surahs 1, 32, 67 and 112 of all nine (2026-10-17), 35 of 36 were kept; Bandar Baleela's 32 was
refused, at a join into 32:7 with no pause that the Foundation's timings put elsewhere. Al-Muaiqly's
and Al-Tunaiji's 32:19 (above), and a cut at the hush of a stop consonant inside Ad-Dossary's «وَلَقَدْ» (32:23),
were found on the way and are what the checks and the 100 ms smoothing now prevent.

Cutting needs the alignment service -- Al-Muaiqly's Al-Baqarah, 2 h 15 min of recording, took 26
minutes on an RTX 5080 through the studio's first load, all 286 joins in pauses and 285 where the
Foundation puts them (five moved there from the aligner's) -- so
`./install.sh` leaves these to the running studio: a surah is cut the first time it is loaded (never
on a public studio, where a surah not cut ahead of time is "not ready yet", so no visitor waits), or
ahead of time with `./cut_reciters` (`qf-reciters.mjs cut`): one surah per aligner of its own, each
aligner resting after every call so it is busy at most `--share` percent of the time, waiting
while other programs use the GPU 25% or more (`nvidia-smi pmon`), pausable between calls without
losing anything. Its speech model runs on the GPU, but the phoneme model ran on the CPU and took
14 of 16 cores (one request: 14 s, 184 s of CPU). Since 2026-10-17 every aligner runs it on the
GPU where there is one, in full precision (`ASR_PHONEME_GPU`, onnxruntime-gpu: 9 s, 10 s of CPU;
./gauge.sh 358/404 either way, every clip the same), and the cutter's keep to two CPU threads
(`ASR_CPU_THREADS`), at low priority. Content Sync
follows them as `chapter_recitations:<id>`; a surah whose recording or timings changed after it was
cut (or rejected) is cut again.

---

## Growing the ground truth

Segment accuracy is measured against `scripts/expected_segments.txt`, which covers **one** clip.
That has repeatedly made "did this change help?" unanswerable: twice a change that scored higher
on that clip was the wrong change, and the question had to be settled by ear instead.

The studio closes that loop. Correct the captions there — splitting and merging where the aligner
got a boundary wrong — then **Ground truth** in the header writes the timeline out in exactly this
format for that recording. Drop it in `scripts/` and pass it as the fifth argument:

```bash
asr-service/.venv/bin/python scripts/eval_segments.py test5.mp3 40 13 25 scripts/expected_test5.txt
```

The file records what each caption *showed* — the recited words, not the whole ayah — because a
correct partial caption would otherwise be scored wrong. Where consecutive captions overlap, the
header says so explicitly: that is a reciter going back a word or two before carrying on, and it
is the structure the pipeline has to reproduce, not something to tidy away.

Every clip added this way is a case the next change has to keep passing. The thresholds in
`align.py` were tuned against one recording; this is how that stops being true.

The files themselves stay out of the repository, for the same reason the recordings do: they
belong to whoever is testing, they name the clip they were cut from — often a video id — and one
is no use without a recording that is not here either. `scripts/expected_*.txt` is gitignored, so
a fresh clone scores nothing until you write your own, and `./gauge.sh` says exactly that when it
finds none.

---

## How long a recording this can take

Forced alignment is one Viterbi pass over the whole clip: the path is global, so unlike a
decode it cannot be chunked. The trellis is `frames x (2 x tokens + 1)`, and a longer
recording has **both** more frames and more text to place in them — so the cost grows with the
*square* of the duration, not with it.

Measured on this machine (NeMo backend, vocab 1025, 12.75 frames/sec):

| Audio | Frames | Tokens | Peak RSS above baseline |
| --- | --- | --- | --- |
| 20 min | 15,306 | 10,500 | 373 MB |
| 40 min | 30,612 | 21,000 | 1,353 MB |

End to end on a 13.8-minute clip — six unrelated recitations concatenated, so detection had to
find six separate passages — the whole pipeline took **39s and 2.5 GB resident**, of which
about 2.2 GB is the model itself. The clip contributed roughly 180 MB. Detection found all six
ranges (2:121-125, 3:98, 23:93-96, 33:18-23, 40:13-25, 66:5-12).

Extrapolating the curve, an hour of audio costs about 3 GB for the alignment alone. That is
where this stops working on an ordinary machine, and what used to happen there was the process
being killed with no message. `alignment_bytes` now predicts the cost before the pass starts
and `_align_path` refuses anything over `ALIGN_MAX_MEMORY_GB` (default 2.0, about 45 minutes),
naming the figure and pointing out that splitting the recording in half costs a quarter as much
per half. The prediction is accurate to within 2% at both measured points and carries 10%
headroom on top, so it errs towards refusing slightly early rather than dying slightly late.

There is a second, unrelated ceiling on *fast* recitation: a passage needs at least one CTC
frame per token, and at 12.75 frames/sec against roughly 8.75 tokens/sec of ordinary murattal
there is only about 1.45x of headroom. Hadr fast enough to exceed it already fails with
"Too much text for this audio", which says what happened.

Re-timing the words with the phoneme model is a second pass of the same kind, with finer frames and
more symbols, and torchaudio counts its cells in 32 bits: past 2³¹ of them the whole service went
down, with no message. An hour-long Al-Kahf recited twice over did it. Such a recording now skips
that step (`phoneme_table.placeable`) and keeps the first pass's word times.

---

## Reproducing the measurements

The recitation clips these figures come from are **not in the repo** — they are large binaries
that belong to whoever is testing, and `.gitignore` excludes audio. Supply your own paths; the
ground truth in `scripts/expected_segments.txt` is specific to the 33:21–23 clip.

```bash
# segment-level evaluation against expected output
asr-service/.venv/bin/python scripts/eval_segments.py test.mp3 33 21 23

# the alignment rules themselves -- no audio, no model, runs in milliseconds
asr-service/.venv/bin/python scripts/test_alignment_rules.py

# which words the phrase search may claim -- likewise no audio and no model
asr-service/.venv/bin/python scripts/test_phrase_search.py

# which words passed by are put back, and which repeats are taken out -- likewise
asr-service/.venv/bin/python scripts/test_passed_by.py
asr-service/.venv/bin/python scripts/test_said_twice.py

# segmentation faults reported against real recitations (needs the clips)
asr-service/.venv/bin/python scripts/test_reported_cases.py
```
