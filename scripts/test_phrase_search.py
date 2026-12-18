"""Fast checks on which reference words the phrase search lets a window claim.

Separate from `test_alignment_rules.py`, which is within a few lines of the 500
Skylos accepts in one file: this covers only the route rules of
`assign_phrase_ranges_by_decode`, given the phrase read-outs as text, so it
needs no audio and no model.

Run from the repo root:
    asr-service/.venv/bin/python scripts/test_phrase_search.py
"""
from __future__ import annotations

import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "asr-service"))

import numpy as np  # noqa: E402

from app import align, corpus  # noqa: E402

FAILED: list[str] = []


def check(name: str, *, ok: bool, detail: str = "") -> None:
    print(f"  {'PASS' if ok else 'FAIL'}  {name}")
    if not ok:
        if detail:
            print(f"        {detail}")
        FAILED.append(name)


# Going back is only a restart over words that were said. Yusuf 12:3-4, as the
# reference: 12:3 is words 0-15 and 12:4 is 16-30, so 12:4's لِى is word 29.
print("\ngoing back -- over words said, never over words skipped")
check(
    "a return into words an earlier window jumped over is not a restart",
    ok=align._goes_back_over_unsaid((3, 15, 0.96), 29, {0, 1, 29}),
)
check(
    "going back over words already said is one",
    ok=not align._goes_back_over_unsaid((5, 12, 0.95), 8, set(range(9))),
)
check(
    "and so is going back over a few the decoder garbled on the first pass",
    ok=not align._goes_back_over_unsaid((2, 10, 0.90), 7, {0, 1, 5, 6, 7}),
)
check(
    "as is a run said again exactly",
    ok=not align._goes_back_over_unsaid((6, 8, 1.00), 8, set(range(9))),
)

# The read-outs of Maher al-Muaiqly's 12:3-4, windowed 0-158s, which put 12:4's
# لِى between 12:3's first two words and the rest of it and dropped عَلَيْكَ.
# `لَ عَلَيْد` is عَلَيْكَ, but its lone `ل` matched لِى 27 words ahead, and the
# next window then claimed 12:3 again as though it had been said. Given as
# decodes, so the search runs with no model and no audio.
print("\nthe search -- a wrong jump ahead is not the only way forward")
yusuf = corpus.words_for_range(12, 3, 4)
read_outs = [
    "نَحْنُ نَقُص",
    "لَ عَلَيْد",
    "مَا أَحْسَنَ الْقَصَصِ بِمَا أَوْحَيْنَا إِلَيْكَ هَذَا الْقُرْآنَ وَإِن كُنتَ مِن قَبْلِهِ لَمِنَ الْغَافِلِينَ",
    "إِذْ قَالَ يُوسُفُ لِأَبِيهِ يَا أَبَتِ إِنِّي رَأَيْتُ أَحَدَ عَشَرَ كَوْكَبًا وَشًا",
    "وَالشَّمْسَ وَالْقَمَرَ رَأَيْتُهُمْ لِي سَاجِدِينَ",
]
ranges = align.assign_phrase_ranges_by_decode(
    np.zeros(0, dtype=np.float32), yusuf, [34.94, 36.82, 38.14, 57.34, 69.94, 77.00], read_outs
)
claimed = [(yusuf[start][0], yusuf[start][1] + 1, yusuf[end][1] + 1) for start, end, *_ in ranges]
scripted = [word for start, end, *_ in ranges for word in range(start, end + 1)]
ayahs = [int(yusuf[word][0].split(":")[1]) for word in scripted]
check("no word of 12:4 is scripted inside 12:3", ok=ayahs == sorted(ayahs), detail=f"got {claimed}")
check("and عَلَيْكَ, which was recited there, is scripted", ok=2 in scripted, detail=f"got {claimed}")

# The read-outs either side of the boundary at 122.37s of the _1443 Al-Ahzab
# clip. The reciter had said 33:20 up to ٱلْأَعْرَابِ and went back to يَوَدُّوا۟;
# the boundary fell inside it, so the restart was scripted from لَوْ and the
# caption lost its first word. Merging the two windows reads 8-16 whole.
print("\na cut word -- found behind the reading as well as ahead of it")
ahzab = corpus.words_for_range(33, 20, 20)
halves = {(0, 1): "ِ يَوَدّ", (1, 2): "وَدُّوا لَوْ أَنَّهُم بَادُونَ فِي الْأَعْرَابِ يَسْأَلُونَ عَنْ أَنبَئِكُمْ"}
match_from = lambda text, at: align.match_decoded_to_range(text, ahzab, at)  # noqa: E731
check(
    "a restart's first word cut in two lets the search merge its halves",
    ok=align._cuts_a_word(lambda i, j, _: halves[(i, j)], 0, 2, 13, ahzab, match_from),
)
check("the head and the remainder are the two halves of it", ok=align._halves_of("يَوَدّ", "وَدُّوا", "يَوَدُّوا۟"))
check("the whole word and the next are not", ok=not align._halves_of("يَوَدُّوا", "لَوْ", "يَوَدُّوا۟"))
check("nor is a head with nothing of the word after it", ok=not align._halves_of("يَوَدّ", "لَوْ", "يَوَدُّوا۟"))

# ---------------------------------------------------------------------------
# Words stranded between two phrases are recitation, however many
# ---------------------------------------------------------------------------
#
# Ali 'Imran 3:189-190 recited by Abdullah Al-Mousa: one window held the end of
# 3:189 and the start of 3:190, and was labelled 3:190 alone because a phrase
# never spans an ayah. The five words of 3:189 it also held were claimed by
# nothing, and five is one more than an edge may take back, so
# وَٱللَّهُ عَلَىٰ كُلِّ شَىْءٍۢ قَدِيرٌ never reached the timeline.

print("\n_absorb_orphan_words -- a clause stranded between two phrases")

imran = corpus.words_for_range(3, 189, 190)
spans = align._ayah_bounds(imran)
first_189, last_189 = spans["3:189"]
first_190 = spans["3:190"][0]
stranded = [
    (first_189, first_189 + 3, 1.0, 45.4, 53.0),  # 3:189:1-4
    (first_190, first_190 + 10, 0.74, 53.0, 70.6),  # 3:190:1-11
]
decodes = [
    "وَلِلَّهِ مُلْكُ السَّمَاوَاتِ وَالْأَرْضِ",
    "وَاللَّهُ عَلَى كُلِّ شَيْءٍ قَدِيرٌ إِنَّ فِي خَلْقِ السَّمَاوَاتِ وَالْأَرْضِ وَاخْتِلَافِ اللَّيْلِ وَالنَّهَارِ لَآيَاتٍ لِأُولِي الْأَلْبَابِ",
]
repaired = align._absorb_orphan_words(stranded, decodes, imran)
check(
    "the five words of 3:189 go to the phrase of their own ayah",
    ok=repaired[0][1] == last_189,
    detail=f"3:189 phrase now ends at word {repaired[0][1] - first_189 + 1} of {last_189 - first_189 + 1}",
)
check(
    "and 3:190 keeps exactly what it had",
    ok=repaired[1][:2] == (first_190, first_190 + 10),
)

# The edge keeps its tighter cap: there the reference may simply run past what
# was recited, which is the case `MAX_ORPHAN_WORDS` exists for.
late = [(first_189 + 5, first_189 + 8, 1.0, 0.0, 5.0)]
check(
    "five words before the first phrase are still not swept in",
    ok=align._absorb_orphan_words(late, decodes[1:], imran)[0][0] == first_189 + 5,
)

print("\nmatch_decoded_to_range -- a window holding two ayahs")
ref70 = corpus.words_for_range(70, 8, 19)
start15 = next(i for i, w in enumerate(ref70) if w[0] == "70:15")
heard = "كَلَّا إِنَّهَا لَظَى نَزَّاعَةً لِّلشَّوَى"  # Al-Ajmy going back over 70:15-16 in one breath
one = align.match_decoded_to_range(heard, ref70, start15)
two = align.match_decoded_to_range(heard, ref70, start15, two_ayahs=True)
check(
    "read as one ayah, half of it is lost",
    ok=one is not None and ref70[one[0]][0] == ref70[one[1]][0],
)
check(
    "read as two, both are kept, each to its last word",
    ok=two is not None and (ref70[two[0]][0], ref70[two[1]][0]) == ("70:15", "70:16") and two[1] + 1 < len(ref70) and ref70[two[1] + 1][0] != "70:16",
    detail=f"got {two and (ref70[two[0]][0], ref70[two[1]][0], two[1])}",
)
ref41 = corpus.words_for_range(41, 30, 31)
partial = "وَأَبْشِرُوا بِالْجَنَّةِ الَّتِي كُنتُمْ تُوعَدُونَ نَحْنُ أَوْلِيَاؤُكُمْ"  # stops inside 41:31, then he goes back
kept = align.match_decoded_to_range(partial, ref41, 0, two_ayahs=True)
check(
    "a window stopping inside the second ayah stays one ayah (Fussilat 41:31)",
    ok=kept is not None and ref41[kept[0]][0] == ref41[kept[1]][0] == "41:30",
    detail=f"got {kept and (ref41[kept[0]][0], ref41[kept[1]][0])}",
)
ref4 = corpus.words_for_range(4, 156, 158)
# Abdullah Al-Mousa reads 4:156 and 4:157's first twelve words in one breath, then goes back over them.
into157 = "فْرِهِمْ وَقَوْلِهِمْ عَلَى مَرْيَمَ بُهْتَانًا عَظِيمًا وَقَوْلِهِمْ إِنَّا قَتَلْنَا الْمَسِيحَ عِيسَى ابْنَ مَرْيَمَ رَسُولَ اللَّهِ وَمَا قَتَلُوا وَمَا"
both = align.match_decoded_to_range(into157, ref4, 0, two_ayahs=True)
check(
    "a window reading well into the second ayah keeps the first (An-Nisa 4:156-157)",
    ok=both is not None and (ref4[both[0]][0], ref4[both[1]][0]) == ("4:156", "4:157") and ref4[both[1]][1] >= 11,
    detail=f"got {both and (ref4[both[0]][0], ref4[both[1]][0], ref4[both[1]][1] + 1)}",
)
ref163 = corpus.words_for_range(4, 163, 164)
# The same reciter from 4:163's إِسْحَـٰقَ to 4:164's عَلَيْكَ, يُونُسَ heard as «موسوس».
garbled = "وَإِسْحَاقَ وَعِيسَى وَأَيُّوبَ وَمُوسوسَ وَهَارُوُونَ وَسُلَيْمَانَ وَآتَيْنَا دَاوُودَ زَبُورًا وَرُسُلًا قَدْ قَصَصْنَاهُمْ عَلَيْكَ مِن قَبْلُ وَرُسُلًا لَّمْ نَقْصُصْهُمْ عَلَيْكَ"
kept163 = align.match_decoded_to_range(garbled, ref163, 15, two_ayahs=True)
check(
    "a garbled window clearly better read as two ayahs keeps both (An-Nisa 4:163-164)",
    ok=kept163 is not None and (ref163[kept163[0]][0], ref163[kept163[1]][0]) == ("4:163", "4:164"),
    detail=f"got {kept163 and (ref163[kept163[0]][0], ref163[kept163[1]][0])}",
)

# An-Nisa 4:157-159 recited by Abdullah Al-Mousa, matched in a long recording:
# one window held 4:157's last eleven words, 4:158 and most of 4:159, and was
# claimed from 4:158, as a phrase never spans an ayah. The nine words of 4:157
# the phrase before did not reach were more than `MAX_INTERIOR_ORPHAN_WORDS`,
# so مِنْ عِلْمٍ ... وَمَا قَتَلُوهُ يَقِينًۢا never reached the timeline and
# 4:158's بَل رَّفَعَهُ was stretched over their audio.
print("\n_absorb_orphan_words -- words the phrase after them reads out")

nisa = corpus.words_for_range(4, 157, 159)
spans = align._ayah_bounds(nisa)
first_157, last_157 = spans["4:157"]
first_158 = spans["4:158"][0]
said_before = [
    "وَمَا قَتَلُوا وَمَا صَبَرُوا وَلَكِن شُبِِّيَ لَهُمْ وَإِنَّ الَّذِينَ اخْتَلَفُوا فِيهِ لَفِي شَكٍّ مِّنْهُ مَّا لَهُم",
    "وَ لم بِهِ مِنْ عِلْمٍ إِلَّا اتِّبَعََ الظَّنِّ وَمَا قَتَلُوهُ يَقِينًا بَل رَّفَعَهُ اللَّهُ إِلَيْهِ وَكَانَ اللَّهُ عَزِيزًا "
    "حَكِيمًا وَإِن مِّنْ أَهْلِ الْكِتَابِ إِلَّا لَيُؤْمِنَنَّ بِهِ قَبْلَ مَوْتِهِ وَيَوْمَ الْقِيَامَةِ",
]
claimed = [
    (first_157 + 9, first_157 + 24, 0.94, 81.28, 95.70),  # 4:157:10-25
    (first_158, first_158 + 18, 0.77, 95.70, 123.18),  # 4:158:1 - 4:159:11
]
repaired = align._absorb_orphan_words(claimed, said_before, nisa)
scripted = {word for start, end, *_ in repaired for word in range(start, end + 1)}
check(
    "the nine words of 4:157 the phrase after them read out are scripted",
    ok=set(range(first_157 + 25, last_157 + 1)) <= scripted,
    detail=f"got {[(s, e) for s, e, *_ in repaired]}",
)
check("and 4:157:10-25 keeps exactly what it had", ok=repaired[0][:2] == claimed[0][:2])

# Without the read-out saying them, nine words between two phrases are still
# more than an edge takes back on a match score alone.
unsaid = [said_before[0], "بَل رَّفَعَهُ اللَّهُ إِلَيْهِ وَكَانَ اللَّهُ عَزِيزًا حَكِيمًا وَإِن مِّنْ أَهْلِ الْكِتَابِ"]
check(
    "nine words no read-out says are not swept in",
    ok=align._absorb_orphan_words(claimed, unsaid, nisa)[1][0] == first_158,
)

# The same recording, 4:155 said a second time: the window after the repeat's
# first half held its last nine words, 4:156 and the start of 4:157, and was
# claimed from 4:156's second word. Stranded across an ayah's end, the nine
# words and وَبِكُفْرِهِمْ were offered to neither neighbour.
again = corpus.words_for_range(4, 155, 157)
spans = align._ayah_bounds(again)
first_155 = spans["4:155"][0]
first_156 = spans["4:156"][0]
repeat_read_outs = [
    "يَقْضِهِم مِِّيثَاقَهُمْ وَكُفْرِهِم بِآيَاتِ اللَّهِ وَقَتلِهِ الْأَنباء وَقَتْلِهِمُ الْأَنبِيَاءَ بِغَيْرِ حَقٍّ وَغوِهِمْ قُلُوبُنَا غُلْفٌ",
    "بَلْ طَبَعَ اللَّهُ عَلَيْهَا بِكُفْرِهِمْ فَلَا يُؤْمِنُونَ إِلَّا قَلِيلًافْرِهِمْ وَقَوْلِهِمْ عَلَى مَرْيَمَ بُهْتَانًا عَظِيمًا "
    "وَقَوْلِهِمْ إِنَّا قَتَلْنَا النَّسِيحَ عِيسَى ابْنَ مَرْيَمَ رَسُولَ اللَّهِ وَمَا قَتَلُوا وَمَا صَدَقهُمْ",
]
claimed = [
    (first_155 + 2, first_155 + 12, 0.80, 33.01, 52.46),  # 4:155:3-13, said again
    (first_156 + 1, spans["4:157"][0] + 11, 0.73, 52.46, 78.58),  # 4:156:2 - 4:157:12
]
repaired = align._absorb_orphan_words(claimed, repeat_read_outs, again)
check(
    "the rest of 4:155 said again, and 4:156's first word, go to the phrase that read them out",
    ok=repaired[1][0] == first_155 + 13 and repaired[0][1] == claimed[0][1],
    detail=f"got {[(s, e) for s, e, *_ in repaired]}",
)

# A short first ayah said in one breath with the next: Obaida Muwaffaq's Ad-Duha
# opens «وَالضُّحَى وَاللَّيْلِ إِذَا سَجَى» as one window, claimed from 93:2 as a
# phrase never spans an ayah, and 93:1 was dropped as never recited.
print("\nthe first phrase -- an earlier ayah it read out")
DUHA = "وَالضُّحَى وَاللَّيْلِ إِذَا سَجَى"
duha = corpus.words_for_range(93, 1, 3)
taken = align._absorb_orphan_words([(2, 3, 0.66, 4.56, 9.65)], [DUHA], duha)
check(
    "93:1 is taken back with 93:2",
    ok=taken[0][0] == 0,
    detail=f"starts at {duha[taken[0][0]][0]}:{duha[taken[0][0]][1] + 1}",
)
check(
    "but not below the ayahs a passage was told were heard before it",
    ok=align._absorb_orphan_words([(2, 3, 0.66, 4.56, 9.65)], [DUHA], duha, floor=1)[0][0] == 1,
)
check(
    "nor an ayah before it that the phrase did not read out",
    ok=align._absorb_orphan_words([(2, 3, 0.66, 4.56, 9.65)], ["إِذَا سَجَى"], duha)[0][0] == 1,
)

print("\nsaid again, or the rest of the ayah the reading stopped inside")
# Al-A'raf 7:86 ends «وَٱنظُرُوا۟ كَيْفَ كَانَ عَـٰقِبَةُ ٱلْمُفْسِدِينَ», close to 7:84's
# «فَٱنظُرْ كَيْفَ كَانَ عَـٰقِبَةُ ٱلْمُجْرِمِينَ». Abdulaziz Al-Sarawi's tail of 7:86
# decoded with ف for و and a garbled last word, matched 7:84 word by word, and
# went on screen as 7:84 said again while 7:86's last five words were lost.
araf = corpus.words_for_range(7, 84, 86)
at = {(key, position): i for i, (key, position, _) in enumerate(araf)}
inside_86 = at[("7:86", 18)]
heard_tail = "فَانظُرْ كَيْفَ كَانَ عَاقِبَةُ الْمُفِْقِ"
back_to_84 = align.match_decoded_to_range(heard_tail, araf, inside_86 + 1, two_ayahs=True)
check(
    "the tail of 7:86 reads as 7:84 word by word -- the trap",
    ok=back_to_84 is not None and araf[back_to_84[0]][0] == "7:84",
    detail=f"matched {back_to_84}",
)
finished = align._finish_the_ayah(heard_tail, araf, back_to_84, inside_86, set(range(inside_86 + 1)))
check(
    "but a reading stopped inside 7:86 finishes 7:86",
    ok=(finished[0], finished[1]) == (inside_86 + 1, at[("7:86", 23)]),
    detail=f"got {finished}",
)
# As it happened: «فَكَثَّرَكُمْ» was heard «فَكَسِّبُوا», so the reading stopped a word earlier.
before_word_19 = at[("7:86", 17)]
finished = align._finish_the_ayah(heard_tail, araf, back_to_84, before_word_19, set(range(before_word_19 + 1)))
check(
    "even when the word before the rest went unheard",
    ok=(finished[0], finished[1]) == (inside_86 + 1, at[("7:86", 23)]),
    detail=f"got {finished}",
)
after_85 = at[("7:85", 36)]
said_84 = (at[("7:84", 3)], at[("7:84", 7)], 1.0)
check(
    "7:84 heard again once 7:85 is finished is still a repeat",
    ok=align._finish_the_ayah("فَانظُرْ كَيْفَ كَانَ عَاقِبَةُ الْمُجْرِمِينَ", araf, said_84, after_85, set(range(after_85 + 1)))
    == said_84,
)
check(
    "and so is a run that reads nothing like the ayah's rest",
    ok=align._finish_the_ayah("فَانظُرْ كَيْفَ كَانَ عَاقِبَةُ الْمُجْرِمِينَ", araf, said_84, inside_86, set(range(inside_86 + 1)))
    == said_84,
)

print(f"\n{'FAILED: ' + ', '.join(FAILED) if FAILED else 'all checks passed'}")
sys.exit(1 if FAILED else 0)
