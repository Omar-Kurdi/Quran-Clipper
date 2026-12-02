"""Discover which surah and ayahs were recited, from the audio alone.

Forced alignment needs to be told what text to align. This works that out
first, so the caller doesn't have to select a range by hand.

The load-bearing constraint is that the detected range must be **tight**, not a
safe superset. Forced alignment has to assign frames to every reference word,
so padding the range with extra ayahs doesn't add safety -- those words steal
frames from real audio and corrupt the whole alignment. Guessing too wide is
worse than guessing slightly narrow.
"""

from __future__ import annotations

import difflib
import logging
import re
from collections import Counter
from dataclasses import asdict, dataclass, replace
from typing import TYPE_CHECKING, Callable

from . import corpus

if TYPE_CHECKING:
    from .qul import Assist

log = logging.getLogger(__name__)

#: How strongly a candidate position is pulled toward the rest of the
#: recitation. Deliberately small: it is a tie-break between the Quran's
#: verbatim repetitions, not a reason to prefer a worse match.
NEARNESS_WEIGHT = 0.15

#: Trigram votes to consider for a phrase before scoring candidates properly.
MAX_CANDIDATES = 40

#: A phrase whose best match scores below this is treated as unrecognised
#: rather than forced onto the nearest text.
MIN_PHRASE_MATCH = 0.55


#: A surah needs at least this many confidently-located phrases to be treated
#: as genuinely part of the recitation. One stray phrase matching a formulaic
#: passage elsewhere (وذلك هو الفوز العظيم, إن الله سريع الحساب) is noise; a
#: real passage always contributes several.
MIN_PHRASES_PER_SURAH = 2

#: Words a phrase needs before it is allowed to introduce a *new* surah.
#: Short fragments carry no disambiguating information -- the muqatta'at (حم)
#: opening Ghafir match a dozen places in the corpus at ratio 1.00, and let
#: surahs into the reference that were never recited. Short phrases are still
#: matched, but only against surahs the substantial phrases established.
MIN_ANCHOR_WORDS = 3

#: With the QUL assist, how much a match on roots alone is worth against the
#: same match on the letters. Below one so that where both agree nothing
#: changes, and a root match only decides where the letters could not.
ROOT_MATCH_WEIGHT = 0.9

#: With the QUL assist, how many of the best candidates have their textual
#: twins added. The best few are where the right answer is; twins of the
#: fortieth candidate are noise with extra steps.
TWIN_SOURCES = 5


@dataclass
class SurahRange:
    surah: int
    start_ayah: int
    end_ayah: int
    phrases: int

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class DetectedRange:
    """One or more passages. A recitation is often Al-Fatihah plus a surah, or
    several surahs in sequence, so this deliberately is not a single range."""

    ranges: list[SurahRange]
    confidence: float
    matched_phrases: int
    total_phrases: int

    @property
    def surah(self) -> int:
        """Primary (largest) passage, for callers that want one label."""
        return max(self.ranges, key=lambda r: r.phrases).surah

    @property
    def start_ayah(self) -> int:
        return max(self.ranges, key=lambda r: r.phrases).start_ayah

    @property
    def end_ayah(self) -> int:
        return max(self.ranges, key=lambda r: r.phrases).end_ayah

    def to_dict(self) -> dict:
        return {
            "ranges": [r.to_dict() for r in self.ranges],
            "surah": self.surah,
            "start_ayah": self.start_ayah,
            "end_ayah": self.end_ayah,
            "confidence": self.confidence,
            "matched_phrases": self.matched_phrases,
            "total_phrases": self.total_phrases,
        }


def _vocatives_joined(words: list[str]) -> list[str]:
    """A decoded يَا joined to the word it calls, as the mushaf writes it (يَـٰٓأَيُّهَا) and the aligner reads it.

    Apart, «يَا أَيُّهَا الْمُدَّثِّرُ» stood against one word in the text and was
    located nowhere: Islam Subhi's Al-Muddaththir was detected from 74:2.
    """
    joined: list[str] = []
    for word in words:
        if joined and corpus.skeleton(joined[-1]) == "ي" and "ا" in joined[-1]:
            joined[-1] += word
        else:
            joined.append(word)
    return joined


def locate_phrase(
    decoded: str,
    skeletons: list[str],
    index: dict,
    allowed: set[int] | None = None,
    near: int | None = None,
    assist: Assist | None = None,
) -> tuple[int, int, float] | None:
    """Best (start, end, score) span in the Quran for one decoded phrase.

    ``allowed`` restricts candidate positions to a set of corpus indices, used
    on the second pass so short fragments can only land inside surahs that
    substantial phrases already established.

    ``near`` breaks ties toward a corpus position the rest of the recitation
    already points at. The Quran repeats itself verbatim, so match quality
    alone cannot choose between occurrences: 2:122 is word-for-word identical
    to 2:47, and a recitation of 2:122-125 had its opening ayah placed at 2:47,
    clustered away as a stray, and left out of the reference entirely -- so its
    audio matched nothing and produced no segments at all. Being adjacent to
    the rest of the passage is the evidence that separates them.

    ``assist`` is QUL's text data, and only the studio's "Local + QUL" option
    passes it. It adds two things and changes nothing when absent: candidates
    found by the words' roots as well as their letters, scored on whichever
    agrees better (roots at a discount); and every other occurrence of a
    repeated phrase the best candidates fall in, so the right one is scored
    even when the phrase occurs in more places than `MAX_CANDIDATES`.
    """
    tokens = [corpus.skeleton(token) for token in _vocatives_joined(decoded.split())]
    tokens = [token for token in tokens if token]
    if not tokens:
        return None

    # Trigram voting narrows 82k positions to a few dozen worth scoring.
    votes: Counter[int] = Counter()
    for i in range(max(1, len(tokens) - corpus.NGRAM + 1)):
        key = tuple(tokens[i : i + corpus.NGRAM])
        for position in index.get(key, ()):
            # Offset back to where the phrase would start, so votes from
            # different trigrams of the same phrase land on the same position.
            votes[position - i] += 1

    if not votes:
        # Short or badly decoded phrase with no exact trigram anywhere. Fall
        # back to single-word votes rather than giving up on it.
        for i, token in enumerate(tokens):
            for position, corpus_token in enumerate(skeletons):
                if corpus_token == token:
                    votes[position - i] += 1
    if assist is not None:
        morph = [assist.morph_key(token) for token in tokens]
        votes.update(
            position - i
            for i in range(max(1, len(morph) - corpus.NGRAM + 1))
            for position in assist.morph_index.get(tuple(morph[i : i + corpus.NGRAM]), ())
        )

    if not votes:
        return None

    best: tuple[int, int, float] | None = None
    best_score = 0.0
    ranked = [candidate for candidate in votes.most_common() if allowed is None or candidate[0] in allowed]
    starts = [start for start, _ in ranked[:MAX_CANDIDATES]]
    if assist is not None:
        starts = _with_twins(starts, len(tokens), len(skeletons), assist, allowed)
    for start in starts:
        if start < 0 or start >= len(skeletons):
            continue
        end = min(len(skeletons), start + len(tokens))
        ratio = difflib.SequenceMatcher(None, tokens, skeletons[start:end]).ratio()
        if assist is not None:
            by_root = difflib.SequenceMatcher(None, morph, assist.morph_keys[start:end]).ratio()
            ratio = max(ratio, ROOT_MATCH_WEIGHT * by_root)
        # Small enough that it only ever separates near-equal matches -- a
        # genuinely better match somewhere far away still wins.
        score = ratio
        if near is not None:
            score -= NEARNESS_WEIGHT * min(abs(start - near), len(skeletons)) / max(len(skeletons), 1)
        if best is None or score > best_score:
            best, best_score = (start, end - 1, ratio), score
    return best


def _with_twins(
    starts: list[int], length: int, corpus_length: int, assist: Assist, allowed: set[int] | None
) -> list[int]:
    """``starts`` plus the other occurrences of any repeated phrase the best of them sit in."""
    seen = set(starts)
    extended = list(starts)
    for start in starts[:TWIN_SOURCES]:
        if not 0 <= start < corpus_length:
            continue
        for twin in assist.twins(start, min(corpus_length, start + length) - 1):
            if twin not in seen and (allowed is None or twin in allowed):
                seen.add(twin)
                extended.append(twin)
    return extended


#: Unsupported ayahs tolerated inside one passage before it is treated as two
#: separate clusters. A reciter skipping an ayah, or a phrase the decoder failed
#: to place, leaves a small hole that should not split the range; nine empty
#: ayahs between one stray match and the body of the recitation should.
MAX_AYAH_GAP = 2


def _dominant_span(ayahs: list[int]) -> dict[str, int]:
    """The ayah span actually being recited, ignoring isolated stray matches.

    `ayahs` holds one entry per matched *word*, so an ayah's entry count is how
    much evidence supports it. Taking a plain min()/max() over that made the
    reported range only as good as its single worst match: on the reference clip
    a three-token fragment (`...ٱللَّهُ وَرَسُولُهُۥ`) truncated at a phrase boundary
    scored 0.67 against 33:12 -- those words genuinely appear in both 33:12 and
    33:22 -- and that one hit widened a correct 33:21-23 detection to 33:12-23,
    outvoting ten confident matches.

    Clustering instead of trimming by score keeps this free of tuned thresholds:
    contiguous runs of supported ayahs are grouped, and the group carrying the
    most matched words wins. A genuinely disjoint recitation from the same surah
    is the one case this narrows, and that is the rarer reading by a wide margin
    than a single mislocated fragment.
    """
    counts = Counter(ayahs)
    ordered = sorted(counts)

    clusters: list[list[int]] = [[ordered[0]]]
    for ayah in ordered[1:]:
        if ayah - clusters[-1][-1] - 1 > MAX_AYAH_GAP:
            clusters.append([ayah])
        else:
            clusters[-1].append(ayah)

    best = max(clusters, key=lambda cluster: sum(counts[a] for a in cluster))
    if len(clusters) > 1:
        dropped = [a for cluster in clusters if cluster is not best for a in cluster]
        log.info(
            "ignoring %d stray ayah match(es) outside the main span %d-%d: %s",
            sum(counts[a] for a in dropped),
            best[0],
            best[-1],
            dropped,
        )
    return {"start_ayah": best[0], "end_ayah": best[-1]}


#: The letters a surah may open with, recited by their names (الٓمٓ is read
#: "alif lam mim"), as they are written once the marks are taken off.
OPENING_LETTERS = frozenset("المصركهيعطسحقن")
_MARKS = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]")


def is_opening_letters(words: list[str]) -> bool:
    """Whether an ayah is only the letters a surah opens with (الٓمٓ, طسٓمٓ, حمٓ, كهيعٓصٓ)."""
    letters = "".join(_MARKS.sub("", word) for word in words)
    return 0 < len(words) <= 2 and bool(letters) and all(ch in OPENING_LETTERS for ch in letters)


def with_opening_letters(found: SurahRange, ayah_words: Callable[[int, int], list[str]]) -> SurahRange:
    """The range taken back over the letters its surah opens with, when it starts just after them.

    The letters are recited by their names, which the decoder does not read
    back as the written ayah, so no phrase ever locates them: a recording of
    Ali 'Imran from its start was detected as 3:2 onwards, and the letters'
    seven seconds were laid on 3:2. Detection starting at ayah 2 or 3 of a
    surah whose ayahs before it are only letters had them in the audio far
    more often than not, and the alignment then times them as it does any
    ayah. ``ayah_words(surah, ayah)`` gives an ayah's words.
    """
    start = found.start_ayah
    while 1 < start <= 3 and is_opening_letters(ayah_words(found.surah, start - 1)):
        start -= 1
    if start == found.start_ayah:
        return found
    log.info("taking %d:%d-%d back over its opening letters to %d:%d", found.surah, found.start_ayah, found.end_ayah, found.surah, start)
    return SurahRange(found.surah, start, found.end_ayah, found.phrases)


_ISTIADHA = tuple(corpus.skeleton(word) for word in "أَعُوذُ بِاللَّهِ مِنَ الشَّيْطَانِ الرَّجِيمِ".split())
_BASMALA = tuple(corpus.skeleton(word) for word in "بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ".split())
# Each opening as it may be heard, longest first. The decoder can hear the
# basmala's بِسْمِ اللَّهِ as nothing and only its الرَّحْمَنِ الرَّحِيمِ -- which no
# recitation opens on otherwise.
OPENINGS = {"istiadha": (_ISTIADHA,), "basmala": (_BASMALA, _BASMALA[2:])}


def _openings_at_start(words: list[str]) -> tuple[int, set[str]]:
    """How many of the first words are openings, in their order, and which ones they are."""
    at = 0
    said: set[str] = set()
    for name, heard_as in OPENINGS.items():
        formula = next((f for f in heard_as if tuple(corpus.skeleton(word) for word in words[at:at + len(f)]) == f), None)
        if formula:
            at += len(formula)
            said.add(name)
    return at, said


def without_openings(decoded_phrases: list[str]) -> tuple[list[str], set[str]]:
    """The heard phrases with the isti'adha and basmala said before the recitation taken off, and which were.

    They are said before a recitation, not recited from it, yet located like
    any phrase they land on the ayahs that share their words: the isti'adha's
    last four words are 16:98's, and the basmala's الرَّحْمَنِ الرَّحِيمِ -- which
    the decoder often hears as a phrase of its own, or alone -- ends 2:163. A Luqman
    upload came back as 16:98, then as 2:163, before its first ayah. Taken off
    here, only at the start and only as whole formulas, in their order and
    across phrase breaks; the openings (`phoneme_reading.find_openings`)
    caption them. A recitation of 113:1 or 114:1 (قُلْ أَعُوذُ بِرَبِّ) or of
    16:98 itself (فَٱسْتَعِذْ بِٱللَّهِ) does not start with either.
    """
    words = [(i, word) for i, phrase in enumerate(decoded_phrases) for word in phrase.split()]
    at, said = _openings_at_start([word for _, word in words])
    if not said:
        return decoded_phrases, said
    kept: dict[int, list[str]] = {}
    for i, word in words[at:]:
        kept.setdefault(i, []).append(word)
    log.info("leaving the %s out of the detection: said before the recitation, not an ayah", " and ".join(sorted(said)))
    return [" ".join(kept[i]) for i in sorted(kept)], said


def _from_the_basmala(ranges: list[SurahRange], said: set[str]) -> list[SurahRange]:
    """Al-Fatihah's basmala is its first ayah: with it taken off as an opening, 1:2 starts at 1:1 again."""
    if "basmala" not in said:
        return ranges
    return [replace(r, start_ayah=1) if r.surah == 1 and r.start_ayah == 2 else r for r in ranges]


def detect_range(decoded_phrases: list[str], assist: Assist | None = None) -> DetectedRange | None:
    """Work out the surah and ayah range covering the recited phrases.

    Each phrase is located independently and the results are pooled, rather
    than matching the whole transcript as one contiguous block. That is what
    makes repeats harmless: a phrase recited twice simply lands on the same
    corpus position twice, instead of derailing a single-span match.

    ``assist`` is QUL's text data (see `locate_phrase`). It also keeps a phrase
    that falls wholly inside one of the Quran's repeated phrases from
    anchoring a surah: its match says what was recited, not where.
    """
    decoded_phrases, said = without_openings(decoded_phrases)
    words = corpus.load_words()
    skeletons = corpus.corpus_skeletons()
    index = corpus.ngram_index()

    def surah_at(position: int) -> int:
        return int(words[position][0].split(":")[0])

    # Pass 1 -- only substantial phrases, and only they may introduce a surah.
    anchors: list[tuple[int, int, float]] = []
    for decoded in decoded_phrases:
        if len(decoded.split()) < MIN_ANCHOR_WORDS:
            continue
        located = locate_phrase(decoded, skeletons, index, assist=assist)
        if located and located[2] >= MIN_PHRASE_MATCH:
            anchors.append(located)

    if assist is not None:
        # Only when something else is left to anchor on: a recitation of one
        # repeated phrase is still a recitation of that phrase.
        distinctive = [anchor for anchor in anchors if not assist.is_repeated(anchor[0], anchor[1])]
        if distinctive and len(distinctive) < len(anchors):
            log.info("QUL: %d anchor(s) sit wholly in a repeated phrase and do not vote", len(anchors) - len(distinctive))
            anchors = distinctive

    anchor_surahs: Counter[int] = Counter()
    for start, end, _ in anchors:
        for surah in {surah_at(p) for p in range(start, end + 1)}:
            anchor_surahs[surah] += 1
    established = {surah for surah, count in anchor_surahs.items() if count >= MIN_PHRASES_PER_SURAH}

    if not established:
        # Nothing substantial enough to anchor on; fall back to whatever the
        # anchors alone suggest rather than letting fragments decide.
        established = set(anchor_surahs)
    if not established:
        return None

    allowed = {p for p in range(len(words)) if surah_at(p) in established}
    log.info("anchored on surah(s) %s", ", ".join(str(s) for s in sorted(established)))

    # Where pass 1 believes the recitation sits, for pass 2 to gravitate toward.
    # The median rather than the mean, so one mislocated anchor cannot drag it.
    centre = None
    if anchors:
        centres = sorted((start + end) // 2 for start, end, _ in anchors)
        centre = centres[len(centres) // 2]

    # Pass 2 -- place every phrase, including short ones, inside those surahs.
    hits: list[tuple[int, int, float]] = []
    for decoded in decoded_phrases:
        located = locate_phrase(decoded, skeletons, index, allowed, near=centre, assist=assist)
        if located and located[2] >= MIN_PHRASE_MATCH:
            hits.append(located)
            log.info("phrase located at %s (%.2f): %r", words[located[0]][0], located[2], decoded[:48])
        else:
            log.info(
                "phrase not confidently located (%s): %r",
                f"{located[2]:.2f}" if located else "no match",
                decoded[:48],
            )

    if not hits:
        return None

    # Group by surah and keep every surah with real support, not just the
    # winner. Recitations routinely open with Al-Fatihah before the main
    # passage; collapsing to one surah drops those phrases, and they then get
    # force-matched into the surviving surah as nonsense.
    #
    # Within a surah the span comes from `_dominant_span` rather than plain
    # min()/max(), because a single stray phrase must not be able to stretch it.
    per_surah: dict[int, list[int]] = {}
    phrases_per_surah: Counter[int] = Counter()
    for start, end, _ in hits:
        surahs_here = {int(words[p][0].split(":")[0]) for p in range(start, end + 1)}
        for surah in surahs_here:
            phrases_per_surah[surah] += 1
            ayahs = per_surah.setdefault(surah, [])
            for position in range(start, end + 1):
                key = words[position][0].split(":")
                if int(key[0]) == surah:
                    ayahs.append(int(key[1]))

    ranges = [
        SurahRange(surah=surah, **_dominant_span(ayahs), phrases=phrases_per_surah[surah])
        for surah, ayahs in sorted(per_surah.items())
        if phrases_per_surah[surah] >= MIN_PHRASES_PER_SURAH
    ]
    if not ranges:
        return None

    kept = sum(r.phrases for r in ranges)
    confidence = sum(score for _, _, score in hits) / len(hits)

    log.info(
        "detected %s from %d/%d phrases (confidence %.2f)",
        ", ".join(f"{r.surah}:{r.start_ayah}-{r.end_ayah}" for r in ranges),
        len(hits),
        len(decoded_phrases),
        confidence,
    )
    ranges = [with_opening_letters(r, lambda surah, ayah: [w[2] for w in corpus.words_for_range(surah, ayah, ayah)]) for r in _from_the_basmala(ranges, said)]
    return DetectedRange(
        ranges=ranges,
        confidence=round(confidence, 4),
        matched_phrases=min(kept, len(hits)),
        total_phrases=len(decoded_phrases),
    )
