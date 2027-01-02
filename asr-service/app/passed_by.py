"""Words the script passes by, put back where the audio has them.

The phrase read-out cuts the recording at its quiet points, and a cut beside a
few words in the middle of a phrase leaves a window too short to be placed by
what it says. Where another ayah has nearly the same words, they are credited to
that one: 18:51's «وَمَا كُنتُ», read by itself, went to 18:43's «وَمَا كَانَ», and
16:111's «كُلُّ نَفْسٍ» to 16:89's «فِى كُلِّ». Nobody recited the earlier ayah there.
What gives it away is the hole: the reading goes back, and then carries on from
past words it never said.

So each hole between two words of the script is put to the audio. The stretch is
read once, and the script as it stands is compared with the words of the hole
said in it -- in place of what the reading went back to, or after it, since a
real repeat can be followed by words the read-out lost. The words go back only
where the recording fits them better, so a reciter who did leave them out is
still believed.

Where nothing was passed by, nothing is read and the script is returned as it is.
"""

from __future__ import annotations

import logging
from collections.abc import Callable
from dataclasses import dataclass

from .said_twice import SAYING_PAD_SEC, Listener

log = logging.getLogger("asr-service")

#: Words read with a hole on either side of it, so the edges of the stretch are heard as the words they are.
CONTEXT_WORDS = 3

#: A longer stretch than this is not judged: the models drop words over long ones.
MAX_STRETCH_SEC = 40.0


@dataclass(frozen=True)
class Hole:
    """``words`` of the text are nowhere in the script, which reaches the word before them at ``left``
    and goes past them at ``right``; whatever lies between the two went back."""

    left: int
    right: int
    words: tuple[int, ...]


def holes(script: list[int]) -> list[Hole]:
    """Every place the script goes on past words it never has."""
    said = set(script)
    found = []
    reached, left = script[0] if script else 0, 0
    for i, word in enumerate(script):
        if word <= reached:
            continue
        words = tuple(w for w in range(reached + 1, word) if w not in said)
        if words and len(words) == word - reached - 1:
            found.append(Hole(left, i, words))
        reached, left = word, i
    return found


def readings(script: list[int], hole: Hole) -> list[list[int]]:
    """What may have been said between the two sides of a hole: what the script has, then each with the words in it.

    The words may stand in place of everything the reading went back to, of its
    later turns only, or of none of it.
    """
    between = script[hole.left + 1 : hole.right]
    turns = [i for i, word in enumerate(between) if i == 0 or word <= between[i - 1]] + [len(between)]
    return [between] + [between[:turn] + list(hole.words) for turn in dict.fromkeys(turns)]


def put_back(script: list[int], repeated: list[bool], place: Callable, listen: Callable) -> tuple[list[int], list[bool]]:
    """``script`` and ``repeated`` with the words of each hole the audio holds.

    ``place(script)`` times each of the script's words, and ``listen()`` gives
    the `Listener` for the recording, asked for only when there is a hole.
    """
    found = holes(script)
    if not found:
        return script, repeated
    try:
        listener = listen()
    except Exception as exc:  # noqa: BLE001 -- without the phoneme model there is too little to go on, so nothing is put in
        log.warning("words passed by not checked: %s", exc)
        return script, repeated
    aligned = place(script)
    for hole in reversed(found):  # last first, so the places of the earlier ones still hold
        said = _best_reading(listener, script, aligned, hole)
        was = script[hole.left + 1 : hole.right]
        if said == was:
            continue
        log.info("words passed by at %.1fs: read as %s, not %s", aligned[hole.left].end, said, was)
        kept = len(said) - len(hole.words)
        marks = repeated[hole.left + 1 : hole.left + 1 + kept] + [False] * len(hole.words)
        script = script[: hole.left + 1] + said + script[hole.right :]
        repeated = repeated[: hole.left + 1] + marks + repeated[hole.right :]
    return script, repeated


def _best_reading(listener: Listener, script: list[int], aligned: list, hole: Hole) -> list[int]:
    """Whichever of a hole's `readings` the recording fits best; what the script has, where none is better."""
    first = max(0, hole.left + 1 - CONTEXT_WORDS)
    last = min(len(script), hole.right + CONTEXT_WORDS)
    start, end = aligned[first].start, aligned[last - 1].end
    options = readings(script, hole)
    if end - start > MAX_STRETCH_SEC:
        return options[0]
    before, after = script[first : hole.left + 1], script[hole.right : last]
    off = listener.misfits([before + option + after for option in options], start - SAYING_PAD_SEC, end + SAYING_PAD_SEC)
    return options[min(range(len(options)), key=lambda i: off[i])]
