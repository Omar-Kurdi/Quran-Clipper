"""Were words the script has twice said twice? Each step back is put to the audio before anything is timed on it.

Two stages can write a repeat nobody recited. The phrase read-out cuts the
recording at its quiet points, and where a cut lands inside a word -- the long
ā of حَتَّىٰ -- both windows read that word whole, so it is scripted at the end
of one and again at the start of the next. And `_fill_gaps_with_repeats` can
hear the edge of a word already placed and put the word back beside itself: the
held يسٓ of 36:1 went on screen three times. A clip has few of either; a whole
surah had about twenty an hour, most of them one word (measured 2027-01-01 on
21 surah recordings, 5.8 hours).

The joined stretch cannot be asked on its own. Said twice within one window, a
phrase is usually written once by both models, so a reading of the whole would
throw real repeats away. Each saying is read by itself instead, and a repeat is
kept when either model hears the words in both, when the whole stretch, read by
the phoneme model, fits the words said twice better than once, or when the
reciter stops there, having just said the words, and begins with them again.
Each of the three catches some the others return nothing for. Anything that
cannot be judged is kept: only what was heard may take a repeat out.

Length is never evidence. A repeat of one word is as real as one of ten.
"""

from __future__ import annotations

import difflib
import logging
from collections.abc import Callable
from dataclasses import dataclass

import numpy as np

from . import phoneme_reading
from .audio import SAMPLE_RATE

log = logging.getLogger("asr-service")

#: How much of the repeated words, in letters or sounds, a saying must be heard
#: to hold. Real repeats the models read badly reach about this (16:49's
#: وَٱلْمَلَـٰٓئِكَةُ, 0.50); a word cut in two leaves one side near nothing.
MIN_SAYING_HEARD = 0.5

#: Read either side of a saying, for the sounds the alignment clips.
SAYING_PAD_SEC = 0.15

#: A saying placed in less time than this cannot be read by itself: padded, both
#: windows hold the same one word.
MIN_SAYING_SEC = 0.6

#: Nor in less than this with the recitation around it. The shortest real one in
#: the ground truth is 33:22's قَالُوا۟, 0.55s.
MIN_TURN_SAYING_SEC = 0.5

#: How many sounds better twice has to fit than once, for sayings that short: the
#: padding lets in a neighbour's sound or two, and one of those is a gain of one
#: (رَبِّى, 36:27). Longer ones need only fit better: 14:22's مِّن سُلْطَـٰنٍ إِلَّآ,
#: gone back over from وَمَا كَانَ لِىَ, does by one.
MIN_SHORT_GAIN = 2

#: Read on the far side of a saying when it is read with the recitation around it,
#: and left out at the turn, so neither side is given the other's sounds.
CONTEXT_SEC = 4.0
TURN_SEC = 0.1

#: With that much around them the words read well where they are there, and half of
#: a word cut in two can still be guessed whole, so more of them has to be heard.
MIN_TURN_HEARD = 0.75

#: And the reciter has to have stopped: how far below the recitation around it, in
#: dB, the sound falls within `STOP_SEC` of the turn. Real repeats fall 16 or more
#: on whole surahs; a cut inside حَتَّىٰ or ٱلسَّبِيلَ falls 3 to 8.
STOP_DB = 10.0
STOP_SEC = 0.35

#: How far in from the turn the words are looked for, as a multiple of their own length.
CONTEXT_REACH = 1.5

#: A longer saying than this is not judged: the models drop words over long stretches.
MAX_SAYING_SEC = 20.0

#: Taking a repeat out moves the words around it, so the rest are looked at again, at most this often.
MAX_PASSES = 3


@dataclass(frozen=True)
class StepBack:
    """Words said again: ``script[again:stop]`` goes back to what ``script[first:again]`` began with."""

    first: int
    again: int
    stop: int


def steps_back(script: list[int]) -> list[StepBack]:
    """Every place the script goes back over words it already has just before, with where the going back ends."""
    found = []
    for again in range(1, len(script)):
        reached = script[again - 1]
        if script[again] > reached:
            continue
        first = next((i for i in range(again - 1, -1, -1) if script[i] == script[again]), None)
        if first is None:
            continue  # words recited before the recording starts, or never: nothing to compare
        stop = again + 1
        while stop < len(script) and script[stop - 1] < script[stop] <= reached:
            stop += 1
        found.append(StepBack(first, again, stop))
    return found


def without(script: list[int], repeated: list[bool], step: StepBack) -> tuple[list[int], list[bool]]:
    """The script with the second saying taken out; the one left is a repeat only if both were marked so."""
    marks = {word: mark for word, mark in zip(script[step.again : step.stop], repeated[step.again : step.stop])}
    kept = [mark and marks.get(word, True) for word, mark in zip(script[step.first : step.again], repeated[step.first : step.again])]
    return (
        script[: step.again] + script[step.stop :],
        repeated[: step.first] + kept + repeated[step.stop :],
    )


def share_heard(wanted: list, heard: list) -> float:
    """How much of ``wanted`` is in ``heard``, in order. One symbol alone says nothing unless it is all there is to hear."""
    if not wanted:
        return 0.0
    blocks = difflib.SequenceMatcher(None, wanted, heard, autojunk=False).get_matching_blocks()
    return sum(block.size for block in blocks if block.size > 1 or len(wanted) < 3) / len(wanted)


def _loudness(clip: np.ndarray) -> np.ndarray:
    """How loud a clip is, in dB, over each 50 ms of it, a hundredth of a second apart."""
    width = SAMPLE_RATE // 20
    power = np.convolve(clip**2, np.ones(width) / width, "valid")[:: SAMPLE_RATE // 100]
    return 10 * np.log10(power + 1e-12)


def drop_unsaid(script: list[int], repeated: list[bool], place: Callable, listen: Callable) -> tuple[list[int], list[bool]]:
    """``script`` and ``repeated`` without the repeats the audio does not hold.

    ``place(script)`` times each of the script's words, and ``listen()`` gives
    the `Listener` for the recording, asked for only when there is a repeat.
    """
    if not steps_back(script):
        return script, repeated
    try:
        listener = listen()
    except Exception as exc:  # noqa: BLE001 -- without the phoneme model there is too little to go on, so nothing is taken out
        log.warning("repeats not checked: %s", exc)
        return script, repeated
    for _ in range(MAX_PASSES):
        unsaid = _unsaid(listener, script, place(script))
        if not unsaid:
            break
        script, repeated = _without_all(script, repeated, unsaid)
    return script, repeated


def _without_all(script: list[int], repeated: list[bool], steps: list[StepBack]) -> tuple[list[int], list[bool]]:
    """`without` for each of ``steps``, last first so the places of the earlier ones still hold."""
    for step in reversed(steps):
        script, repeated = without(script, repeated, step)
    return script, repeated


def _unsaid(listener: Listener, script: list[int], aligned: list) -> list[StepBack]:
    """The repeats to take out this time round, in order: of ones that share a saying, only the first."""
    unsaid: list[StepBack] = []
    for step in steps_back(script):
        if unsaid and step.first < unsaid[-1].stop:
            continue  # said three times: taking one out may leave the other two right
        times = (aligned[step.first].start, aligned[step.again].start, aligned[step.stop - 1].end)
        if listener.said_twice(script[step.first : step.again], script[step.again : step.stop], times):
            continue
        log.info("repeat at %.1fs was not heard twice: words %s", times[1], script[step.again : step.stop])
        unsaid.append(step)
    return unsaid


class Listener:
    """Reads stretches of one recording with both models.

    ``model`` is the phoneme model, and ``letters_heard`` reads a clip with the
    aligner's own, spelled as ``spelled`` has each word of the text.
    """

    def __init__(self, pcm: np.ndarray, ref_words: list[tuple[str, int, str]], spelled: list[str], model, letters_heard: Callable):
        self.pcm = pcm
        self.ref_words = ref_words
        self.letters_heard = letters_heard
        self.spelled = spelled
        self.model = model

    def said_twice(self, before: list[int], again: list[int], times: tuple[float, float, float]) -> bool:
        """Whether ``again``, placed from ``times[1]``, is a second saying of what ``before`` began with."""
        start, back, end = times
        sayings = ((start, back), (back, end))
        if max(b - a for a, b in sayings) > MAX_SAYING_SEC:
            return True
        shortest = min(b - a for a, b in sayings)
        if shortest >= MIN_SAYING_SEC and all(self._holds(again, *saying) for saying in sayings):
            return True
        if self._gain_from_twice(before, again, start, end) >= (1 if shortest >= MIN_SAYING_SEC else MIN_SHORT_GAIN):
            return True
        return shortest >= MIN_TURN_SAYING_SEC and self._turns_back(again, times)

    def _holds(self, words: list[int], start: float, end: float) -> bool:
        letters, sounds = self._read(start - SAYING_PAD_SEC, end + SAYING_PAD_SEC)
        return max(share_heard(self._letters(words), letters), share_heard(self._sounds(words), sounds)) >= MIN_SAYING_HEARD

    def _turns_back(self, words: list[int], times: tuple[float, float, float]) -> bool:
        """Whether the recitation up to the turn ends with ``words`` and, from there, begins with them.

        A word or two cut out of running speech often reads as nothing: 59:23's
        هُوَ ٱللَّهُ, said alone and then again with the ayah, is heard only so.
        """
        start, back, end = times
        if not self._stops_at(back, start - CONTEXT_SEC, end + CONTEXT_SEC):
            return False
        up_to = self._read(start - CONTEXT_SEC, back - TURN_SEC)
        onward = self._read(back + TURN_SEC, end + CONTEXT_SEC)
        wanted = (self._letters(words), self._sounds(words))
        reach = [int(len(symbols) * CONTEXT_REACH) + 1 for symbols in wanted]
        ends = max(share_heard(w, heard[-n:]) for w, heard, n in zip(wanted, up_to, reach))
        begins = max(share_heard(w, heard[:n]) for w, heard, n in zip(wanted, onward, reach))
        return min(ends, begins) >= MIN_TURN_HEARD

    def _stops_at(self, turn: float, start: float, end: float) -> bool:
        """Whether the sound drops away beside the turn, against how loud that stretch of recitation is."""
        quietest = _loudness(self._clip(turn - STOP_SEC, turn + STOP_SEC)).min()
        return quietest <= np.percentile(_loudness(self._clip(start, end)), 90) - STOP_DB

    def _gain_from_twice(self, before: list[int], again: list[int], start: float, end: float) -> float:
        """How many sounds fewer the whole stretch is off by with the words said twice than once."""
        once, twice = self._sounds(before), self._sounds(before + again)
        heard = self._heard(self._clip(start - SAYING_PAD_SEC, end + SAYING_PAD_SEC))
        if not once or not heard:
            return 0.0
        return phoneme_reading.misfit(heard, once) - phoneme_reading.misfit(heard, twice)

    def _read(self, start: float, end: float) -> tuple[list[str], list[int]]:
        """That stretch as each model reads it: its letters and its sounds."""
        clip = self._clip(start, end)
        return list(self.letters_heard(clip)), self._heard(clip)

    def _clip(self, start: float, end: float) -> np.ndarray:
        """That stretch of the recording, with silence round it where it is short of what the models take."""
        clip = self.pcm[int(max(0.0, start) * SAMPLE_RATE) : int(max(0.0, end) * SAMPLE_RATE)]
        short = SAMPLE_RATE // 2 - len(clip)
        return np.pad(clip, short // 2 + 1) if short > 0 else clip

    def _heard(self, clip: np.ndarray) -> list[int]:
        return phoneme_reading.heard_symbols(self.model.emission(clip)[0].numpy(), self.model.blank)

    def _letters(self, words: list[int]) -> list[str]:
        return list("".join(self.spelled[word] for word in words))

    def _sounds(self, words: list[int]) -> list[int]:
        return phoneme_reading._symbols(self.model, words, self.ref_words)

    def misfits(self, scripts: list[list[int]], start: float, end: float) -> list[float]:
        """How many sounds that stretch of the recording is off by from each of ``scripts``, read once."""
        heard = self._heard(self._clip(start, end))
        return [phoneme_reading.misfit(heard, self._sounds(words)) for words in scripts]
