"""Fast checks on which words `passed_by` puts back into a script.

How well the audio fits each reading is given, so it needs no audio and no model.

Run from the repo root:
    asr-service/.venv/bin/python scripts/test_passed_by.py
"""
from __future__ import annotations

import os
import sys
from types import SimpleNamespace

sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "asr-service"))

from app import passed_by  # noqa: E402
from app.passed_by import Hole, holes, readings  # noqa: E402
from app.phoneme_reading import best_match  # noqa: E402

FAILED: list[str] = []


def check(name: str, got, want) -> None:
    print(f"  {'PASS' if got == want else 'FAIL'}  {name}")
    if got != want:
        print(f"        got {got!r}, wanted {want!r}")
        FAILED.append(name)


# 18:51 after 18:43, as word numbers: «وَمَا كُنتُ» is 18-19, and was credited to «وَمَا كَانَ», 8-9.
WRONG_AYAH = [*range(0, 18), 8, 9, 20, 21, 22]

print("\nwhere words are passed by")
check("a script said straight through passes none by", holes([0, 1, 2, 3]), [])
check("nor does a repeat that carries on from where it was", holes([0, 1, 2, 1, 2, 3]), [])
check("words jumped over by a step to another ayah", holes(WRONG_AYAH), [Hole(17, 20, (18, 19))])
check("words jumped over with no step back", holes([0, 1, 4, 5]), [Hole(1, 2, (2, 3))])
check("words said later are not missing", holes([0, 1, 4, 2, 3, 4]), [])
check("text before the recording starts, or after it ends, is not a hole", holes([5, 6, 7]), [])
check("an empty script has none", holes([]), [])

print("\nwhat may have been said there")
check("in place of the step back, or after it", readings(WRONG_AYAH, Hole(17, 20, (18, 19))), [[8, 9], [18, 19], [8, 9, 18, 19]])
check("or of its last turn only", readings([0, 1, 2, 1, 2, 0, 5], Hole(2, 6, (3, 4))), [[1, 2, 0], [3, 4], [1, 2, 3, 4], [1, 2, 0, 3, 4]])
check("or where there was no step back at all", readings([0, 1, 4], Hole(1, 2, (2, 3))), [[], [2, 3]])


def put_back(script: list[int], said: list[int], *, length: float = 1.0, repeated: list[bool] | None = None):
    """`passed_by.put_back` over words a ``length`` apart, the recording holding exactly the words ``said``: each reading is as far off as it differs from them."""
    heard: list[tuple[float, float]] = []

    def misfits(options: list[list[int]], start: float, end: float) -> list[float]:
        heard.append((start, end))
        return [best_match(option, said)[0] for option in options]

    placed = [SimpleNamespace(start=i * length, end=(i + 1) * length) for i in range(len(script))]
    marks = repeated or [False] * len(script)
    return *passed_by.put_back(script, marks, lambda _: placed, lambda: SimpleNamespace(misfits=misfits)), heard


print("\nwhat is put back")
straight = list(range(23))
check("the words, in place of the other ayah's", put_back(WRONG_AYAH, straight)[0], straight)
check("and they are not a repeat", put_back(WRONG_AYAH, straight, repeated=[w in (8, 9) and i > 17 for i, w in enumerate(WRONG_AYAH)])[1], [False] * 23)
again = [0, 1, 2, 3, 2, 3, 6, 7]
check("after a real repeat, which stays one", put_back(again, [0, 1, 2, 3, 2, 3, 4, 5, 6, 7], repeated=[i in (4, 5) for i in range(8)])[:2],
      ([0, 1, 2, 3, 2, 3, 4, 5, 6, 7], [i in (4, 5) for i in range(10)]))
check("words jumped over with no step back", put_back([0, 1, 4, 5], [0, 1, 2, 3, 4, 5])[0], [0, 1, 2, 3, 4, 5])
check("two holes in one recording", put_back([0, 1, 3, 4, 6, 7], list(range(8)))[0], list(range(8)))

print("\nwhat is left as it was")
check("words the reciter did leave out", put_back([0, 1, 4, 5], [0, 1, 4, 5])[0], [0, 1, 4, 5])
check("a going back to another ayah that was recited", put_back(WRONG_AYAH, WRONG_AYAH)[0], WRONG_AYAH)
check("where nothing fits better than what is there", put_back([0, 1, 4, 5], [9])[0], [0, 1, 4, 5])
check("a stretch too long to be read", put_back([0, 1, 4, 5], [0, 1, 2, 3, 4, 5], length=30.0)[0], [0, 1, 4, 5])
check("a script with no hole is not read at all", put_back(again[:6] + [4, 5], again)[2], [])


def unavailable():
    raise RuntimeError("no model")


check("nor is anything put in without the model", passed_by.put_back([0, 1, 4, 5], [False] * 4, lambda _: [], unavailable)[0], [0, 1, 4, 5])

print()
if FAILED:
    print(f"  {len(FAILED)} FAILED: {', '.join(FAILED)}")
    sys.exit(1)
print("  all passed")
