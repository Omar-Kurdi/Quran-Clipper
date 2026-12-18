"""Fast checks on where captions break and what a resumed phrase is taken to repeat.

Separate from `test_alignment_rules.py`, which is at the 500 lines Skylos
accepts in one file. Pure text and timing arithmetic: no audio, no model.

Run from the repo root:
    asr-service/.venv/bin/python scripts/test_caption_rules.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "asr-service"))

import numpy as np  # noqa: E402

from app import align, corpus, regroup  # noqa: E402
from app.audio import SAMPLE_RATE  # noqa: E402

FAILED: list[str] = []


def check(name: str, *, ok: bool, detail: str = "") -> None:
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    if not ok:
        if detail:
            print(f"        {detail}")
        FAILED.append(name)


def word(key: str, index: int, text: str, start: float, end: float) -> align.AlignedWord:
    return align.AlignedWord(text=text, verse_key=key, word_index=index, start=start, end=end, score=1.0)


def ranges(segments: list[align.Segment]) -> list[tuple[str, int, int]]:
    return [(s.verse_key, s.start_word + 1, s.end_word + 1) for s in segments]


# At-Tahrim 66:12 words 9-13 as test_this.mp3 has them: 0.74s of quiet before
# وَصَدَّقَتْ and 0.40s after it, both over the bar for an unmarked stop.
print("\na word alone on a caption -- goes with the side it was said with")
tahrim = [
    word("66:12", 8, "مِن", 0.95, 1.04),
    word("66:12", 9, "رُّوحِنَا", 1.35, 2.15),
    word("66:12", 10, "وَصَدَّقَتْ", 3.19, 4.15),
    word("66:12", 11, "بِكَلِمَـٰتِ", 4.31, 5.34),
    word("66:12", 12, "رَبِّهَا", 5.42, 6.06),
]
pauses = [(2.5, 3.24), (3.58, 3.78), (3.9, 4.3), (5.54, 5.72)]
segments, _ = align._segment_the_timeline(tahrim, [8, 9, 10, 11, 12], 6.1, pauses=pauses)
check(
    "وَصَدَّقَتْ joins the words after it, across the shorter stop",
    ok=ranges(segments) == [("66:12", 9, 10), ("66:12", 11, 13)],
    detail=f"got {ranges(segments)}",
)

# Al-Mu'minun 23:96 in test2.mp3: ٱلسَّيِّئَةَ ۚ said, then said again on its own.
muminun = [
    word("23:96", 3, "أَحْسَنُ", 0.0, 0.8),
    word("23:96", 4, "ٱلسَّيِّئَةَ ۚ", 0.9, 1.8),
    word("23:96", 4, "ٱلسَّيِّئَةَ ۚ", 2.6, 3.3),
    word("23:96", 5, "نَحْنُ", 4.0, 4.4),
    word("23:96", 6, "أَعْلَمُ", 4.5, 5.0),
]
segments, _ = align._segment_the_timeline(muminun, [3, 4, 4, 5, 6], 5.1, pauses=[(1.9, 2.5), (3.4, 3.9)])
check(
    "a word a restart said again on its own is left alone",
    ok=ranges(segments) == [("23:96", 4, 5), ("23:96", 5, 5), ("23:96", 6, 7)],
    detail=f"got {ranges(segments)}",
)

# Fussilat 41:31's last words as the new ground-truth clip has them: the held
# closure of the دّ in تَدَّعُونَ reads as 0.36s of quiet, 0.08s into the word.
fussilat = [
    word("41:31", 13, "فِيهَا", 41.71, 42.27),
    word("41:31", 14, "مَا", 42.51, 42.59),
    word("41:31", 15, "تَدَّعُونَ", 42.98, 44.98),
]
segments, _ = align._segment_the_timeline(fussilat, [13, 14, 15], 45.0, pauses=[(43.06, 43.42)])
check(
    "a silence inside the last word does not cut the caption before it",
    ok=ranges(segments) == [("41:31", 14, 16)],
    detail=f"got {ranges(segments)}",
)

# Fussilat 41:30 as the same clip has it: 0.24s of quiet after ٱسْتَقَـٰمُوا۟,
# no stop mark, and the read-out ended its first phrase on that word.
istaqamu = [
    word("41:30", 4, "ٱللَّهُ", 3.83, 3.91),
    word("41:30", 5, "ثُمَّ", 4.47, 5.18),
    word("41:30", 6, "ٱسْتَقَـٰمُوا۟", 5.26, 6.30),
    word("41:30", 7, "تَتَنَزَّلُ", 6.70, 7.82),
    word("41:30", 8, "عَلَيْهِمُ", 7.89, 8.61),
]
short_stop = [(6.48, 6.72)]
alone, _ = align._segment_the_timeline(istaqamu, [4, 5, 6, 7, 8], 9.0, pauses=short_stop)
agreed, _ = align._segment_the_timeline(istaqamu, [4, 5, 6, 7, 8], 9.0, pauses=short_stop, phrase_ends=[(6.59, 6)])
elsewhere, _ = align._segment_the_timeline(istaqamu, [4, 5, 6, 7, 8], 9.0, pauses=short_stop, phrase_ends=[(6.59, 7)])
# The same, with the next word placed straight after: the read-out's cut and
# the quiet alone do not make a stop the timing shows no sign of.
close = istaqamu[:3] + [word("41:30", 7, "تَتَنَزَّلُ", 6.38, 7.82)] + istaqamu[4:]
together, _ = align._segment_the_timeline(close, [4, 5, 6, 7, 8], 9.0, pauses=short_stop, phrase_ends=[(6.59, 6)])
check(
    "nor where the aligner placed the two words together",
    ok=ranges(together) == [("41:30", 5, 9)],
    detail=f"got {ranges(together)}",
)
check(
    "a short unmarked stop breaks a caption only where the read-out ended a phrase on the same word",
    ok=ranges(alone) == [("41:30", 5, 9)]
    and ranges(agreed) == [("41:30", 5, 7), ("41:30", 8, 9)]
    and ranges(elsewhere) == [("41:30", 5, 9)],
    detail=f"alone {ranges(alone)}, agreed {ranges(agreed)}, other word {ranges(elsewhere)}",
)

# Fussilat 41:31: the aligner put فِى wholly inside the 0.28s before the
# reciter went back to نَحْنُ, so the stop is after فِى, not before it.
before_restart = [
    word("41:31", 0, "نَحْنُ", 24.64, 25.20),
    word("41:31", 1, "أَوْلِيَآؤُكُمْ", 25.20, 27.91),
    word("41:31", 2, "فِى", 28.47, 28.71),
    word("41:31", 0, "نَحْنُ", 28.71, 29.35),
    word("41:31", 1, "أَوْلِيَآؤُكُمْ", 29.35, 31.50),
]
segments, _ = align._segment_the_timeline(
    before_restart, [0, 1, 2, 0, 1], 32.0, pauses=[(28.46, 28.74)],
    repeated=[False, False, False, True, True], bar_scale=align.BREAK_SCALES["more"],
)
check(
    "a word placed inside a silence goes with the words before it",
    ok=ranges(segments) == [("41:31", 1, 3), ("41:31", 1, 2)],
    detail=f"got {ranges(segments)}",
)

print("\nreading what was said -- the mushaf's spelling, and holes before a restart")
check(
    "the mushaf's ىٰ inside a word is read as the ā a decoder spells",
    ok=align._skeleton("وَمَأْوَىٰهُمْ") == align._skeleton("وَمَأْوَاهُمْ"),
    detail=f"got {align._skeleton('وَمَأْوَىٰهُمْ')!r} against {align._skeleton('وَمَأْوَاهُمْ')!r}",
)
check(
    "the words after the last one said are offered when the reciter goes back next",
    ok=align._carried_on([20, 21, 22, 21, 22], 2, 2, 30) == [23, 24],
)
check(
    "but not where the reciter simply goes on, nor past the passage's end",
    ok=align._carried_on([20, 21, 22, 23], 2, 1, 30) is None and align._carried_on([20, 29, 28], 1, 1, 30) is None,
)

tur = [
    word("52:1", 0, "وَٱلطُّورِ", 0.2, 1.2),
    word("52:2", 0, "وَكِتَـٰبٍۢ", 2.0, 2.8),
    word("52:2", 1, "مَّسْطُورٍۢ", 2.9, 3.8),
]
segments, _ = align._segment_the_timeline(tur, [0, 1, 2], 4.0, pauses=[(1.3, 1.9)])
check(
    "an ayah one word long keeps its caption",
    ok=ranges(segments) == [("52:1", 1, 1), ("52:2", 1, 2)],
    detail=f"got {ranges(segments)}",
)

# Ghafir 40:23 is six words, and test5.mp3 recites it twice whole.
print("\na resumed ayah -- the whole of it is a candidate, past the word-or-two limit")
ghafir = corpus.words_for_range(40, 23, 24)
first_pass = list(range(0, 6)) + list(range(6, 9))
check(
    "the run back to the ayah's first word is offered",
    ok=align._ayah_said_again(first_pass, 5, ghafir) == [list(range(0, 6))],
    detail=f"got {align._ayah_said_again(first_pass, 5, ghafir)}",
)
check(
    "not when the ayah so far is within the ordinary limit",
    ok=align._ayah_said_again(first_pass, 2, ghafir) == [],
)
check(
    "nor when the first pass did not start at the ayah's first word",
    ok=align._ayah_said_again(list(range(2, 9)), 3, ghafir) == [],
)

# Ghafir 40:16 in test5.mp3: the first pass read its ٱلْيَوْمَ as `الْيَوُونَ`,
# then the reciter went back to لِّمَنِ and carried on to the ayah's end.
print("\na pass the reciter went back over -- carried to the word it garbled")
ghafir16 = corpus.words_for_range(40, 16, 16)
passes = [(9, 10, 0.8, 56.26, 61.23), (9, 14, 1.0, 61.23, 68.93)]
read_outs = ["لِمَنِ الْمُلْكُ الْيَوُونَ", "لِمَنِ الْمُلْكُ الْيَوْمَ لِلَّهِ الْوَاحِدِ الْقَهَّارِ"]
finished = align._finish_before_restart(passes, read_outs, ghafir16)
check("the first pass ends on ٱلْيَوْمَ", ok=finished[0][:2] == (9, 11), detail=f"got {finished}")
onward = [(9, 10, 0.8, 56.26, 61.23), (11, 14, 1.0, 61.23, 68.93)]
check(
    "not when the next pass goes on rather than back",
    ok=align._finish_before_restart(onward, read_outs, ghafir16)[0][:2] == (9, 10),
)
other = ["لِمَنِ الْمُلْكُ سَبَّحَ", read_outs[1]]
check(
    "nor when the extra read-out spells nothing like the next word",
    ok=align._finish_before_restart(passes, other, ghafir16)[0][:2] == (9, 10),
)

# The studio's "fewer / more screen breaks" setting moves the bars, and only
# them: at "normal" these are the calls the aligner has always made.
print("\nfewer / more screen breaks -- the bars move with the setting")
# test5.mp3 stops at the unmarked ٱلْأَرْضِ on about a quarter-second of quiet.
ghafir21 = [
    word("40:21", 18, "فِى", 0.0, 0.9),
    word("40:21", 19, "ٱلْأَرْضِ", 1.0, 2.0),
    word("40:21", 20, "فَأَخَذَهُمُ", 2.3, 3.0),
    word("40:21", 21, "ٱللَّهُ", 3.1, 4.0),
]
for setting, want in (("normal", [("40:21", 19, 22)]), ("more", [("40:21", 19, 20), ("40:21", 21, 22)])):
    segments, _ = align._segment_the_timeline(
        ghafir21, [18, 19, 20, 21], 4.1, pauses=[(2.02, 2.27)], bar_scale=align.BREAK_SCALES[setting]
    )
    check(f"0.25s of quiet at an unmarked word, {setting}", ok=ranges(segments) == want, detail=f"got {ranges(segments)}")

# test_this.mp3 carries on through مَوْلَىٰكُمْ ۖ, leaving only a 0.32s gap in the alignment:
# one caption, as its ground truth has it, unless more breaks are asked for.
tahrim2 = [
    word("66:2", 6, "وَٱللَّهُ", 0.0, 0.8),
    word("66:2", 7, "مَوْلَىٰكُمْ ۖ", 0.9, 1.6),
    word("66:2", 8, "وَهُوَ", 1.92, 2.4),
    word("66:2", 9, "ٱلْعَلِيمُ", 2.5, 3.2),
]
for setting, want in (
    ("normal", [("66:2", 7, 10)]),
    ("more", [("66:2", 7, 8), ("66:2", 9, 10)]),
    ("fewer", [("66:2", 7, 10)]),
):
    segments, _ = align._segment_the_timeline(tahrim2, [6, 7, 8, 9], 3.3, pauses=[], bar_scale=align.BREAK_SCALES[setting])
    check(f"a stop mark on the alignment's gap alone, {setting}", ok=ranges(segments) == want, detail=f"got {ranges(segments)}")

# A room whose stops never go quiet. Abdullah_Almusa.mp3 stops at every ayah
# end only 8.4 dB under its speech level, short of the usual 10 dB, so no pause
# inside an ayah could register at all. The clip's own ayah ends set the depth.
print("\nhow quiet a stop is -- read from the clip's own ayah ends")


def recitation(stop_db: float, ayahs: int = 5) -> tuple[np.ndarray, list[align.AlignedWord]]:
    """Speech at a steady level, with a 0.6s stop at every ayah end `stop_db` under it."""
    rng = np.random.default_rng(0)
    speech, stop = 0.3, 0.3 * 10 ** (stop_db / 20)
    parts, words, t = [], [], 0.0
    for ayah in range(1, ayahs + 1):
        parts.append(rng.normal(0, speech, int(2.0 * SAMPLE_RATE)))
        words.append(word(f"1:{ayah}", 0, "كَلِمَة", t, t + 2.0))
        parts.append(rng.normal(0, stop, int(0.6 * SAMPLE_RATE)))
        t += 2.6
    return np.concatenate(parts), words


pcm, words = recitation(-25.0)
check(
    "a room whose stops reach the usual depth keeps it",
    ok=align.calibrated_drop(pcm, words) == align.QUIET_DROP_DB,
)
pcm, words = recitation(-8.4)
drop = align.calibrated_drop(pcm, words)
check(
    "a reverberant one is read at its own stops' depth",
    ok=7.0 < drop < align.QUIET_DROP_DB,
    detail=f"drop {drop:.1f} dB",
)
check(
    "and those stops now count as pauses, where the usual drop finds none",
    ok=len(align.quiet_spans(pcm, drop=drop)) >= 4 and not align.quiet_spans(pcm),
    detail=f"{len(align.quiet_spans(pcm, drop=drop))} with the clip's drop, {len(align.quiet_spans(pcm))} without",
)
pcm, words = recitation(-8.4, ayahs=2)
check(
    "two ayah ends are too few to judge a room by",
    ok=align.calibrated_drop(pcm, words) == align.QUIET_DROP_DB,
)
# One ayah end is too few on its own, but the reciter went back twice: each
# return is a stop as certain as an ayah end, and three are enough to read the
# room by. Each ayah is said twice, with the same 8.4 dB stop after every one.
pcm, _ = recitation(-8.4, ayahs=4)
went_back = [
    word("1:1", 0, "كَلِمَة", 0.0, 2.0), word("1:1", 0, "كَلِمَة", 2.6, 4.6),
    word("1:2", 0, "كَلِمَة", 5.2, 7.2), word("1:2", 0, "كَلِمَة", 7.8, 9.8),
]
check(
    "a restart counts as a stop to read the room by, as an ayah end does",
    ok=7.0 < align.calibrated_drop(pcm, went_back, script=[0, 0, 1, 1]) < align.QUIET_DROP_DB
    and align.calibrated_drop(pcm, went_back) == align.QUIET_DROP_DB,
    detail=f"drop {align.calibrated_drop(pcm, went_back, script=[0, 0, 1, 1]):.1f} dB with the restarts",
)

# Fewer / More re-cut a match the sidecar still holds, through the one grouping
# function `/align` itself calls -- so a re-cut cannot drift from a fresh match.
print("\nre-cutting a held match -- the same grouping a match makes")

held_pcm, held_words = recitation(-25.0)
held = align.prepare_grouping(held_pcm, held_words, list(range(len(held_words))), [False] * len(held_words), [])
duration = len(held_pcm) / SAMPLE_RATE
for setting, scale in align.BREAK_SCALES.items():
    direct, _ = align._segment_the_timeline(
        held.aligned, held.script, duration, held.quiet, held.repeated, held.hush, scale
    )
    check(
        f"a re-cut at {setting} groups exactly as the match would",
        ok=ranges(align.group_recitation(held, setting)) == ranges(align._close_gaps(direct, duration, held.quiet)),
    )

minute = align.Grouping(np.zeros(60 * SAMPLE_RATE, dtype=np.float32), [], [], [], [], [], [])
kept_before = regroup.MAX_KEPT_SECONDS
regroup.MAX_KEPT_SECONDS = 150
first = regroup.keep(regroup.Kept(minute, {}, 0.0))
second = regroup.keep(regroup.Kept(minute, {}, 0.0))
third = regroup.keep(regroup.Kept(minute, {}, 0.0))
check(
    "the oldest held match makes room for a new one, by length of audio",
    ok=regroup.find(first) is None and regroup.find(second) is not None and regroup.find(third) is not None,
)
check("an id nobody was given finds nothing", ok=regroup.find("not-an-id") is None)
regroup.MAX_KEPT_SECONDS = kept_before

print("\nwhere two captions meet")
# The owner's choice (2026-10-17): the next caption comes up with its first
# word, not halfway through a long pause.
e = align.Segment("2:1", 0, 2, 0.0, 1.0, 0.9, False)
f = align.Segment("2:1", 3, 5, 2.5, 3.0, 0.9, False)
align._close_gaps([e, f], 3.0, [(1.1, 2.4)])
check("a long silence: the join comes just before the voice resumes", ok=e.end == f.start == 2.3, detail=f"join at {e.end}s, silence 1.10-2.40s")
# Al-Fatiha then Al-A'raf in prayer: 1:7 ends at 23.6s, the amin and a silence, 7:80 at 36.3s.
g = align.Segment("1:7", 0, 8, 13.6, 23.6, 0.9, False)
h = align.Segment("7:80", 0, 12, 36.3, 47.9, 0.9, False)
align._close_gaps([g, h], 480.0, [(29.0, 36.0)])
check("a seven-second silence stays open for the studio to shade", ok=(g.end, h.start) == (29.0, 35.9), detail=f"1:7 ends {g.end}s, 7:80 starts {h.start}s")
# 7:87's «ٱلْحَـٰكِمِينَ» placed at 182.73-184.37s, its long vowel held to 188s, then 7:88.
n = align.Segment("7:87", 16, 18, 180.7, 184.37, 0.9, False)
o = align.Segment("7:88", 0, 12, 189.77, 201.7, 0.9, False)
align._close_gaps([n, o], 480.0, [(180.16, 180.86), (188.02, 188.48), (188.66, 189.72)])
check("a long gap between words with the voice held over it is still closed", ok=n.end == o.start == 189.62, detail=f"join at {n.end}s")
k = align.Segment("2:1", 0, 2, 0.0, 1.0, 0.9, False)
m = align.Segment("2:2", 0, 2, 5.5, 6.0, 0.9, False)
align._close_gaps([k, m], 6.0, [(1.2, 5.4)])
check("a pause the studio would not shade is still closed", ok=k.end == m.start == 5.3, detail=f"join at {k.end}s, the silence ends 5.40s")

print("\nan ayah no phrase claimed, at the end of the text")
# Saad al-Ghamdi runs 107:6 into 107:7, and the phrase holding both is claimed for 107:6 alone.
ref7 = [("107:6", 0, "ٱلَّذِينَ"), ("107:6", 1, "هُمْ"), ("107:6", 2, "يُرَآءُونَ"), ("107:7", 0, "وَيَمْنَعُونَ"), ("107:7", 1, "ٱلْمَاعُونَ")]
check("left out by default: a passage may run past the recording", ok=align._restore_skipped_ayahs([0, 1, 2], ref7) == [0, 1, 2])
check("restored when the recording holds the text to its end", ok=align._restore_skipped_ayahs([0, 1, 2], ref7, "end") == [0, 1, 2, 3, 4])
check("and at the start when it holds it from there", ok=align._restore_skipped_ayahs([3, 4], ref7, "start") == [0, 1, 2, 3, 4])

print("\na word not heard as written")
nisa = ["وَمَا", "قَتَلُوهُ", "وَمَا", "صَلَبُوهُ"]
shares = align._heard_shares("وَمَا قَتَلُوهُ وَمَا صدَقُوا", nisa)
check("a word read as another is not heard; the rest are", ok=shares[3] < align.UNHEARD_FRACTION <= min(shares[:3]), detail=f"got {shares}")
joined = align._heard_shares("وَمَاقَتَلُوهُ", nisa[:2])
check("two words read run together are both heard", ok=min(joined) >= align.UNHEARD_FRACTION, detail=f"got {joined}")
placed = [word("2:257", 21, "هُمْ", 1.0, 1.2), word("2:257", 21, "هُمْ", 1.2, 1.4), word("2:257", 22, "فِيهَا", 1.5, 2.0)]
caption = align.Segment("2:257", 21, 22, 1.0, 2.0, 0.9, False)
check("a word placed twice inside a caption is one word of it", ok=[w.word_index for w in align._caption_words(placed, caption)] == [21, 22])
placed[2].unheard = True
align._with_unheard([caption], placed)
align._with_unheard([caption], placed)
check(
    "a caption lists its unheard word, with when it was placed, and is checked once",
    ok=caption.checks == ["misheard"] and caption.unheard == [{"word": 22, "start": 1.5, "end": 2.0}],
    detail=f"got {caption.checks} {caption.unheard}",
)

print("\npassages -- Al-Fatiha, then a passage that opened early")

# In prayer: Al-Fatiha, then Al-A'raf from 7:80. Detection opened at 7:78,
# word for word 7:91, and 7:78-79 were forced in after Al-Fatiha as skipped.
prayer = corpus.words_for_range(1, 2, 7) + corpus.words_for_range(7, 78, 82)
check(
    "Al-Fatiha and Al-A'raf are two passages",
    ok=sorted(set(align._passages(prayer))) == [0, 1] and set(align._passages(corpus.words_for_range(74, 11, 30))) == {0},
)
from_80 = [i for i, (key, _, _) in enumerate(prayer) if key not in ("7:78", "7:79")]
check(
    "the ayahs a later passage opened early on are left out",
    ok=align._restore_skipped_ayahs(from_80, prayer) == from_80,
)
check(
    "and are not reported as skipped",
    ok=align.skipped_ayahs(prayer, [align.Segment(prayer[i][0], 0, 0, 0.0, 1.0, 1.0) for i in from_80]) == [],
)
without_81 = [i for i, (key, _, _) in enumerate(prayer) if key != "7:81"]
check(
    "an ayah stepped over inside the later passage is still restored",
    ok="7:81" in {prayer[i][0] for i in align._restore_skipped_ayahs(without_81, prayer)},
)

print(f"\n{'FAILED: ' + ', '.join(FAILED) if FAILED else 'all checks passed'}")
sys.exit(1 if FAILED else 0)
