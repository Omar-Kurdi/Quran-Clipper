"""Fast checks on which repeats `said_twice` takes out of a script.

What each stretch of audio holds is given, so it needs no audio and no model.

Run from the repo root:
    asr-service/.venv/bin/python scripts/test_said_twice.py
"""
from __future__ import annotations

import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "asr-service"))

import numpy as np  # noqa: E402

from app import said_twice  # noqa: E402
from app.said_twice import StepBack, share_heard, steps_back, without  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    print(f"  {'PASS' if got == want else 'FAIL'}  {name}")
    if got != want:
        print(f"        got {got!r}, wanted {want!r}")
        FAILED.append(name)


print("\nwhere a script goes back")
check("a script said straight through never does", steps_back([0, 1, 2, 3]), [])
check("one word again", steps_back([0, 1, 1, 2]), [StepBack(1, 2, 3)])
check("a restart that carries on ends where it reaches new words", steps_back([0, 1, 2, 1, 2, 3, 4]), [StepBack(1, 3, 5)])
check("three sayings are two steps back", steps_back([0, 0, 0, 1]), [StepBack(0, 1, 2), StepBack(1, 2, 3)])
check("going back to words the script never had is not one", steps_back([5, 6, 2, 3]), [])

print("\ntaking one out")
check(
    "the words stay once, and are no longer a repeat",
    without([0, 1, 2, 1, 2, 3], [False, False, False, True, True, False], StepBack(1, 3, 5)),
    ([0, 1, 2, 3], [False] * 4),
)
check(
    "nor are they when the first saying was the one put in",
    without([0, 1, 1, 2], [False, True, False, False], StepBack(1, 2, 3)),
    ([0, 1, 2], [False] * 3),
)
check(
    "of three, the saying left beside the first is still one",
    without([0, 0, 0, 1], [False, True, True, False], StepBack(1, 2, 3)),
    ([0, 0, 1], [False, True, False]),
)

print("\nhow much of the words was heard")
check("all of them", share_heard(list("حتي"), list("منزلحتيعد")), 1.0)
check("letters scattered through something else are not", share_heard(list("حتي"), list("حمتني")), 0.0)
check("nothing heard", share_heard(list("حتي"), []), 0.0)
check("nothing to hear", share_heard([], list("حتي")), 0.0)


def judged(script: list[int], holds, *, gain: int = 0, length: float = 1.0, turns: bool = False) -> list[int]:
    """`drop_unsaid` over words a ``length`` apart, with the audio's answers given."""
    listener = object.__new__(said_twice.Listener)  # no recording and no model: both readings are given
    listener._holds = holds
    listener._gain_from_twice = lambda *_: gain
    listener._turns_back = lambda *_: turns

    def placed(words: list[int]) -> list:
        return [SimpleNamespace(start=i * length, end=(i + 1) * length) for i in range(len(words))]

    return said_twice.drop_unsaid(script, [False] * len(script), placed, lambda: listener)[0]


print("\nwhat is kept")
cut_word = [0, 1, 2, 2, 3]  # Ya-Sin 36:39: a cut inside حَتَّىٰ, read whole on both sides of it
check("a word heard in one saying only goes", judged(cut_word, lambda w, start, end: start < 3), [0, 1, 2, 3])
check("one word heard in both stays", judged(cut_word, lambda w, start, end: True), cut_word)
check("so does one only the whole stretch holds twice", judged(cut_word, lambda *_: False, gain=1), cut_word)
check(
    "sayings too short to be read apart are not believed on that reading",
    judged(cut_word, lambda *_: True, length=0.3),
    [0, 1, 2, 3],
)
check("nor for a sound the padding let in", judged(cut_word, lambda *_: True, gain=1, length=0.3), [0, 1, 2, 3])
check("but they stay where the whole stretch holds them twice", judged(cut_word, lambda *_: False, gain=2, length=0.3), cut_word)
check("one the reciter stops and goes back for stays", judged(cut_word, lambda *_: False, turns=True, length=0.55), cut_word)
check("but not where a saying is a sliver of the word", judged(cut_word, lambda *_: False, turns=True, length=0.3), [0, 1, 2, 3])
check("sayings too long to be read are left alone", judged(cut_word, lambda *_: False, length=30.0), cut_word)
check("يسٓ put in twice over is said once", judged([0, 0, 0, 1], lambda *_: False), [0, 1])
check(
    "of three sayings of which two are real, two stay",
    # Until one is out the middle saying is a sliver nobody hears; then the two that are left are heard.
    judged([0, 0, 0, 1], lambda w, start, end, seen=[]: bool(seen.append(1)) or len(seen) > 1),
    [0, 0, 1],
)


print("\nthe turn -- 33:22's قَالُوا۟, said at the end of one phrase and the start of the next")


def turns_back(up_to: str, onward: str, *, stop: bool) -> bool:
    """`Listener._turns_back` where the recitation up to the turn and after it reads as given."""
    sound = np.random.default_rng(0).normal(0, 0.1, 10 * said_twice.SAMPLE_RATE)
    if stop:
        sound[int(4.9 * said_twice.SAMPLE_RATE) : int(5.1 * said_twice.SAMPLE_RATE)] *= 0.01
    listener = said_twice.Listener(sound, [], ["قلو"], None, None)
    listener._sounds = lambda words: []
    listener._read = lambda start, end: (list(up_to if start < 4 else onward), [])
    return listener._turns_back([0], (4.0, 5.0, 6.0))


check("heard on both sides of a stop, it is said twice", turns_back("لحزبقلو", "قلوهذموعدن", stop=True), True)
check("with no stop between, it is one word cut in two", turns_back("لحزبقلو", "قلوهذموعدن", stop=False), False)
check("heard before the stop and not after, it is said once", turns_back("لحزبقلو", "هذموعدن", stop=True), False)
check("nor does the word said earlier on count as said up to the turn", turns_back("قلوهذموعدن", "قلوهذموعدن", stop=True), False)


def no_model():
    raise RuntimeError("no model")


check("without the phoneme model nothing is taken out", said_twice.drop_unsaid(cut_word, [False] * 5, None, no_model)[0], cut_word)

print(f"\n{'FAILED: ' + ', '.join(FAILED) if FAILED else 'all checks passed'}")
sys.exit(1 if FAILED else 0)
