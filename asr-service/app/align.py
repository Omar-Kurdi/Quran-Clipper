"""CTC forced alignment of *known* Quran text against recitation audio.

Nothing here decodes in order to decide *timing*. The caller supplies the
Uthmani text, that text becomes a fixed CTC target sequence, and the model only
chooses when each character was spoken.

Three failure modes of the free-decode pipeline are therefore structurally
impossible rather than merely mitigated:

* a word cannot be dropped -- every reference word is in the target sequence,
  so the Viterbi path must assign it frames;
* a word cannot be garbled -- the output tokens *are* the Quran text, so the
  malformed-token artifact seen with NeMo's CTC branch (`يُؤْمِنُونَ`) has no way
  to occur;
* a word cannot be placed out of order -- the path is monotonic.

Because the search space is one fixed sequence rather than every possible
sequence, acoustic model quality matters far less here than for free decoding.
A model whose free decode of a clip was unreadable still placed all 53 words of
that clip correctly under forced alignment -- see docs/ALIGNMENT.md.

Reading the audio back still happens, and still decides two things nothing else
can: which passage this is, and where the reciter went back on themselves. What
it no longer decides is *when* anything was said. That separation is load-
bearing rather than tidy. When timing came from the read-out too, a phrase
boundary landing inside `رِزْقًا` left a one-letter tail, the tail matched a word
eight ayahs away exactly, 34 correctly-decoded phrases were then discarded for
being "behind" it, and 139 seconds of recitation collapsed into one caption
holding a single word -- at a reported confidence of 1.00. `carries_position`
and the state keying in `assign_phrase_ranges_by_decode` are what stop that;
`align_recitation` documents the order.
"""

from __future__ import annotations

import difflib
import logging
import os
import re
import statistics
from collections import Counter
from collections.abc import Callable
from dataclasses import asdict, dataclass, field
from functools import lru_cache

import numpy as np

from .audio import SAMPLE_RATE

log = logging.getLogger(__name__)

# Long audio cannot be chunked the way a decode can: the Viterbi path is global
# over the whole sequence. So emissions are computed in overlapping windows and
# stitched at the *emission* level, then aligned in one pass.
EMISSION_WINDOW_SEC = 30.0
EMISSION_OVERLAP_SEC = 4.0

#: How much memory one forced-alignment pass may ask for before it is refused.
#: See `alignment_bytes` for what is being counted and how it was measured. The
#: default leaves room for the model (about 2.2 GB resident) on an 8 GB machine
#: while allowing roughly a 45-minute recitation.
MAX_ALIGN_MEMORY_GB = float(os.getenv("ALIGN_MAX_MEMORY_GB", "2.0"))

#: Seconds of audio per CTC frame. Only ever used to turn a frame count back
#: into "about N minutes" for an error message -- the alignment itself measures
#: this from the emission it actually got.
_SEC_PER_FRAME = 0.0784


class AlignError(RuntimeError):
    pass


@dataclass
class AlignedWord:
    """One reference word, with the time span the aligner assigned it."""

    text: str
    verse_key: str
    word_index: int
    start: float
    end: float
    score: float
    #: True when this word is a second (or later) utterance inserted by repeat
    #: detection rather than part of the linear reference.
    is_repeat: bool = False
    #: The recogniser, reading this word's caption again, did not hear it as
    #: written: the reciter said something else, or nothing -- see `_mark_unheard`.
    unheard: bool = False

    def to_dict(self) -> dict:
        return asdict(self)


#: Quran-specific FastConformer. Its CTC head gives much sharper emissions on
#: recitation than a general Arabic model, which matters enormously for
#: *choosing between* competing word ranges during segmentation (far more than
#: it does for merely placing known text in order).
DEFAULT_NEMO_ALIGN_MODEL = "Muno459/fastconformer-quran"

#: The upload of that model this aligner is measured against (`./gauge.sh`).
#: Loaded by name alone, every restart with a connection fetched whatever had
#: been pushed since -- so a new upload could change every caption without
#: anyone choosing it or measuring it. `scripts/check_model.py` says when the
#: Hub has a newer one; `ASR_ALIGN_MODEL_REVISION` tries it without a code
#: change, and this moves only once `./gauge.sh` agrees.
DEFAULT_NEMO_ALIGN_REVISION = "bfe02087bc4f488e37884a0ac012190e79ac6d71"


def default_model_revision() -> str:
    """Which upload of the default model to load: the pinned one, unless a trial asks for another."""
    return (os.getenv("ASR_ALIGN_MODEL_REVISION") or "").strip() or DEFAULT_NEMO_ALIGN_REVISION


def probe_backend_error() -> str | None:
    """Import-check NeMo, returning the failure reason or None.

    **Diagnostic only.** The answer is only ever reported, so a broken install
    surfaces at startup (and in `/health`) instead of as a 400 the first time
    someone uploads a file.

    Only the import is exercised, not the model weights -- the failure this
    catches (a protobuf/onnx mismatch from running under the wrong interpreter)
    happens at import time, and loading weights here would cost a download.
    """
    try:
        import nemo.collections.asr  # noqa: F401
    except Exception as exc:
        return f"{type(exc).__name__}: {exc}"
    return None


def gated_model_needs_login() -> bool:
    """Whether the default align model is gated and no HF credential is stored.

    Reported as a warning, never as a backend failure: the weights may already
    be in the local cache from an earlier authenticated run, in which case this
    setup works fine. A false alarm that costs a line of log is acceptable; a
    false alarm that greys the provider out in the studio would not be.
    """
    if align_model_name() != DEFAULT_NEMO_ALIGN_MODEL:
        return False
    try:
        from huggingface_hub import get_token

        return not get_token()
    except Exception:
        return False


def align_model_name() -> str:
    explicit = (os.getenv("ASR_ALIGN_MODEL") or "").strip()
    if explicit:
        return explicit
    return DEFAULT_NEMO_ALIGN_MODEL


def _device() -> str:
    import torch

    configured = (os.getenv("ASR_DEVICE") or "auto").strip().lower()
    if configured != "auto":
        return configured
    return "cuda" if torch.cuda.is_available() else "cpu"


# ---------------------------------------------------------------------------
# Uthmani -> model vocabulary
# ---------------------------------------------------------------------------

# Harakat, tanwin, superscript alef, Quranic annotation marks (waqf signs,
# sajda marks, the small high rounded zero over silent letters) and tatweel.
# The acoustic model was trained on undiacritised Arabic, so the reference has
# to be reduced to the same skeleton before it can be a target sequence.
_DIACRITICS = re.compile(r"[ً-ْٓ-ٰٕۖ-ۭـ]")


def normalize_for_vocab(word: str) -> str:
    """Reduce one Uthmani word to bare consonants in the model's vocabulary."""
    text = _DIACRITICS.sub("", word)
    text = re.sub(r"[آأإٱ]", "ا", text)  # آ أ إ ٱ -> ا
    text = text.replace("ى", "ي")  # ى -> ي
    return re.sub(r"[^ء-ي]", "", text)


#: Uthmani orthography the NeMo tokenizer has no piece for. Its SentencePiece
#: vocab was built on ordinary Arabic: alef wasla comes back as <unk>, which
#: would align to noise. Plain text round-trips through it exactly.
_QURANIC_MARKS = re.compile(r"[ۖ-ۭ]")
#: A word's opening يَـٰ -- every one in the mushaf is the vocative يَا -- with the
#: maddah and the tatweel-and-fatha the next letter may carry (يَـٰٓـَٔادَمُ).
_VOCATIVE = re.compile(r"^يَـٰٓ?(?:ـَ)?")


def normalize_for_nemo(word: str) -> str:
    """Convert one Uthmani word to the diacritized Arabic the NeMo tokenizer expects.

    **Harakat are kept.** This checkpoint was trained on fully vocalised
    recitation text and its greedy decode emits diacritics, so stripping them
    -- correct for the undiacritized character model -- builds a target the
    model never wants to emit. Forced alignment still returns a monotonic path
    in that case, so the word times look plausible while every confidence
    collapses to ~0; the alignment is being forced through tokens with almost
    no posterior mass.

    What does have to go is Uthmani-only orthography with no SentencePiece
    piece behind it: alef wasla (which decodes to <unk>), tatweel, superscript
    alef, and the waqf/sajda annotation marks.
    """
    # The vocative: the mushaf writes يَـٰٓأَيُّهَا, the model hears and writes يَا أَيُّهَا.
    # Without its alif the model had nowhere to put the يَ, and 74:1 began 18 s early.
    text = _VOCATIVE.sub("يَا", word)
    text = text.replace("ٱ", "ا")  # alef wasla -> plain alef
    text = _QURANIC_MARKS.sub("", text)  # waqf/sajda marks, small high letters
    # Tatweel, superscript alef, and maddah-above. The maddah matters: Uthmani
    # puts it on words like اقْتُلُوٓا۟ and فِىٓ, and leaving it in makes the
    # whole word unmappable, which drops it from the alignment target.
    text = text.replace("ـ", "").replace("ٰ", "").replace("ٓ", "")
    # Uthmani writes the long a of e.g. ٱلْـَٔاخِرَ as hamza-above + alef; the
    # tokenizer only knows the composed form.
    text = text.replace("ٔا", "آ").replace("ٔ", "")
    return re.sub(r"\s+", "", text)


@lru_cache(maxsize=1)
def _load_nemo_aligner():
    try:
        import nemo.collections.asr as nemo_asr
    # Deliberately not just ImportError. NeMo drags in onnx, protobuf, hydra and
    # pytorch-lightning, and a mismatched pair among those raises whatever that
    # library felt like -- a protobuf gencode/runtime skew raises
    # `google.protobuf.runtime_version.VersionError`, a plain Exception, which
    # escaped a narrower clause and surfaced as a 500 with a raw traceback
    # instead of the actionable message right here.
    except Exception as exc:  # pragma: no cover - optional heavy dep
        raise AlignError(
            f"The nemo align backend could not be loaded ({type(exc).__name__}: {exc}). "
            "By far the most common cause is starting this service outside its virtualenv, which "
            "picks up a system Python whose onnx/protobuf versions disagree -- run "
            "`cd asr-service && source .venv/bin/activate` first, or call `.venv/bin/uvicorn` "
            "directly. If nemo genuinely isn't installed, `pip install nemo_toolkit[asr]`."
        ) from exc

    from huggingface_hub import hf_hub_download

    name = align_model_name()
    log.info("loading nemo forced-alignment model=%s device=%s", name, _device())

    if name == DEFAULT_NEMO_ALIGN_MODEL:
        # The default checkpoint is a gated repo: an unauthenticated fetch 401s.
        # That is a Hugging Face access decision, not a broken install, and the
        # raw HfHubHTTPError says nothing about how to get past it -- so name the
        # three steps here rather than leave someone reading a stack trace.
        try:
            path = hf_hub_download(
                repo_id=name, filename="nemo/fastconformer-quran.nemo", revision=default_model_revision()
            )
        except Exception as exc:
            raise AlignError(
                f"Could not download {name} ({type(exc).__name__}: {exc}). This model is "
                "gated, so it needs a Hugging Face account that has accepted its terms: "
                f"1) accept them while logged in at https://huggingface.co/{name}, "
                "2) create a read token at https://huggingface.co/settings/tokens, "
                "3) run `hf auth login` (`huggingface-cli login` on huggingface_hub < 1.0) "
                "in this service's virtualenv."
            ) from exc
        model = nemo_asr.models.ASRModel.restore_from(restore_path=path, map_location=_device())
    else:
        model = nemo_asr.models.ASRModel.from_pretrained(model_name=name, map_location=_device())

    model.eval()
    if not hasattr(model, "ctc_decoder"):
        raise AlignError(
            f"{name} has no CTC head. Forced alignment needs frame-synchronous CTC emissions; "
            "an RNNT-only checkpoint cannot be used here."
        )
    # Hybrid RNNT/CTC BPE models put blank last: num_classes_with_blank - 1,
    # which equals vocab_size. This is NOT 0 the way a character CTC model's is.
    blank_id = model.ctc_decoder.num_classes_with_blank - 1
    log.info("nemo aligner ready: vocab=%d blank=%d", model.tokenizer.vocab_size, blank_id)
    return model, blank_id


def _blank_id() -> int:
    return _load_nemo_aligner()[1]


def _build_targets_nemo(ref_words: list[tuple[str, int, str]]) -> tuple[list[int], list[int], set[str]]:
    """Tokenize each reference word separately so every target token keeps a word index.

    Word-at-a-time rather than whole-string keeps the map exact; SentencePiece
    marks a word start with U+2581 anyway, so the boundary information a
    separator token would carry is already in the pieces.
    """
    model, _ = _load_nemo_aligner()
    tokenizer = model.tokenizer

    target_ids: list[int] = []
    target_to_word: list[int] = []
    missing: set[str] = set()

    for word_idx, (_, _, uthmani) in enumerate(ref_words):
        normalized = normalize_for_nemo(uthmani)
        if not normalized:
            continue
        ids = tokenizer.text_to_ids(normalized)
        if not ids or any(i == 0 for i in ids):  # 0 is <unk> in this vocab
            missing.add(normalized)
            ids = [i for i in ids if i != 0]
        for token_id in ids:
            target_ids.append(token_id)
            target_to_word.append(word_idx)

    return target_ids, target_to_word, missing


def reference_words(reference: str) -> list[tuple[str, int, str]]:
    """`/align`'s ``reference`` -- one ayah a line, ``surah:ayah<TAB>word word`` -- as reference words."""
    ref_words: list[tuple[str, int, str]] = []
    for line in reference.splitlines():
        verse_key, tab, text = line.strip().partition("\t")
        if tab:
            ref_words.extend(_ayah_words(verse_key.strip(), text))
    return ref_words


def _ayah_words(verse_key: str, text: str) -> list[tuple[str, int, str]]:
    words: list[tuple[str, int, str]] = []
    for token in text.split():
        # Uthmani orthography puts waqf/sajda marks in their own token, and
        # some words carry one after an internal space. They aren't recited
        # words and normalize to nothing, so they can't be aligned -- glue
        # them onto the previous word's display text instead of letting
        # them become reference words that no frame can ever match.
        if normalize_for_vocab(token):
            words.append((verse_key, len(words), token))
        elif words:
            key, position, previous = words[-1]
            words[-1] = (key, position, f"{previous} {token}")
    return words


def build_targets(ref_words: list[tuple[str, int, str]]) -> tuple[list[int], list[int], set[str]]:
    """Turn reference words into a CTC target sequence.

    Returns ``(target_ids, target_to_word, missing_chars)`` where
    ``target_to_word[i]`` is the index into ``ref_words`` that target token
    ``i`` belongs to (``-1`` for the word separator). That map is what lets
    frame times be attributed back to display words.
    """
    return _build_targets_nemo(ref_words)


# ---------------------------------------------------------------------------
# Emissions
# ---------------------------------------------------------------------------


def compute_emission(pcm: np.ndarray):
    """Log-probs over the whole clip, stitching overlapping windows if needed."""
    import torch

    model, _ = _load_nemo_aligner()
    device = _device()

    def emit(chunk: np.ndarray):
        wav = torch.from_numpy(np.ascontiguousarray(chunk)).float().unsqueeze(0).to(device)
        length = torch.tensor([wav.shape[1]], device=device)
        with torch.inference_mode():
            processed, processed_len = model.preprocessor(input_signal=wav, length=length)
            encoded, _ = model.encoder(audio_signal=processed, length=processed_len)
            # The CTC head, not the RNNT branch: forced alignment needs one
            # output per fixed time frame, which is what CTC gives.
            log_probs = model.ctc_decoder(encoder_output=encoded)
        return log_probs.float()

    window = int(EMISSION_WINDOW_SEC * SAMPLE_RATE)
    if len(pcm) <= window:
        return emit(pcm)

    overlap = int(EMISSION_OVERLAP_SEC * SAMPLE_RATE)
    hop = window - overlap
    pieces = []

    for start in range(0, len(pcm), hop):
        end = min(start + window, len(pcm))
        chunk = pcm[start:end]
        if len(chunk) < SAMPLE_RATE // 2:  # trailing sliver, already covered
            break

        emission = emit(chunk)
        frames = emission.shape[1]
        ratio = frames / len(chunk)

        # Drop half the overlap from each inner edge so every audio sample is
        # represented exactly once, by whichever window saw it with the most
        # surrounding context.
        keep_start = 0 if start == 0 else int((overlap / 2) * ratio)
        keep_end = frames if end >= len(pcm) else frames - int((overlap / 2) * ratio)
        pieces.append(emission[:, keep_start:keep_end, :])

        if end >= len(pcm):
            break

    stitched = torch.cat(pieces, dim=1)
    log.info("stitched %d emission window(s) into %d frames", len(pieces), stitched.shape[1])
    return stitched


# ---------------------------------------------------------------------------
# Forced alignment
# ---------------------------------------------------------------------------


def required_frames(target_ids: list[int]) -> int:
    """Minimum CTC frames a target sequence can possibly occupy.

    One frame per token, plus one for each pair of identical adjacent tokens --
    CTC has to emit a blank between them or they collapse into one. Arabic hits
    this constantly (the doubled lam of ٱللَّه), so the naive `len(targets)`
    bound is not enough.
    """
    doubles = sum(1 for i in range(1, len(target_ids)) if target_ids[i] == target_ids[i - 1])
    return len(target_ids) + doubles


def alignment_bytes(frames: int, tokens: int, vocab: int) -> int:
    """What one forced-alignment pass will allocate, in bytes.

    The Viterbi trellis is the term that matters. It is `frames x (2*tokens+1)`
    -- one cell per (time, CTC state) pair, a byte each -- so it grows with the
    *square* of the recording: a longer clip has both more frames and more text
    to place in them. The emission on top is only `frames x vocab x 4`.

    Measured against peak RSS on this machine (vocab 1025, 12.75 frames/sec):

        20 min   15306 frames   10500 tokens   before headroom 366 MB   measured  373 MB
        40 min   30612 frames   21000 tokens   before headroom 1346 MB  measured 1353 MB

    What this function *returns* is those figures plus `HEADROOM`, so 403 MB
    and 1481 MB respectively.

    Those two terms account for the cost to within 2%, but they land just under
    it -- there is a few MB of allocator slop and output tensors on top that
    does not scale with the clip. `HEADROOM` covers that, because a budget
    check is only useful if being wrong means refusing slightly too early
    rather than being killed slightly too late.
    """
    HEADROOM = 1.1
    trellis = frames * (2 * tokens + 1)
    emission = frames * vocab * 4
    return int((trellis + emission) * HEADROOM)


def _align_path(emission, target_ids: list[int]):
    """Run Viterbi forced alignment. Returns (per-frame token ids, per-frame log-probs, total)."""
    import torch
    import torchaudio.functional as AF

    blank_id = _blank_id()
    if not target_ids:
        raise AlignError("Empty target sequence -- no reference text to align.")
    needed = required_frames(target_ids)
    if needed > emission.shape[1]:
        raise AlignError(
            f"Reference text needs at least {needed} CTC frames but the audio only has "
            f"{emission.shape[1]} ({emission.shape[1] * 0.02:.1f}s). Too much text for this audio."
        )

    # Refuse a pass that would not fit, rather than being killed part-way
    # through it. A 14-minute recitation costs about 180 MB here and takes 32
    # seconds; because the cost is quadratic, an hour costs roughly 3 GB, and
    # what an over-long upload produced was the process dying with no message
    # at all. Saying the number, and what to do about it, is worth far more
    # than the few hundred microseconds this multiplication takes.
    frames = emission.shape[1]
    needed_bytes = alignment_bytes(frames, len(target_ids), emission.shape[2])
    budget = MAX_ALIGN_MEMORY_GB * 1024**3
    if needed_bytes > budget:
        seconds = frames * _SEC_PER_FRAME
        raise AlignError(
            f"This recording is too long to align in one pass: {seconds / 60:.0f} minutes of audio "
            f"against {len(target_ids)} text tokens needs about {needed_bytes / 1024**3:.1f} GB, and the "
            f"budget is {MAX_ALIGN_MEMORY_GB:.1f} GB. Alignment cost grows with the square of the "
            "recording, so splitting it in half costs about a quarter as much each. Split the audio, "
            "or raise ALIGN_MAX_MEMORY_GB if this machine has the memory to spare."
        )
    if needed_bytes > budget / 4:
        log.info(
            "long alignment: %d frames x %d tokens, about %.2f GB",
            frames,
            len(target_ids),
            needed_bytes / 1024**3,
        )

    targets = torch.tensor([target_ids], dtype=torch.int32, device=emission.device)
    path, scores = AF.forced_align(emission, targets, blank=blank_id)
    return path[0].cpu().numpy(), scores[0].float().cpu().numpy(), float(scores[0].float().sum())


#: Blank probability at which the emission is not reading the audio at all.
#: Ordinary speech frames sit well below this even where the model is unsure --
#: measured across one clip the per-second mean ranges 0.24 to 0.93, while a
#: stretch it cannot see at all pins at 1.000.
BLIND_BLANK_PROB = float(os.getenv("ALIGN_BLIND_BLANK_PROB", "0.995"))

#: How long that has to run before it is worth reading again. Every pause in a
#: recitation is blank by definition, so this is above any of them that carry
#: no speech, and the repair only ever looks at spans the audio says are loud.
MIN_BLIND_SEC = float(os.getenv("ALIGN_MIN_BLIND_SEC", "1.5"))

#: A ceiling on the second looks, longest first. Each one is another forward
#: pass, and a clip whose emission is blind in a dozen places has something
#: else wrong with it.
MAX_BLIND_REREADS = 8


def _blank_runs(emission, sec_per_frame: float) -> list[tuple[int, int]]:
    """Frame runs long enough that the emission is reading nothing there at all."""
    import torch

    blank = torch.as_tensor(emission[0]).float().exp()[:, _blank_id()].cpu().numpy()
    runs: list[tuple[int, int]] = []
    run: int | None = None
    for frame, unseeing in enumerate(blank >= BLIND_BLANK_PROB):
        if unseeing and run is None:
            run = frame
        elif not unseeing and run is not None:
            runs.append((run, frame))
            run = None
    if run is not None:
        runs.append((run, len(blank)))
    return [(a, b) for a, b in runs if (b - a) * sec_per_frame >= MIN_BLIND_SEC]


def _blind_spans(emission, pcm: np.ndarray, sec_per_frame: float) -> list[tuple[float, int, int]]:
    """Of those runs, the ones the recording says carry speech, longest first.

    Silence reads blank because it *is* blank, and a recitation is full of it.
    Only a stretch as loud as the speech around it has anything to recover, so
    the level decides which runs are worth another pass -- the same measure
    `quiet_spans` breaks lines on.
    """
    hop = max(1, int(0.02 * SAMPLE_RATE))
    level = np.array(
        [np.sqrt(np.mean(pcm[i : i + hop] ** 2) + 1e-12) for i in range(0, max(1, len(pcm) - hop), hop)]
    )
    if not len(level):
        return []
    db = 20 * np.log10(level + 1e-12)
    quiet = float(np.percentile(db, 70)) - QUIET_DROP_DB

    spans = []
    for first, last in _blank_runs(emission, sec_per_frame):
        begin, end = first * sec_per_frame, last * sec_per_frame
        heard = db[int(begin / 0.02) : int(end / 0.02)]
        if len(heard) and float(np.mean(heard)) >= quiet:
            spans.append((end - begin, first, last))
    return sorted(spans, reverse=True)[:MAX_BLIND_REREADS]


def _reread_blind_spans(emission, pcm: np.ndarray, sec_per_frame: float):
    """Read again, on their own, the stretches the clip-wide emission cannot see.

    NeMo normalises features over whatever window it is handed, and over a long
    one a passage can fall out of view completely. On an Al-Baqarah 2:138-140
    recitation the reciter's first `قُلْ ءَأَنتُمْ أَعْلَمُ أَمِ ٱللَّهُ` reads
    **1.000 blank for 9.5 seconds**, while the same seconds decode cleanly on an
    emission of their own and sit within 0.7 dB of the clip's own level. It is
    not silence, not a seam -- every window placement tried put the blindness in
    the same seconds -- and not gain, which changed nothing at +6 or +12 dB.

    What it costs is the whole pass. Forced alignment must give every scripted
    word frames, and where the right words score below blank the path simply
    goes around them: both utterances of that phrase were placed inside the
    second one, leaving the first 9.5s empty. `_fill_gaps_with_repeats` then
    answered that hole with copies of what it heard, three of them, and a phrase
    recited twice came out as six captions.

    So the repair belongs here rather than downstream: the frames are read again
    from their own audio and put back on the clip's grid. Each frame is still a
    distribution over the same vocabulary, which is all the Viterbi pass reads.
    """
    import torch

    spans = _blind_spans(emission, pcm, sec_per_frame)
    if not spans:
        return emission

    patched = torch.as_tensor(emission).clone()
    for _, first, last in spans:
        begin, end = first * sec_per_frame, last * sec_per_frame
        chunk = pcm[int(begin * SAMPLE_RATE) : int(end * SAMPLE_RATE)]
        if len(chunk) < SAMPLE_RATE // 2:
            continue
        own = torch.as_tensor(compute_emission(chunk)[0])
        wanted = last - first
        onto = [min(own.shape[0] - 1, int(i * own.shape[0] / wanted)) for i in range(wanted)]
        patched[0, first:last, :] = own[onto].to(patched.dtype).to(patched.device)
        log.info(
            "emission read %.2f-%.2fs again on its own audio -- the clip-wide pass saw only blank there",
            begin,
            end,
        )

    return patched


def _token_spans(path: np.ndarray, scores: np.ndarray) -> dict[int, tuple[int, int, list[float]]]:
    """Collapse the frame path into one frame span per target position.

    A run of identical frames is one position; CTC forces a blank between two
    identical adjacent targets, so resetting on blank keeps doubled letters
    (e.g. the two lams of ٱللَّه) as separate positions.
    """
    blank_id = _blank_id()

    spans: dict[int, tuple[int, int, list[float]]] = {}
    position = -1
    previous = blank_id

    for frame, token in enumerate(path):
        if token == blank_id:
            previous = token
            continue
        if token != previous:
            position += 1
        previous = token
        if position not in spans:
            spans[position] = (frame, frame, [])
        start, _, frame_scores = spans[position]
        frame_scores.append(float(scores[frame]))
        spans[position] = (start, frame, frame_scores)

    return spans


def align_script(
    emission,
    ref_words: list[tuple[str, int, str]],
    script: list[int],
    sec_per_frame: float,
) -> tuple[list[AlignedWord], float]:
    """Align one ordered script (indices into ``ref_words``, repeats allowed)."""
    scripted = [ref_words[i] for i in script]
    target_ids, target_to_word, missing = build_targets(scripted)
    if missing:
        log.warning("characters missing from the alignment vocab (aligned as gaps): %s", sorted(missing))

    path, scores, total = _align_path(emission, target_ids)
    spans = _token_spans(path, scores)

    # target position -> which scripted word it belongs to
    positions_by_word: dict[int, list[int]] = {}
    for position, word_idx in enumerate(target_to_word):
        if word_idx >= 0:
            positions_by_word.setdefault(word_idx, []).append(position)

    seen: set[int] = set()
    aligned: list[AlignedWord] = []
    for scripted_idx, ref_idx in enumerate(script):
        verse_key, word_index, uthmani = ref_words[ref_idx]
        frames = [spans[p] for p in positions_by_word.get(scripted_idx, []) if p in spans]
        if frames:
            start = min(f[0] for f in frames) * sec_per_frame
            end = (max(f[1] for f in frames) + 1) * sec_per_frame
            word_scores = [s for f in frames for s in f[2]]
            score = float(np.exp(np.mean(word_scores))) if word_scores else 0.0
        else:
            # A word whose every character was out-of-vocab gets no frames.
            # Collapse it onto the previous word's end rather than leaving it at
            # 0.0: a word out of time order breaks every downstream gap
            # calculation, and silently turns repeat detection into a runaway.
            start = end = aligned[-1].end if aligned else 0.0
            score = 0.0

        aligned.append(
            AlignedWord(
                text=uthmani,
                verse_key=verse_key,
                word_index=word_index,
                start=round(start, 3),
                end=round(end, 3),
                score=round(score, 4),
                is_repeat=ref_idx in seen,
            )
        )
        seen.add(ref_idx)

    return aligned, total


# ---------------------------------------------------------------------------
# Repeat detection
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Phrase detection
# ---------------------------------------------------------------------------

#: Percentile of the frame-energy distribution treated as "a dip". Recitation
#: recordings are usually produced/normalised and contain no true silence --
#: this clip's floor sits at -27 dB against a -19 dB median -- so an absolute
#: dB threshold finds nothing. The boundaries are *relative* dips.
DIP_PERCENTILE = float(os.getenv("ALIGN_DIP_PERCENTILE", "15"))

#: A dip has to last this long to count as a phrase boundary rather than the
#: ordinary micro-gap between two words.
MIN_DIP_SEC = 0.20

#: Quiet either side of a brief interruption is one dip, for the same reason
#: `QUIET_MERGE_SEC` joins them when measuring a stop: a breath taken in the
#: middle of a silence is audible, and the run of quiet frames breaks in two
#: around it. Without this the length test is run on the pieces.
#:
#: What that cost was a whole repeat. On At-Tur the reciter stops for 0.94s
#: between the two readings of وَمَآ أَلَتْنَـٰهُم ... , and the envelope pops back
#: over the line four times inside it, so no piece reached 0.20s and no
#: candidate was offered there. A consonant closure 2.4s further on *was*
#: unbroken, so before this the boundary landed inside أَلَتْنَـٰهُم instead.
#: The phrase decoded from there read وََبْنَاهُم, matched four words where six
#: were recited, and the two the search lost came back as a caption reading مِّنْ.
#: With the silence offered, that window opens at 184.80 and reads whole.
#:
#: Two conditions, and both were paid for.
#:
#: Only quiet is bridged. Joining across whatever happened to interrupt took
#: the corpus from 127 to 124, because the thing interrupting a dip is often a
#: word: the reciter says a very soft فِى in 25:61, peaking 8 dB under their
#: speech level but a decibel over the line that decides stops, and bridging it
#: turned the gaps either side of a word into one silence. So the frames being
#: bridged have to be quiet by that line too -- still not making sound, just
#: not as far down as the dip percentile.
#:
#: And the merge forgives interruptions rather than manufacturing length: what
#: has to reach `MIN_DIP_SEC` is the quiet itself, added up, not the span it is
#: spread over. Without that a flicker qualifies -- 0.10s of quiet scattered
#: through 0.22s put a candidate inside يَمْشُونَ and captioned it twice, where
#: the At-Tur silence is 0.32s of quiet across 0.48s and is the real thing.
#:
#: Safe where tightening `quiet_spans` is not. These are candidates the search
#: may decline, not decisions -- see `detect_boundaries`.
DIP_MERGE_SEC = 0.12

#: Phrases shorter than this are merged into their neighbour -- too short to be
#: a meaningful on-screen segment.
MIN_PHRASE_SEC = 0.8

#: How sparse the candidates may get before the threshold is relaxed.
#:
#: A percentile adapts to a recording's *level* but not to its *dynamics*. On a
#: heavily compressed recording the p15 line sits barely below the median, so
#: the envelope crosses it constantly and comes straight back -- the dips are
#: there, just never for the 0.2s that makes one count. Measured on a Dosari
#: recitation trimmed to 141.68-243.56s: 435 excursions below p15, longest
#: 0.18s, zero candidates over 101.9 seconds. Every clip with ground truth sits
#: between one candidate per 4.9s and one per 6.9s, so 8s is below all of them
#: and well above nothing.
MIN_CANDIDATE_DENSITY_SEC = 8.0

#: Where relaxing stops. Past the fortieth percentile a "dip" is no longer a
#: pause in any sense; the search is better off with too few candidates than
#: with the whole clip chopped at arbitrary instants.
MAX_DIP_PERCENTILE = 40.0


@dataclass
class Phrase:
    start: float
    end: float


def detect_boundaries(pcm: np.ndarray, window_sec: float = 0.02) -> list[float]:
    """Candidate phrase boundaries, offered generously for the search to choose from.

    Deliberately *not* derived from gaps in the alignment. A hole in a forced
    alignment usually means unmodelled repeated text or a smeared word, not a
    pause -- every such hole measured on the reference clip contained speech at
    68-132% of average level. Splitting on those produced spurious one-word
    segments in the middle of elongated recitation. Real phrase boundaries come
    from the audio itself.

    These are *candidates*, not decisions. Picking one threshold and committing
    to its boundaries fails in both directions at once: on the reference clip
    the setting that found the right count overall still merged two phrases
    inside one ayah while over-splitting another.
    `assign_phrase_ranges_by_decode` decides which candidates are real, by
    whether using one lets the text line up better -- so this only has to
    avoid *missing* a true boundary.
    """
    hop = max(1, int(window_sec * SAMPLE_RATE))
    frames = np.array([np.sqrt(np.mean(pcm[i : i + hop] ** 2) + 1e-12) for i in range(0, max(1, len(pcm) - hop), hop)])
    if not len(frames):
        return [Phrase(0.0, len(pcm) / SAMPLE_RATE)]

    db = 20 * np.log10(frames + 1e-12)
    duration = len(pcm) / SAMPLE_RATE

    # Relax the threshold until the candidates are no sparser than any clip
    # with ground truth. A clip whose envelope already yields them keeps the
    # default on the first pass and is untouched by this loop; only a recording
    # too compressed to dip for 0.2s at p15 ever climbs. Stopping as soon as a
    # step adds nothing keeps a pathological envelope from walking to the cap
    # for no gain.
    wanted = duration / MIN_CANDIDATE_DENSITY_SEC
    percentile, threshold, dips = DIP_PERCENTILE, 0.0, []
    attempt = DIP_PERCENTILE
    while attempt <= MAX_DIP_PERCENTILE:
        line = float(np.percentile(db, attempt))
        found = _dips_below(db, window_sec, line)
        # Keep the richest attempt, and do not stop at one that adds nothing.
        # Raising the line can leave the count flat for a step or two and then
        # open up: a clip trimmed to 243.50-309.30s of the same recording sat
        # at 4 dips from p15 through p25 and reached 10 at p35. Breaking on the
        # plateau froze it at 4 -- one 36.8-second phrase that read back as
        # garble and matched 9:112 at 0.47, under the 0.55 a phrase needs.
        if len(found) > len(dips):
            percentile, threshold, dips = attempt, line, found
        if len(dips) >= wanted:
            break
        attempt += 5

    # Cut at the middle of each dip; the exact instant matters little because a
    # dip is by definition the quietest part of the boundary.
    boundaries = [0.0]
    for dip_start, dip_end in dips:
        midpoint = (dip_start + dip_end) / 2
        if midpoint - boundaries[-1] >= MIN_PHRASE_SEC:
            boundaries.append(midpoint)
    if duration - boundaries[-1] < MIN_PHRASE_SEC and len(boundaries) > 1:
        boundaries.pop()
    boundaries.append(duration)

    log.info(
        "%d candidate boundaries at the p%.0f energy threshold (%.1f dB)%s",
        len(boundaries) - 2,
        percentile,
        threshold,
        ""
        if percentile == DIP_PERCENTILE
        else f" -- relaxed from p{DIP_PERCENTILE:.0f}, too sparse for a {duration:.0f}s clip",
    )
    return boundaries


def _runs_below(db: np.ndarray, window_sec: float, threshold: float) -> list[list[float]]:
    """Every stretch of frames under `threshold`, however short."""
    runs: list[list[float]] = []
    run_start: int | None = None
    for i, quiet in enumerate(db < threshold):
        if quiet and run_start is None:
            run_start = i
        elif not quiet and run_start is not None:
            runs.append([run_start * window_sec, i * window_sec])
            run_start = None
    if run_start is not None:
        runs.append([run_start * window_sec, len(db) * window_sec])
    return runs


def _dips_below(db: np.ndarray, window_sec: float, threshold: float) -> list[tuple[float, float]]:
    """Dips long enough and quiet enough to offer a phrase boundary.

    Runs a breath broke apart are joined first, and what then has to reach
    `MIN_DIP_SEC` is the quiet itself rather than the span it is spread over.
    """
    # Anything above this is sound being made, whatever the dip percentile says.
    speaking = float(np.percentile(db, 70)) - QUIET_DROP_DB

    def only_a_breath(previous_end: float, next_begin: float) -> bool:
        """Is what separates these two runs short enough, and quiet enough, to join them?"""
        if next_begin - previous_end > DIP_MERGE_SEC:
            return False
        between = db[int(previous_end / window_sec) : int(next_begin / window_sec)]
        return not len(between) or between.max() < speaking

    dips: list[list[float]] = []
    quiet_for: list[float] = []
    for begin, end in _runs_below(db, window_sec, threshold):
        if dips and only_a_breath(dips[-1][1], begin):
            dips[-1][1] = end
            quiet_for[-1] += end - begin
        else:
            dips.append([begin, end])
            quiet_for.append(end - begin)
    # Rounded to the frame: ten 20ms frames add up to 0.1999999999999993s, and a dip of exactly
    # `MIN_DIP_SEC` -- Al-Ajmy's between 44:43 and 44:44 -- was not offered.
    return [(begin, end) for (begin, end), quiet in zip(dips, quiet_for) if round(quiet, 6) >= MIN_DIP_SEC]


# ---------------------------------------------------------------------------
# Phrase -> word-range assignment
# ---------------------------------------------------------------------------

#: Most reference words one phrase can plausibly carry.
MAX_PHRASE_WORDS = 22

#: How far back a phrase may start relative to where the previous one ended,
#: for the small overlaps reciters use when picking a phrase back up.
MAX_BACK_OVERLAP = 4

#: Beam width over phrase->range assignments.
BEAM_WIDTH = 10

#: Consecutive reference words one neighbouring phrase may take back when no
#: phrase claimed them. One or two words is the usual damage from a mid-word
#: boundary or a swallowed conjunction; the cap leaves room for a short phrase
#: whose decode failed outright, while stopping a reference range wider than
#: the audio from having whole ayahs swept into the nearest segment.
MAX_ORPHAN_WORDS = 4

#: The same, for words stranded *between* two claimed phrases. Those cannot be
#: a reference range running past the audio -- recitation was heard on both
#: sides of them -- so the cap above has nothing to protect there, and at four
#: it dropped a whole recited clause: Ali 'Imran 3:189 ends وَٱللَّهُ عَلَىٰ كُلِّ شَىْءٍۢ
#: قَدِيرٌ in the same window as the start of 3:190, the window was labelled
#: 3:190 alone because a phrase never spans an ayah, and the five words left
#: over vanished from the timeline while فِى was stretched across their audio.
#: Bounded by `MAX_PHRASE_WORDS` and the same-ayah rule, bar `_read_out_ahead`.
MAX_INTERIOR_ORPHAN_WORDS = 8

#: A phrase whose decoded text matches the reference this poorly is not part of
#: the passage being aligned -- it is silence, an intro, a du'a, or a surah the
#: caller isn't aligning. Emitting it anyway produced segments captioned with
#: text nobody recited, at 0.00 match, which is worse than emitting nothing.
MIN_ASSIGN_SCORE = 0.5

#: A run recited a second time, reaching no further into the text than the
#: first pass did. This is the one repeat the search used to throw away:
#: `match[1] <= reached` is true of every exact repetition, so on At-Tur 52:21
#: the second `وَمَآ أَلَتْنَـٰهُم مِّنْ عَمَلِهِم مِّن شَىْءٍ` -- 7.7s of audio
#: reading back at 0.89, as the clipped window of the day read it -- was
#: dropped. The script came up six words short, the forced pass covered the
#: surplus audio by seating the two
#: `أَلْحَقْنَا بِهِمْ ذُرِّيَّتَهُمْ` one utterance late, and the 4.8s hole that
#: left drew three more copies of it out of `_fill_gaps_with_repeats`.
#:
#: There is no minimum length here, and a first attempt that set one at three
#: words was wrong. A repeat is a repeat: reciters go back over a single word
#: as readily as over a whole ayah, and any number picked here throws the short
#: ones away. What the suppression this bypasses is really for is a re-read of
#: a window claiming a word that is already on screen, and what separates that
#: from a repetition is how well the audio reads back as the words claimed --
#: not how many of them there are.
MIN_SAID_AGAIN_SCORE = 0.75


@dataclass
class Segment:
    verse_key: str
    start_word: int
    end_word: int
    start: float
    end: float
    score: float
    is_restart: bool = False
    #: Why a person should look at this caption before trusting it, for the
    #: studio to mark on the timeline. Reporting only: nothing here changes
    #: where a line breaks.
    #:
    #: ``stop_mark`` -- the line ends at a mushaf stop mark on the alignment's
    #: own gap, with no ayah end, restart or measured silence behind it. Of the
    #: signals the aligner has, this is the one that points at mistakes:
    #: across the 166 captions of the ground-truth clips (2026-09-27) it marked
    #: 6, and 3 of them were wrong, against 10 wrong in all. A restart marked
    #: 19 (3 wrong) and a blind stretch read again 72 (4 wrong) -- about the
    #: rate of picking captions at random, so neither is reported.
    #:
    #: ``misheard`` -- a word of the caption the recogniser did not hear as
    #: written, listed in `unheard`: see `_mark_unheard`.
    checks: list[str] = field(default_factory=list)
    #: The caption's words not heard as written, each ``{"word", "start", "end"}``:
    #: its index in the ayah, 0-based, and when the aligner placed it.
    unheard: list[dict] = field(default_factory=list)

    def to_dict(self) -> dict:
        return asdict(self)


@dataclass
class RecitationResult:
    words: list[AlignedWord]
    segments: list[Segment]
    mean_score: float
    #: Fraction of the reference text that was actually given time.
    #:
    #: Under one global forced alignment this is 1.0 for any input the aligner
    #: accepts, because every scripted word is given frames by construction --
    #: so it is a completeness check on this pipeline, *not* the wrong-passage
    #: signal it used to be relied on as. Use `decode_agreement` for that.
    #:
    #: It is still worth reporting, and it is now computed honestly: distinct
    #: words that received a timestamp, rather than how far into the reference
    #: the pipeline reached. The old measure read 1.00 on a run that placed
    #: only 10% of the words, because one stray match near the end was enough
    #: to make it look complete.
    reference_coverage: float = 0.0
    #: Independent cross-check that the audio really is this passage, from
    #: comparing what the decoder heard against what the aligner placed there.
    #: `None` when there was nothing to compare. See `decode_agreement`.
    #:
    #: Measured on two clips: 0.888 and 0.873 for the correct range against
    #: 0.010-0.121 for six wrong ones, and 0.479 for a reference covering only
    #: part of its audio. This is the signal `mean_score` and
    #: `reference_coverage` were both wrongly relied on for -- on the same
    #: cases mean score was *higher* for wrong ranges than the right one
    #: (0.947 against 0.696) and coverage read 1.000 for two of them.
    decode_agreement: float | None = None
    #: What the grouping step read, so the same alignment can be cut again at
    #: another screen-break setting. See `group_recitation`.
    grouping: "Grouping | None" = field(default=None, repr=False)



def _ayah_bounds(ref_words: list[tuple[str, int, str]]) -> dict[str, tuple[int, int]]:
    """First and last reference index of every ayah, in reference order."""
    bounds: dict[str, tuple[int, int]] = {}
    for index, (verse_key, _, _) in enumerate(ref_words):
        first, last = bounds.get(verse_key, (index, index))
        bounds[verse_key] = (min(first, index), max(last, index))
    return bounds


def _passages(ref_words: list[tuple[str, int, str]]) -> list[int]:
    """Which passage of the reference each word is in, counting from 0.

    A reference is one run of consecutive ayahs or several: Al-Fatiha before a
    prayer's passage, 1:2-7 then 7:78-102. Each run opens on its own, and
    where it opens is a guess -- auto-detection starts early on a passage the
    Quran repeats -- so its first ayahs are an overhang like the reference's
    first ayahs, not ayahs stepped over between the runs.
    """
    passage, previous, out = 0, None, []
    for verse_key, _, _ in ref_words:
        surah, ayah = (int(part) for part in verse_key.split(":"))
        if previous is not None and (surah, ayah) != previous and (surah != previous[0] or ayah != previous[1] + 1):
            passage += 1
        previous = (surah, ayah)
        out.append(passage)
    return out


def skipped_ayahs(ref_words: list[tuple[str, int, str]], segments: list[Segment]) -> list[str]:
    """Ayahs with a caption either side of them but none of their own.

    The completeness question asked the way it actually matters. An ayah in the
    middle of a recitation that got no segment does not appear in the video at
    all, and the caption before it is stretched over the audio where it was
    recited, so the wrong ayah is on screen for several seconds.

    `reference_coverage` cannot answer this. It is a fraction, and a fraction
    cannot separate a dropped middle ayah from the trailing word or two a
    phrase search legitimately stops short of -- on Al-Muddaththir 74:11-30
    four whole ayahs went missing at a coverage of 0.87, which is unremarkable.

    Only interior ayahs of a passage count (see `_passages`), which is the
    boundary `_restore_skipped_ayahs` repairs to, read back as a check on it.
    """
    passage_of = _passages(ref_words)
    captioned = {segment.verse_key for segment in segments}
    skipped: list[str] = []
    for passage in sorted(set(passage_of)):
        keys = list(_ayah_bounds([word for word, p in zip(ref_words, passage_of) if p == passage]))
        placed = [i for i, key in enumerate(keys) if key in captioned]
        if placed:
            skipped += [keys[i] for i in range(placed[0] + 1, placed[-1]) if keys[i] not in captioned]
    return skipped


#: How many candidate boundaries a single phrase may swallow. Raising this
#: widens the search quadratically for little gain -- a phrase spanning more
#: than a few candidate dips is rare.
MAX_BOUNDARY_SPAN = 3

#: The same, for the decode-driven path, where it is a genuinely different
#: tradeoff: a merged window decodes *better* than its halves (more context,
#: no cut words), so nothing in a text-match score ever prefers a split and the
#: search will merge as far as it is allowed to. Two is what the evidence
#: supports -- on the reference clip a span of 2 recovered a phrase the dip
#: detector had cut in half (7 of 11 segments correct against 6), while a span
#: of 3 swallowed four real phrase boundaries into one 22-second segment and
#: scored 5.
MAX_DECODE_SPAN = 2


def decode_window(emission, frame_start: int, frame_end: int) -> str:
    """Greedy CTC read-out of one window. Only meaningful for the nemo backend."""
    model, blank_id = _load_nemo_aligner()
    ids = emission[0, frame_start:frame_end].argmax(-1).cpu().tolist()

    collapsed: list[int] = []
    previous = None
    for token in ids:
        if token != previous and token != blank_id:
            collapsed.append(token)
        previous = token
    return model.tokenizer.ids_to_text(collapsed) if collapsed else ""


def decode_phrases(
    pcm: np.ndarray, boundaries: list[float], on_phrase: Callable[[int, int], None] | None = None
) -> list[str]:
    """Greedy read-out of each phrase, with no reference text involved.

    Used by range auto-detection, which has to know what was said before it can
    know what to align against. Each phrase gets its own emission for the same
    reason as in `assign_phrase_ranges_by_decode`: NeMo normalises features per
    window, so a full-clip read-out is a materially different (and worse)
    decode than the same phrases decoded individually.

    ``on_phrase(done, total)`` is told before each phrase, for a caller showing
    how far the read-out has got; it changes nothing about the read-out.
    """
    decoded: list[str] = []
    for i in range(len(boundaries) - 1):
        if on_phrase is not None:
            on_phrase(i, len(boundaries) - 1)
        chunk = pcm[int(boundaries[i] * SAMPLE_RATE) : int(boundaries[i + 1] * SAMPLE_RATE)]
        if len(chunk) < SAMPLE_RATE // 4:
            decoded.append("")
            continue
        emission = compute_emission(chunk)
        decoded.append(decode_window(emission, 0, emission.shape[1]))
    return decoded


def span_decoder(
    pcm: np.ndarray,
    boundaries: list[float],
    decoded_phrases: list[str] | None = None,
    emission=None,
    sec_per_frame: float | None = None,
    ref_words: list[tuple[str, int, str]] | None = None,
):
    """Greedy read-out of *any* span of candidate boundaries, computed on demand.

    `decode_phrases` reads back adjacent pairs only, which is all range
    detection needs. Choosing between candidate boundaries needs the read-out
    of merged spans too, and those cannot be sliced out of the per-pair ones --
    NeMo normalises features per window, so `[i, j]` decoded whole is a
    different decode from `[i, i+1]` and `[i+1, j]` concatenated. Any
    already-computed pairs are seeded in rather than decoded twice.

    Every span is read **twice** where possible: once from its own emission and
    once out of the clip-wide one the aligner already computed. That same
    per-window normalisation makes these genuinely different decodes, and
    neither is reliably better -- measured over three clips the chunk reading
    won 5 windows, the clip-wide reading won 6, and 18 were level. What matters
    is that their mistakes are not the same mistakes. The clip-wide reading
    recovered the leading conjunction of `وَصَدَقَ`, read `ٱلسَّيِّئَةَ` where the
    chunk gave back the fragment `َةُ`, and got `تَبْدِيلًا` right where the chunk
    said `تَبْْتِيلًا`; the chunk reading in turn carries windows the clip-wide
    one reads as nothing at all. Keeping whichever matches the reference better
    turns a wrong word into a right one at the point it is first read, rather
    than leaving the repair passes downstream to notice a word went missing.
    """
    cache: dict[tuple[int, int], tuple[str, ...]] = {}
    if decoded_phrases is not None:
        cache.update({(i, i + 1): (text,) for i, text in enumerate(decoded_phrases)})

    def readings(i: int, j: int) -> tuple[str, ...]:
        options = cache.get((i, j))
        if options is None:
            chunk = pcm[int(boundaries[i] * SAMPLE_RATE) : int(boundaries[j] * SAMPLE_RATE)]
            if len(chunk) < SAMPLE_RATE // 4:
                options = ("",)
            else:
                own = compute_emission(chunk)
                options = (decode_window(own, 0, own.shape[1]),)
            cache[(i, j)] = options
        if emission is not None and sec_per_frame and len(options) == 1:
            frame_start = max(0, int(boundaries[i] / sec_per_frame))
            frame_end = min(emission.shape[1], int(boundaries[j] / sec_per_frame) + 1)
            if frame_end - frame_start >= 2:
                options = options + (decode_window(emission, frame_start, frame_end),)
                cache[(i, j)] = options
        return options

    def decode(i: int, j: int, cursor: int = 0) -> str:
        options = readings(i, j)
        if len(options) == 1 or ref_words is None:
            return options[0]
        best_text, best_score = options[0], -1.0
        for text in options:
            match = match_decoded_to_range(text, ref_words, cursor)
            score = match[2] if match else -1.0
            if score > best_score:
                best_text, best_score = text, score
        return best_text

    return decode


#: ى, any vowel marks, then a superscript alef: the mushaf's spelling of ā.
_ALEF_MAQSURA_LONG_A = re.compile("\u0649[\u064B-\u065F]*\u0670")


def _skeleton(word: str) -> str:
    """Loose comparison form: consonant skeleton, alef and weak final letters dropped.

    Dropping *every* alef is what makes this agree with a decoder's spelling.
    Uthmani writes a pronounced long ā as a superscript alef wherever the rasm
    omits the letter (ٱلظّـٰلِمِينَ, لَقَـٰدِرُونَ), and `normalize_for_vocab`
    strips that as a diacritic -- so the reference reads الظلمين while the
    decoder writes الظالمين and the two never match. Writing the superscript
    alef back as ا only moves the problem: for the words whose plain spelling
    also omits it (هذا, ذلك, الله, الرحمن) that breaks matches which
    currently work. Removing the letter from both sides collapses the two
    spellings onto one form, the same trick the trailing weak-letter strip
    already uses for waqf/wasl endings.
    """
    # ى carrying a superscript alef inside a word is a long ā written the
    # mushaf's way -- وَمَأْوَىٰهُمْ is said and decoded وَمَأْوَاهُمْ -- so it goes
    # with the alefs below rather than becoming ي: as ي it kept a repeated
    # «وَمَأْوَىٰهُمْ جَهَنَّمُ» in Ar-Ra'd 13:18 from matching what was heard.
    word = _ALEF_MAQSURA_LONG_A.sub("ا", word)
    base = normalize_for_vocab(word.replace("\u06E7", "ي")).replace("ة", "ه")
    base = base.replace("ؤ", "و").replace("ئ", "ي").replace("ء", "")
    base = base.replace("ا", "") or base
    return re.sub(r"[اويه]+$", "", base) or base


#: The reference's skeletons, for the reference they were made from: one per alignment.
_SKELETONS: dict[int, tuple[list, list[str]]] = {}


def _skeletons(ref_words: list[tuple[str, int, str]]) -> list[str]:
    """`_skeleton` of every reference word, made once per reference rather than once per phrase window searched."""
    kept = _SKELETONS.get(id(ref_words))
    if kept is not None and kept[0] is ref_words and len(kept[1]) == len(ref_words):
        return kept[1]
    skeletons = [_skeleton(w[2]) for w in ref_words]
    _SKELETONS.clear()
    _SKELETONS[id(ref_words)] = (ref_words, skeletons)
    return skeletons


def carries_position(decoded: str) -> bool:
    """Is there enough in this read-out to say *where* in the reference it is?

    A boundary landing inside a word leaves a tail that reads back as a letter
    or two, and a one-letter skeleton carries no positional information at all.
    Against a corpus of any size it always finds a perfect match somewhere: the
    tail of رِزْقًا reduces to `ق`, which matches قُوَّةً eight ayahs away *exactly*
    (1.00) while scoring 0.00 against the رزق it actually came from. That single
    match is what sent a whole recitation off the rails -- so a fragment may
    still continue where the reading already is, but it may never relocate it.
    """
    tokens = [t for t in (_skeleton(t) for t in decoded.split()) if t]
    return len(tokens) >= MIN_ANCHOR_TOKENS and sum(len(t) for t in tokens) >= MIN_ANCHOR_CHARS


def _vocatives_joined(tokens: list[str]) -> list[str]:
    """A decoded يَا joined to the word it calls, as the mushaf writes it.

    The decoder writes the vocative as a word of its own -- «يَا أَيُّهَا» --
    and the mushaf never does: يَـٰٓأَيُّهَا, يَـٰقَوْمِ, يَـٰبَنِىٓ are one word each.
    Left apart, the two decoded words stood against one in the text, and a
    phrase opening on يَـٰٓأَيُّهَا matched better from the word after it: Al-Ajmy
    going back to 59:18 was heard from ٱلَّذِينَ.
    """
    joined: list[str] = []
    for token in tokens:
        if joined and normalize_for_vocab(joined[-1]) == "يا":
            joined[-1] += token
        else:
            joined.append(token)
    return joined


#: Matches already made against the reference in hand, by what was asked: one alignment's worth.
_MATCHES: dict[int, tuple[list, dict[tuple[str, int, bool, bool], tuple[int, int, float] | None]]] = {}
#: Each reference word's last word in the same ayah, for the reference it was made from.
_AYAH_ENDS: dict[int, tuple[list, list[int]]] = {}


def _ayah_ends(ref_words: list[tuple[str, int, str]]) -> list[int]:
    """The index of the last word of each word's ayah, made once per reference rather than once per start searched."""
    kept = _AYAH_ENDS.get(id(ref_words))
    if kept is not None and kept[0] is ref_words and len(kept[1]) == len(ref_words):
        return kept[1]
    ends = [0] * len(ref_words)
    last = len(ref_words) - 1
    for i in range(len(ref_words) - 1, -1, -1):
        if i < len(ref_words) - 1 and ref_words[i + 1][0] != ref_words[i][0]:
            last = i
        ends[i] = last
    _AYAH_ENDS.clear()
    _AYAH_ENDS[id(ref_words)] = (ref_words, ends)
    return ends


def match_decoded_to_range(
    decoded: str,
    ref_words: list[tuple[str, int, str]],
    cursor: int,
    near_only: bool = False,
    *,
    two_ayahs: bool = False,
) -> tuple[int, int, float] | None:
    """`_match_decoded_to_range`, each answer kept for the reference in hand.

    The phrase search asks the same thing over and over -- every route through
    a phrase at the same place in the text asks it again -- and a 14-minute
    Al-Hijr asked 20,266 times for 5,066 answers. Kept, so the time a match
    took is spent once. The answer depends on nothing else, so it is the one
    asking again would give.
    """
    kept = _MATCHES.get(id(ref_words))
    if kept is None or kept[0] is not ref_words:
        _MATCHES.clear()
        kept = _MATCHES[id(ref_words)] = (ref_words, {})
    key = (decoded, cursor, near_only, two_ayahs)
    if key not in kept[1]:
        kept[1][key] = _match_decoded_to_range(decoded, ref_words, cursor, near_only=near_only, two_ayahs=two_ayahs)
    return kept[1][key]


def _match_decoded_to_range(
    decoded: str,
    ref_words: list[tuple[str, int, str]],
    cursor: int,
    *,
    near_only: bool,
    two_ayahs: bool,
) -> tuple[int, int, float] | None:
    """Locate what a phrase decoded to within the reference text.

    Matching the *decoded text* is far more reliable than scoring candidate
    word ranges by alignment likelihood. A Quran-tuned CTC model reads a single
    phrase back almost verbatim, so this is close to a direct read-out, whereas
    likelihood scoring has to compare hypotheses of different lengths and was
    measurably unable to separate them.

    Matching each phrase independently is also what recovers restarts for free:
    when a reciter says a phrase and then repeats it extended, both phrases
    simply match near the same place in the text, and the overlap falls out.
    """
    tokens = [_skeleton(t) for t in _vocatives_joined(decoded.split())]
    tokens = [t for t in tokens if t]
    if not tokens:
        return None

    corpus = _skeletons(ref_words)
    n = len(corpus)

    # A read-out with no position of its own may only continue the reading, not
    # move it. See `carries_position`.
    first, last = 0, n - 1
    if near_only:
        first = max(0, cursor - MAX_BACK_OVERLAP)
        last = min(n - 1, cursor + MAX_BACK_OVERLAP)

    best = _best_from_starts(tokens, corpus, _ayah_ends(ref_words), (first, last), cursor)
    return _or_two_ayahs(best, tokens, ref_words, cursor, range(first, last + 1)) if two_ayahs else best


def _best_from_starts(
    tokens: list[str], corpus: list[str], ayah_ends: list[int], starts: tuple[int, int], cursor: int,
) -> tuple[int, int, float] | None:
    """The best window starting anywhere in `starts`, each running at most to its ayah's end: see `match_decoded_to_range`.

    The most any window can score is the read-out matched by one word, so a
    start whose best could not beat the best so far is passed over, as
    `_best_window_from` would at once.
    """
    n = len(corpus)
    heard = Counter(tokens)
    best: tuple[int, int, float] | None = None
    ceiling = 2.0 * len(tokens) / (len(tokens) + 1)
    for start in range(starts[0], starts[1] + 1):
        # Mild preference for staying near where the last phrase ended, to
        # break ties between the several places a short formulaic phrase
        # legitimately matches.
        distance = min(abs(start - cursor), n) / max(n, 1)
        if best is not None and ceiling - 0.05 * distance <= best[2]:
            continue
        # A phrase never spans an ayah boundary.
        best = _best_window_from(tokens, heard, corpus, (start, min(ayah_ends[start], start + MAX_PHRASE_WORDS - 1)), distance, best)
    return best


def _best_window_from(
    tokens: list[str], heard: Counter, corpus: list[str], span: tuple[int, int], distance: float,
    best: tuple[int, int, float] | None = None,
) -> tuple[int, int, float] | None:
    """`best`, or a window from the `span`'s start to at most its stop that scores higher: see `match_decoded_to_range`.

    The words a window and the read-out have in common, repeats counted, bound
    how many difflib can match. A window whose bound cannot beat the best so far
    is passed over without asking difflib, which is what a long passage spent
    its time on: thirteen minutes of Al-Baqarah against 725 words was 113
    million ratios and over seven minutes. Only windows that could never be
    chosen are skipped, so the answer is the one the full search gives.
    """
    start, stop = span
    seen: Counter[str] = Counter()
    shared = 0
    for end in range(start, stop + 1):
        size = len(tokens) + end - start + 1
        # Nor can any longer window from here, once even matching every word of
        # the read-out could not beat it: the bound only falls.
        if best is not None and 2.0 * len(tokens) / size - 0.05 * distance <= best[2]:
            break
        seen[corpus[end]] += 1
        if seen[corpus[end]] <= heard[corpus[end]]:
            shared += 1
        if best is not None and 2.0 * shared / size - 0.05 * distance <= best[2]:
            continue
        score = difflib.SequenceMatcher(None, tokens, corpus[start : end + 1]).ratio() - 0.05 * distance
        if best is None or score > best[2]:
            best = (start, end, score)
    return best


#: How much better than any one ayah a window must read as the end of one and
#: the start of the next before it is given both: see `_two_ayahs`. At 0.15
#: An-Nisa 4:163-164 in one breath (0.81 as both, 0.68 as 4:164, its يُونُسَ
#: heard as «موسوس») kept only 4:164 and lost 4:163's last nine words.
TWO_AYAH_MARGIN = 0.10
#: A window reading one ayah at least this well is that ayah.
ONE_AYAH_ENOUGH = 0.85
#: Fewest words of the second ayah a window stopping inside it must read to be
#: given both: fewer is a reciter about to go back to its start (Fussilat 41:31's
#: «نَحْنُ أَوْلِيَآؤُكُمْ», two words).
TWO_AYAH_MIN_WORDS = 4


def _or_two_ayahs(best, tokens: list[str], ref_words: list[tuple[str, int, str]], cursor: int, starts: range):
    """`best`, or the window read as two ayahs where one reads poorly and two clearly better: see `_two_ayahs`."""
    if best is not None and best[2] >= ONE_AYAH_ENOUGH:
        return best
    two = _two_ayahs(tokens, ref_words, cursor, starts)
    return two if two is not None and (best is None or two[2] >= best[2] + TWO_AYAH_MARGIN) else best


def _ayah_end(ref_words: list[tuple[str, int, str]], at: int) -> int:
    """The last reference word of the ayah word `at` is in."""
    end = at
    while end + 1 < len(ref_words) and ref_words[end + 1][0] == ref_words[at][0]:
        end += 1
    return end


def _two_ayahs(tokens: list[str], ref_words: list[tuple[str, int, str]], cursor: int, starts: range):
    """The window as two ayahs, where no pause between them was offered and one reads poorly.

    A phrase window is otherwise one ayah's words. Where the recording offers
    no boundary between two ayahs, the window holding both could claim only
    one, and the other went unread -- Al-Ajmy going back over 70:15-16 in
    one breath matched nothing, and 70:17-18 was read as 70:17. Every word
    still goes to the forced alignment, which times it from the audio.

    Only for one window the audio offered, never windows the search joined
    (Ghafir 40:23, said twice, was swallowed into 40:23-24). The second ayah
    may be read only in part, as Abdullah Al-Mousa reads 4:156 with 4:157's
    first twelve words before going back over them, but by at least
    `TWO_AYAH_MIN_WORDS`: a window stopping a word or two into it is a
    reciter about to go back to its start (Fussilat 41:31).
    """
    corpus = [_skeleton(w[2]) for w in ref_words]
    n = len(corpus)
    two = None
    for start in starts:
        end = _ayah_end(ref_words, start)
        if end + 1 >= n:
            continue
        found = _into_second_ayah(tokens, corpus, start, end, _ayah_end(ref_words, end + 1))
        if found is not None:
            stop, ratio = found
            score = ratio - 0.05 * min(abs(start - cursor), n) / max(n, 1)
            if two is None or score > two[2]:
                two = (start, stop, score)
    return two


def _into_second_ayah(tokens: list[str], corpus: list[str], start: int, end: int, second_end: int):
    """(last word, ratio) of the best reading from `start` through the first ayah's `end` into the second.

    At least `TWO_AYAH_MIN_WORDS` of the second ayah, or all of a shorter one,
    and no more than `MAX_PHRASE_WORDS` in all; None where that leaves nothing.
    """
    stops = range(min(end + TWO_AYAH_MIN_WORDS, second_end), min(second_end, start + MAX_PHRASE_WORDS - 1) + 1)
    readings = [(stop, difflib.SequenceMatcher(None, tokens, corpus[start : stop + 1]).ratio()) for stop in stops]
    return max(readings, key=lambda reading: reading[1]) if readings else None


def _match_ratio(decoded: str, ref_words: list[tuple[str, int, str]], start: int, end: int) -> float:
    """How well one phrase's decode matches a *given* reference range.

    The similarity `match_decoded_to_range` ranks candidates by, minus its
    proximity tie-break -- here the range is supplied rather than searched for.
    """
    tokens = [token for token in (_skeleton(t) for t in _vocatives_joined(decoded.split())) if token]
    if not tokens or end < start:
        return 0.0
    window = [_skeleton(ref_words[i][2]) for i in range(start, end + 1)]
    return difflib.SequenceMatcher(None, tokens, window).ratio()


def _read_out_ahead(decoded: str, ref_words: list[tuple[str, int, str]], first: int, start: int, end: int) -> bool:
    """Whether a phrase claimed as `start`-`end` read out the stranded words from `first` before them too.

    One window can hold the end of an ayah and the next one or two whole --
    Abdullah Al-Mousa reads An-Nisa 4:157's last nine words, 4:158 and 4:159
    in one -- and is claimed from the later ayah, as a phrase never spans an
    ayah, or from a word into it. What it held before that was stranded, more
    of it than `MAX_INTERIOR_ORPHAN_WORDS`, or across an ayah's end, and so
    vanished from the timeline. A read-out that matches better with those
    words in front of its claim says they were recited there; at most
    `MAX_PHRASE_WORDS` of them.
    """
    return start - first <= MAX_PHRASE_WORDS and (
        _match_ratio(decoded, ref_words, first, end) > _match_ratio(decoded, ref_words, start, end)
    )


def _read_out_before(decoded: str, ref_words: list[tuple[str, int, str]], start: int, end: int, floor: int) -> int:
    """Where the first phrase's claim `start`-`end` really starts: the earliest ayah before it that it read out, or `start`.

    The first phrase may not reach back into an earlier ayah on the matcher's
    say-so alone, because detection can start the reference an ayah early. But
    a reciter says a short first ayah in one breath with the next -- Ad-Duha's
    «وَٱلضُّحَىٰ» before 93:2 -- and the window is claimed from 93:2, as a phrase
    never spans an ayah, so 93:1 was dropped as never recited. Taken back only
    where the read-out matches better with the earlier ayahs in front, as
    `_read_out_ahead` does between phrases, and never below `floor`: the
    leading ayahs a built-in passage is aligned with were recited before it.
    """
    best, best_ratio = start, _match_ratio(decoded, ref_words, start, end)
    first = start - 1
    while first >= floor and start - first <= MAX_PHRASE_WORDS:
        if first == 0 or ref_words[first - 1][0] != ref_words[first][0]:
            ratio = _match_ratio(decoded, ref_words, first, end)
            if ratio > best_ratio:
                best, best_ratio = first, ratio
        first -= 1
    return best


def _unclaimed_between(decode, boundaries, previous_end: float, next_start: float, cursor: int) -> str | None:
    """Read-out of the window(s) no assignment claimed between two segments."""
    if next_start <= previous_end:
        return None
    try:
        i, j = boundaries.index(previous_end), boundaries.index(next_start)
    except ValueError:
        return None
    return decode(i, j, cursor) if j > i else None


def _absorb_orphan_words(
    assignments: list[tuple[int, int, float, float, float]],
    decodes: list[str],
    ref_words: list[tuple[str, int, str]],
    decode=None,
    boundaries: list[float] | None = None,
    floor: int = 0,
) -> list[tuple[int, int, float, float, float]]:
    """Give reference words no phrase claimed to whichever neighbour loses least.

    Every reference word was recited -- that is what makes it reference text --
    so a word no segment contains has been *dropped from the output*, not
    merely unmatched. Two mechanisms strand words, and both leave the audio
    fully claimed, so unclaimed *time* is not the signal:

    * a boundary lands inside a word (a long madd or a shadda dips as quietly
      as a breath), leaving the head in one window and the tail in the other,
      so neither fragment matches -- `ٱلسَّيِّئَةَ` split into `الس` and `َةُ`;
    * the decoder drops a leading conjunction at a phrase edge, so the match
      starts one word late -- `وَصَدَقَ` read back as `صَدَقَ`.

    Which neighbour should take them is decided by evidence rather than by a
    fixed side: each is re-scored with the orphans folded in, and the one whose
    match degrades least gets them. On real recitation that picks a different
    side in different places -- `وَصَدَقَ` costs the phrase before it 0.13 and
    the phrase after it 0.06, while `وَمِنْهُم` costs 0.11 before and 0.20
    after -- which a "always extend the previous segment" rule gets wrong half
    the time.

    The taker's score is recomputed rather than kept, so a segment holding a
    word its decode never read back says so.
    """
    repaired = list(assignments)

    for i in range(len(repaired) - 1):
        start, end, score, phrase_start, phrase_end = repaired[i]
        next_start, next_end, next_score, next_phrase_start, next_phrase_end = repaired[i + 1]

        first, last = end + 1, next_start - 1
        if last < first:
            continue
        # A phrase never spans an ayah boundary, so only a neighbour in the
        # orphans' own ayah may take them -- unless the phrase after them
        # reads them out, which is past every cap: see `_read_out_ahead`.
        verse_key = ref_words[first][0]
        one_ayah = all(ref_words[w][0] == verse_key for w in range(first, last + 1))
        to_previous = one_ayah and ref_words[end][0] == verse_key and last - start + 1 <= MAX_PHRASE_WORDS
        to_next = one_ayah and ref_words[next_start][0] == verse_key and next_end - first + 1 <= MAX_PHRASE_WORDS
        if last - first + 1 > MAX_INTERIOR_ORPHAN_WORDS or not (to_previous or to_next):
            if _read_out_ahead(decodes[i + 1], ref_words, first, next_start, next_end):
                repaired[i + 1] = (first, next_end, _match_ratio(decodes[i + 1], ref_words, first, next_end),
                                   min(next_phrase_start, phrase_end), next_phrase_end)
                log.info(
                    "phrase %.2f-%.2fs reads out %d stranded word(s) before its own: %r",
                    next_phrase_start, next_phrase_end, last - first + 1,
                    " ".join(ref_words[w][2] for w in range(first, last + 1)),
                )
            continue

        previous_extended = _match_ratio(decodes[i], ref_words, start, last)
        next_extended = _match_ratio(decodes[i + 1], ref_words, first, next_end)
        previous_cost = _match_ratio(decodes[i], ref_words, start, end) - previous_extended
        next_cost = _match_ratio(decodes[i + 1], ref_words, next_start, next_end) - next_extended
        prefer_previous = previous_cost <= next_cost

        # When a whole window went unclaimed, the stranded words were spoken in
        # *it*, and its own read-out says which side it belongs to far more
        # directly than a match score does. Opening on a real word means the
        # window carries a word of its own and should go forward with the
        # segment that follows; opening on a fragment -- or on nothing at all --
        # means it is the tail of the word before it and belongs backward.
        skipped = None
        if decode is not None and boundaries is not None:
            skipped = _unclaimed_between(decode, boundaries, phrase_end, next_phrase_start, end + 1)
        if skipped is not None:
            opening = skipped.split()
            prefer_previous = not (opening and _carries_a_word(opening[0], ref_words, first))
        # A stranded word carrying a stop mark *ends* a phrase, so it belongs to
        # the segment it closes rather than the one that follows it. This is the
        # same signal the segment splitter uses, read the other way round: the
        # mushaf says a phrase may end here, so a word sitting on one is the
        # last word of what came before, not the first of what comes next.
        if _WAQF_MARKS.search(ref_words[last][2]):
            prefer_previous = True

        if to_previous and (not to_next or prefer_previous):
            # Any audio the skipped phrase left unclaimed goes with the words.
            repaired[i] = (start, last, previous_extended, phrase_start, max(phrase_end, next_phrase_start))
            taker, cost = "%.2f-%.2fs" % (phrase_start, phrase_end), previous_cost
        else:
            repaired[i + 1] = (first, next_end, next_extended, min(next_phrase_start, phrase_end), next_phrase_end)
            taker, cost = "%.2f-%.2fs" % (next_phrase_start, next_phrase_end), next_cost

        log.info(
            "phrase %s takes %d stranded word(s) at %.2f match cost: %r",
            taker,
            last - first + 1,
            cost,
            " ".join(ref_words[w][2] for w in range(first, last + 1)),
        )

    # The mirror case at the front: words the first phrase decoded but did not
    # match, with no earlier segment to weigh against. The same-ayah guard is
    # what keeps a reference range that starts an ayah or two early -- which
    # auto-detection does when a passage opens on text the Quran repeats
    # verbatim -- from having those unrecited ayahs pulled into segment one.
    if repaired:
        start, end, score, phrase_start, phrase_end = repaired[0]
        # Only back to the top of the segment's own ayah -- never into an
        # earlier one, which is how far the reference may legitimately reach.
        first = start
        while first > 0 and ref_words[first - 1][0] == ref_words[start][0]:
            first -= 1
        if first < start and start - first <= MAX_ORPHAN_WORDS and end - first + 1 <= MAX_PHRASE_WORDS:
            log.info(
                "phrase %.2f-%.2fs takes %d stranded word(s) at the start of its ayah: %r",
                phrase_start,
                phrase_end,
                start - first,
                " ".join(ref_words[w][2] for w in range(first, start)),
            )
            repaired[0] = (first, end, _match_ratio(decodes[0], ref_words, first, end), phrase_start, phrase_end)
        start = repaired[0][0]
        earlier = _read_out_before(decodes[0], ref_words, start, end, floor)
        if earlier < start:
            log.info(
                "phrase %.2f-%.2fs reads out %d word(s) of the ayah(s) before its own: %r",
                phrase_start, phrase_end, start - earlier,
                " ".join(ref_words[w][2] for w in range(earlier, start)),
            )
            repaired[0] = (earlier, end, _match_ratio(decodes[0], ref_words, earlier, end), phrase_start, phrase_end)

    # A tail the last phrase decoded badly enough to fall short of -- there is
    # no next segment to weigh it against, and nothing else can ever carry it.
    if repaired:
        start, end, score, phrase_start, phrase_end = repaired[-1]
        last = len(ref_words) - 1
        if (
            end < last
            and last - end <= MAX_ORPHAN_WORDS
            and last - start + 1 <= MAX_PHRASE_WORDS
            and all(ref_words[w][0] == ref_words[end][0] for w in range(end + 1, last + 1))
        ):
            log.info(
                "phrase %.2f-%.2fs takes %d stranded word(s) at the end of the reference: %r",
                phrase_start,
                phrase_end,
                last - end,
                " ".join(ref_words[w][2] for w in range(end + 1, last + 1)),
            )
            repaired[-1] = (
                start,
                last,
                _match_ratio(decodes[-1], ref_words, start, last),
                phrase_start,
                phrase_end,
            )

    return repaired


def _unmatched_tail(decoded: str, ref_words: list[tuple[str, int, str]], start: int, end: int) -> list[str]:
    """The read-out's tokens after the last one that matched a word of `start`..`end`."""
    tokens = [t for t in (_skeleton(x) for x in decoded.split()) if t]
    window = [_skeleton(ref_words[w][2]) for w in range(start, end + 1)]
    blocks = difflib.SequenceMatcher(None, tokens, window).get_matching_blocks()
    return tokens[max((b.a + b.size for b in blocks if b.size), default=0) :]


def _garbled_tail(decoded: str, ref_words: list[tuple[str, int, str]], start: int, end: int, limit: int) -> int:
    """How many words after `end`, up to `limit`, the read-out's unmatched tail spells -- 0 if none."""
    trailing = _unmatched_tail(decoded, ref_words, start, end)
    extra = min(len(trailing), limit - end)
    if not extra or ref_words[end + extra][0] != ref_words[end][0]:
        return 0
    spelled = "".join(_skeleton(ref_words[w][2]) for w in range(end + 1, end + 1 + extra))
    ratio = difflib.SequenceMatcher(None, "".join(trailing[:extra]), spelled).ratio()
    return extra if ratio >= MIN_REPEAT_TAIL_MATCH else 0


def _finish_before_restart(
    assignments: list[tuple[int, int, float, float, float]],
    decodes: list[str],
    ref_words: list[tuple[str, int, str]],
) -> list[tuple[int, int, float, float, float]]:
    """Carry a pass the reciter then went back over to the words its read-out garbled at its end.

    A garbled last word matches nothing, so the pass stops a word short, and
    the restart that follows covers that word -- so no word is stranded and
    `_absorb_orphan_words` never sees it. Ghafir 40:16 read `لِمَنِ الْمُلْكُ
    الْيَوُونَ` and was scripted 10-11; with no text for the first ٱلْيَوْمَ, the
    restart's لِّمَنِ was stretched four seconds back over it, and the caption
    for the first pass lost its last word.

    Judged by letters, as `_extend_over_repeated_tail` does, since a garbled
    word shares most of its letters with what was said but no whole token.
    Only a pass the next one goes back over and past, which is what makes the
    reciter's having said those words already the likely reading.
    """
    repaired = list(assignments)
    for i in range(len(repaired) - 1):
        start, end, _, phrase_start, phrase_end = repaired[i]
        next_start, next_end = repaired[i + 1][:2]
        extra = _garbled_tail(decodes[i], ref_words, start, end, next_end) if next_start <= end < next_end else 0
        if not extra:
            continue
        log.info(
            "phrase %.2f-%.2fs ends %d garbled word(s) later than it matched, before the restart: %r",
            phrase_start,
            phrase_end,
            extra,
            " ".join(ref_words[w][2] for w in range(end + 1, end + 1 + extra)),
        )
        repaired[i] = (start, end + extra, _match_ratio(decodes[i], ref_words, start, end + extra), phrase_start, phrase_end)
    return repaired


#: Why an ayah goes missing, and why nothing downstream notices.
#:
#: `assign_phrase_ranges_by_decode` gives each phrase window one range of
#: reference words, and a range never spans an ayah boundary. So when the
#: boundary detector offers no candidate between two ayahs, the window holding
#: both can only claim one of them, and the other leaves the script entirely.
#: It is not mistimed or mislabelled: `align_script` only ever sees the script,
#: so those words get no frames, no segment and no caption.
#:
#: Measured on Al-Muddaththir 74:11-30, where 17 phrase windows had to carry 20
#: ayahs: 74:13, 74:18, 74:21 and 74:29 all went this way. The read-out proves
#: they were recited -- the window keyed 74:14 read back both ayahs,
#: `وَبَنِينَ شُهُودًا وَمَهَّدْتُ لَهُ تَمْهِيدًا`. The matcher had no way to keep
#: the half it could not key.
#:
#: `_absorb_orphan_words` cannot reach these, by construction: it offers
#: stranded words to the two neighbouring segments, and both refuse a run that
#: is a whole ayah of its own, since neither may carry another ayah's text.
#: What `/align`'s ``whole`` may say: that the recording holds every ayah of its text from the start, to the end, or both.
WHOLE_TEXT = ("", "start", "end", "both")


#: The `WHOLE_TEXT` values that vouch for the text's start, and for its end.
WHOLE_FROM_START = ("start", "both")
WHOLE_TO_END = ("end", "both")


def _passed_over(first: int, last: int, reach: tuple[int, int], vouched: tuple[bool, bool]) -> bool:
    """Whether the reading stepped over the ayah of words `first`-`last`: claimed text either side, or an end ``whole`` vouches for."""
    lowest, highest = reach
    return (lowest < first or vouched[0]) and (last < highest or vouched[1])


def _stepped_over(claimed: set[int], ref_words: list[tuple[str, int, str]], whole: str) -> list[tuple[str, int, int]]:
    """(ayah, first word, last word) of every ayah the reading passed over without claiming a word of it.

    Each passage (`_passages`) is judged on its own claimed text: Al-Fatiha
    claimed before a passage that opened two ayahs early is not the reading
    stepping over them. Recited after Al-Fatiha in prayer, Al-A'raf 7:78-79 --
    word for word 7:91 and nearly 7:93, so detection opened there -- were forced
    over the ten seconds after Al-Fatiha that read as nothing, and 7:80's first
    words. ``whole`` speaks for the first passage's start and the last one's
    end, the text's own.
    """
    passage_of = _passages(ref_words)
    reach: dict[int, tuple[int, int]] = {}
    for word in claimed:
        low, high = reach.get(passage_of[word], (word, word))
        reach[passage_of[word]] = (min(low, word), max(high, word))
    skipped = []
    for verse_key, (first, last) in _ayah_bounds(ref_words).items():
        passage = passage_of[first]
        vouched = (passage == 0 and whole in WHOLE_FROM_START, passage == passage_of[-1] and whole in WHOLE_TO_END)
        if passage in reach and _passed_over(first, last, reach[passage], vouched):
            if not any(word in claimed for word in range(first, last + 1)):
                skipped.append((verse_key, first, last))
    return skipped


def _restore_skipped_ayahs(script: list[int], ref_words: list[tuple[str, int, str]], whole: str = "") -> list[int]:
    """Put back an ayah the segmentation stepped over entirely.

    Restoring the words to the script is the whole repair. Timing is decided
    afterwards by one forced alignment over the entire clip, monotonic and
    gapless over whatever it is given, so the recovered words are placed from
    the acoustics rather than from anything guessed here. It also removes the
    hole they left behind: `_fill_gaps_with_repeats` had been covering that
    audio with invented repeats of the surrounding words, which is how three
    segments of 74:22 -- two of them scoring 0.00 -- came to stand over the
    place where 74:21 was recited.

    Only ayahs the reading passes *over* are restored: ones with claimed text
    both before and after them. A reference range that overhangs either end of
    the recording is the ordinary case rather than a fault -- auto-detection
    opens a little early on passages the Quran repeats verbatim, and a clip
    routinely stops mid-passage -- and those ayahs really were not recited.
    Forcing them in would steal time from words that were.

    Unless the caller knows better: ``whole`` (`WHOLE_TEXT`) says the recording
    holds every ayah of the text from its start, to its end, or both, as a
    surah recording cut into ayahs does. Then an ayah at that end no phrase
    claimed was recited too -- Saad al-Ghamdi runs 107:6 into 107:7 and the
    phrase that holds both was claimed for 107:6 alone.
    """
    claimed = set(script)
    if not claimed:
        return script

    restored = list(script)

    for verse_key, first, last in _stepped_over(claimed, ref_words, whole):
        # Where the script first steps past this ayah is where it was skipped.
        at = next((p for p, word in enumerate(restored) if word > last), len(restored))
        restored[at:at] = range(first, last + 1)
        log.warning(
            "ayah %s was recited but no phrase claimed it -- restoring its %d word(s): %r",
            verse_key,
            last - first + 1,
            " ".join(ref_words[word][2] for word in range(first, last + 1)),
        )

    return restored

def _carries_a_word(token: str, ref_words=None, expected: int | None = None) -> bool:
    """Is this read-out token a word, or a piece of one left by a cut?

    A cut through a word leaves two kinds of debris. The tail comes back as
    orthography with no consonant in it -- `ٱلسَّيِّئَةَ` splits into `الس` and
    `َةُ`, `وَمِنْهُم` leaves `ُ`. Emptiness alone is too weak a test there: a bare
    ta-marbuta survives normalisation as a letter while being no more a word
    than a lone vowel, so what is left after removing the long vowels, the hamza
    and the ta-marbuta is what decides.

    The *head* is harder, because it is spelled like a real word -- `فَ` is a
    plausible token in isolation. What gives it away is the reference: it is the
    beginning of the word the reading is about to reach and not that word, so
    comparing it against the expected word is what separates `فَ` from
    `فَضَّلْتُكُمْ`.

    A head need not be spelled like the word it was cut from to be a piece of
    it. The boundary at 57.55s of one Al-Baqarah 2:140 fell inside `أَعْلَمُ`
    and the half left to the next window read back as `س` -- no prefix of
    anything, and a letter on its own carries no more of a word than the tail
    debris above does. So a one-letter reading is a piece unless the reference
    word really is one letter, which is how `قٓ`, `صٓ` and `نٓ` stay words.
    """
    if not re.sub(r"[اويهةء]", "", normalize_for_vocab(token)):
        return False
    if ref_words is not None and expected is not None and 0 <= expected < len(ref_words):
        piece, whole = _skeleton(token), _skeleton(ref_words[expected][2])
        if piece != whole and (whole.startswith(piece) or len(piece) == 1):
            return False
    return True


def _halves_of(tail: str, head: str, word: str) -> bool:
    """Are these the two halves a boundary left when it landed inside `word`?

    Compared unskeletoned, because the skeleton drops the very letters a cut
    leaves behind: `يَوَدّ` and `يَوَدُّوا۟` both reduce to `يود`. Each half on its
    own reads as a word, so it takes both -- the head of the word ending one
    window and its remainder opening the next -- to show the word was cut.
    """
    whole, first, second = (normalize_for_vocab(text) for text in (word, tail, head))
    if len(first) < 2 or not second or whole in (first, second):
        return False
    return whole.startswith(first) and whole.endswith(second)


def _cut_behind_the_reading(tail: list[str], following: str, after: int, ref_words=None, match_from=None) -> bool:
    """Did a boundary halve a word the reciter had gone back to?

    A restart puts the cut word behind the reading, where `_carries_a_word`
    never looks. Al-Ahzab 33:20: the reciter went back to يَوَدُّوا۟, a boundary
    fell inside it, and one window ended `يَوَدّ` while the next opened `وَدُّوا`
    and matched from لَوْ on -- so the restart was scripted a word late. The
    word a cut halved is the one just before where the next window's own match
    begins.
    """
    head = following.split()
    if not (tail and head and ref_words is not None and match_from is not None):
        return False
    resumed = match_from(following, after)
    return bool(resumed) and resumed[0] > 0 and _halves_of(tail[-1], head[0], ref_words[resumed[0] - 1][2])


def _join_cuts_a_word(tail: list[str], following: str, after: int, ref_words=None, match_from=None) -> bool:
    """Is the join between a window ending in `tail` and the next one, reading `following`, inside a word?

    Either side may be debris the cut left (see `_carries_a_word`), or, where
    the reciter had gone back, the two sides may be the halves of one word.
    """
    head = following.split()
    if tail and not _carries_a_word(tail[-1], ref_words, after):
        return True
    if head and not _carries_a_word(head[0], ref_words, after):
        return True
    return _cut_behind_the_reading(tail, following, after, ref_words, match_from)


def _cuts_a_word(decode, i: int, j: int, cursor: int, ref_words=None, match_from=None) -> bool:
    """Does a boundary inside [i, j] look like it landed inside a word?

    A cut through a word leaves half of it stranded at the edge of a window,
    and the decoder reads that half back as orthography with no consonants at
    all -- the tail of ٱلسَّيِّئَةَ came back as `َةُ`, the tail of وَمِنْهُم as
    `ُ`. Anything that normalises to nothing is that: a piece of a word, not a
    word. Its presence is what separates a boundary that broke a word from one
    that merely sits next to a word the decoder garbled -- `مُصَلًّى` read back
    as `مُصًا` is a bad decode, and merging the phrase away is the wrong repair
    for it.
    """
    at = cursor
    for step in range(i, j):
        window = decode(step, step + 1, at)
        tail = window.split()
        # The word a trailing fragment would be the beginning of is the one
        # after everything this window matched, not the one the window started
        # on -- `فَ` at the end of a window reading `وَأَنِّي فَ` is the head of
        # `فَضَّلْتُكُمْ`, two words along from where that window began.
        match = match_from(window, at) if match_from is not None else None
        after = (match[1] + 1) if match else at
        following = decode(step + 1, step + 2, after) if step + 1 < j else ""
        if _join_cuts_a_word(tail, following, after, ref_words, match_from):
            return True
        at = after
    # The window opening the *next* phrase is the other half of the last cut.
    head = decode(j - 1, j, at).split()
    return bool(head) and not _carries_a_word(head[0], ref_words, at)


def phrase_search() -> bool:
    """Whether a phrase may span more than one candidate boundary.

    On by default. Set ASR_PHRASE_SEARCH=0 to pin every candidate boundary as a
    hard split, which is what this path did before the search existed.
    """
    return (os.getenv("ASR_PHRASE_SEARCH") or "1").strip().lower() not in ("0", "false", "no")


def _said_again(match: tuple[int, int, float]) -> bool:
    """Is this window a run of the reference the reciter has just said again?

    Read off the match rather than off the audio, because the window's own
    decode is what produced the match: words that read back this well, over a
    stretch of audio of their own, were recited. Length does not come into it --
    see `MIN_SAID_AGAIN_SCORE`.
    """
    return match[2] >= MIN_SAID_AGAIN_SCORE


#: How much better, letter by letter, a run already said must read than the
#: rest of the ayah the reading stopped inside before it is taken as said
#: again: see `_finish_the_ayah`.
FINISH_AYAH_MARGIN = 0.05
#: How many unheard words the rest of that ayah may start past the cursor.
FINISH_AYAH_SKIP = 2


def _letters_ratio(tokens: list[str], corpus: list[str], start: int, end: int) -> float:
    """How well skeleton `tokens` read the reference words `start`-`end`, letter by letter."""
    return difflib.SequenceMatcher(None, " ".join(tokens), " ".join(corpus[start : end + 1]), autojunk=False).ratio()


def _finish_the_ayah(
    decoded: str, ref_words: list[tuple[str, int, str]], match: tuple[int, int, float], reached: int, said: set[int]
) -> tuple[int, int, float]:
    """`match`, or the rest of the ayah the reading stopped inside where that reads about as well.

    A window matching only words already said is a repeat -- unless the reading
    stopped in the middle of an ayah and the window reads its remaining words
    nearly as well. Word by word, one misheard letter decides it: Al-A'raf 7:86
    ends «وَٱنظُرُوا۟ كَيْفَ كَانَ عَـٰقِبَةُ ٱلْمُفْسِدِينَ», 7:84 «فَٱنظُرْ كَيْفَ
    كَانَ عَـٰقِبَةُ ٱلْمُجْرِمِينَ»; read «فَانظُرْ ... ٱلْمُفِْق» after 7:86's
    «فَكَثَّرَكُمْ», the tail scored 0.60 against 7:84's 0.88, 7:84 went on screen
    as said again and 7:86's last five words were never placed. Letter by letter
    the two are 0.84 and 0.86. The rest may start a word or two past the cursor:
    there «فَكَثَّرَكُمْ» itself was heard «فَكَسِّبُوا» and left unclaimed.
    """
    cursor = reached + 1
    if not _stopped_inside_an_ayah(ref_words, match, reached, said):
        return match
    tokens = [t for t in (_skeleton(t) for t in _vocatives_joined(decoded.split())) if t]
    corpus = _skeletons(ref_words)
    back = _letters_ratio(tokens, corpus, match[0], match[1])
    last = _ayah_end(ref_words, cursor)
    ratio, start, end = max(
        (_letters_ratio(tokens, corpus, start, end), start, end)
        for start in range(cursor, min(last, cursor + FINISH_AYAH_SKIP) + 1)
        for end in range(start, min(last, start + len(tokens) + 1) + 1)
    )
    return (start, end, ratio) if ratio >= max(MIN_ASSIGN_SCORE, back - FINISH_AYAH_MARGIN) else match


def _stopped_inside_an_ayah(ref_words: list[tuple[str, int, str]], match: tuple[int, int, float], reached: int, said: set[int]) -> bool:
    """Did the reading stop inside an ayah, unsaid words of it left, with `match` wholly behind it?"""
    cursor = reached + 1
    return (
        0 <= reached
        and match[1] < cursor < len(ref_words)
        and cursor not in said
        and ref_words[cursor][0] == ref_words[reached][0]
    )


def _goes_back_over_unsaid(match: tuple[int, int, float], reached: int, said: set[int]) -> bool:
    """Does this window go back over words the route never said, rather than ones it did?

    Going back is what a restart and a repeat are: the reciter returns to text
    already on screen. Words behind the reading that were never said are not
    that -- they are words an earlier window jumped over, and crediting a return
    into them builds a script with a later ayah wedged inside an earlier one. On
    Yusuf 12:3, a window reading `لَ عَلَيْد` placed its lone `ل` on 12:4's `لِى`,
    27 words ahead; the next window's `أَحْسَنَ ٱلْقَصَصِ ...` then counted as 12:3
    "said again" though it had never been said, and `عَلَيْكَ` fell into the hole
    between the two and left the script entirely.

    A run whose words behind the reading are mostly ones already said is still
    a restart: a window the decoder garbled leaves a few words of the first pass
    unclaimed, and the reciter going back over them is no less a repeat.
    """
    start, end, _ = match
    behind = range(start, min(end, reached) + 1)
    unsaid = sum(1 for word in behind if word not in said)
    return 2 * unsaid > len(behind)


def _keep_route(
    slot: dict[int, tuple[float, int, list, list[str]]], route: tuple[float, int, list, list[str]]
) -> None:
    """Keep a route at a boundary unless one that landed on the same word beats it.

    Rank on words explained, then on *more* phrases. A tie means both
    segmentations account for the same text equally well, and the finer one is
    the one that respects the pause the dip detector found. Segments that
    explain nothing new are suppressed before they get here rather than merged
    away here.
    """
    landed = route[2][-1][1] if route[2] else -1
    current = slot.get(landed)
    if current is None or route[:2] > current[:2]:
        slot[landed] = route


def assign_phrase_ranges_by_decode(
    pcm: np.ndarray,
    ref_words: list[tuple[str, int, str]],
    boundaries: list[float],
    decoded_phrases: list[str] | None = None,
    emission=None,
    sec_per_frame: float | None = None,
    heard_before: int = 0,
    on_phrase: Callable[[int, int], None] | None = None,
) -> list[tuple[int, int, float, float, float]]:
    """Decode each phrase, then locate what it said in the reference text.

    ``on_phrase(done, total)`` is told before each phrase is placed, for a
    caller showing how far it has got; it changes nothing about the placing.

    Each phrase gets its **own** emission rather than a slice of the whole
    clip's. That is not an optimisation -- it changes the result. NeMo's
    preprocessor normalises features across whatever window it is handed, so a
    phrase decoded on its own and the same phrase read out of a full-clip
    emission are genuinely different decodes. On the reference clip the
    full-clip read-out silently dropped both repeated phrases and returned
    empty text for one that decodes cleanly in isolation.

    A phrase may span up to `MAX_BOUNDARY_SPAN` candidate boundaries, chosen by
    search rather than fixed in advance. `detect_boundaries` calls its output
    candidates "for the search to choose from", but this path used to treat
    every one as a hard split -- so a dip inside a long madd cut a word in half,
    both halves decoded as fragments, and the word was lost. Measured on real
    recitation, loosening the dip threshold to catch a missed breath made
    results *worse* for exactly this reason (2-5 of 11 segments correct against
    6, with up to 22 reference words dropped), because every extra candidate was
    another forced cut. Being able to decline a candidate is what makes a
    generous candidate list safe.

    Segmentations are compared on reference words explained -- each phrase's
    match ratio weighted by how many words it covers -- rather than on the sum
    of the ratios, which would grow with the number of phrases and so always
    prefer splitting. Merging wins only when it genuinely matches better, and
    an exact tie keeps the finer split.
    """
    decode = span_decoder(pcm, boundaries, decoded_phrases, emission, sec_per_frame, ref_words)
    match_from = lambda text, at: match_decoded_to_range(text, ref_words, at)
    phrases = len(boundaries) - 1
    max_span = MAX_DECODE_SPAN if phrase_search() else 1

    # (boundary index, how far into the reference this route has got) -> route.
    #
    # Keying on the boundary *and* the reference position is the whole
    # correction here. It used to key on the boundary alone, which quietly made
    # the search wrong rather than merely approximate: how well a route can
    # continue depends entirely on where in the text it left off, so two routes
    # reaching the same boundary at different places are not comparable and the
    # better-scoring one must not be allowed to evict the other.
    #
    # That is exactly how a whole recitation was lost. A one-letter fragment
    # matched a word eight ayahs ahead for +0.97, which beat the honest route's
    # +0.00 at that boundary and replaced it -- and because the surviving route
    # had jumped the cursor to ayah 21, all 34 phrases that followed said text
    # now "behind" it and were dropped as explaining nothing new. Keeping both
    # routes alive lets the comparison happen where it is meaningful, at the
    # end: the honest route explains ~170 words, the poisoned one ~70.
    states: dict[int, dict[int, tuple[float, int, list, list[str]]]] = {0: {-1: (0.0, 0, [], [])}}

    for i in range(phrases):
        if on_phrase is not None:
            on_phrase(i, phrases)
        if i not in states:
            continue
        # Bounded so the extra dimension cannot make this expensive: only the
        # strongest few routes at each boundary are ever extended.
        routes = sorted(states[i].values(), key=lambda route: route[:2], reverse=True)[:BEAM_WIDTH]

        for explained, used, assignments, decodes in routes:
            # The first `heard_before` reference words were recited before the recording starts -- the ayahs
            # before a built-in reciter's passage -- so the reading starts after them, and going back over
            # them is a repeat, not text skipped. Read as new, they outscored the passage's own first
            # ayah: Al-Ajmy's 70:18, «وَجَمَعَ فَأَوْعَىٰٓ», lost to his going back over 70:15-17 after it.
            reached = assignments[-1][1] if assignments else heard_before - 1
            cursor = reached + 1
            said = {word for start, end, *_ in assignments for word in range(start, end + 1)} | set(range(heard_before))

            for j in range(i + 1, min(i + 1 + max_span, phrases + 1)):
                if j > i + 1 and not _cuts_a_word(decode, i, j, cursor, ref_words, match_from):
                    # A longer window reads back at least as well as its halves --
                    # more context, no cut words -- so a better-matching merge is
                    # never on its own a reason to drop a boundary the audio found.
                    # Left unchecked the search merges to paper over a garbled
                    # decode, which is how two correct segments either side of an
                    # audible break became one 25-second caption. Merging needs
                    # evidence the boundary itself was wrong, and a word split
                    # across it is that evidence.
                    continue
                decoded = decode(i, j, cursor)
                match = match_decoded_to_range(
                    decoded, ref_words, cursor, near_only=not carries_position(decoded), two_ayahs=j == i + 1
                )
                if match is not None and match[1] < cursor:
                    match = _finish_the_ayah(decoded, ref_words, match, reached, said)
                slot = states.setdefault(j, {})
                unclaimed = (explained, used + 1, assignments, decodes)
                if match is None or match[2] < MIN_ASSIGN_SCORE:
                    # This span explains nothing. Still a legal step -- the audio may
                    # be silence, an intro, or a du'a -- it just earns no credit.
                    candidate = unclaimed
                elif match[0] <= reached and _goes_back_over_unsaid(match, reached, said):
                    # Not a restart: these are words this route skipped. See
                    # `_goes_back_over_unsaid`.
                    candidate = unclaimed
                elif match[1] <= reached and not _said_again(match):
                    # This window reaches no further into the reference than
                    # what is already on screen, so it has nothing of its own
                    # to show -- a second reading of a window can now match
                    # text the first reading missed, and without this it
                    # becomes a one-word caption wedged between two segments
                    # that already carry that word. Leaving it unclaimed lets
                    # the audio pass give its time to whichever of them owns it.
                    #
                    # Reaching *further* is a different thing entirely and is
                    # kept: that is a restart, where the reciter goes back and
                    # carries on past where they stopped, and it is a segment
                    # in its own right. So is a whole run said a second time
                    # with the same extent, which reaches no further and is no
                    # re-read either -- see `_said_again`.
                    candidate = unclaimed
                else:
                    start, end, score = match
                    candidate = (
                        explained + score * (end - start + 1),
                        used + 1,
                        assignments + [(start, end, score, boundaries[i], boundaries[j])],
                        decodes + [decoded],
                    )
                    if start > cursor:
                        # A step that skips words may be the wrong step, and only
                        # what the later windows read can say so. Without leaving
                        # this span unclaimed as a route of its own, a wrong jump
                        # is the only way forward and nothing is left to compare
                        # it against. The route that took it can no longer claim
                        # the skipped words back (see `_goes_back_over_unsaid`),
                        # so where they were recited this one explains more.
                        _keep_route(slot, unclaimed)
                _keep_route(slot, candidate)

    _, _, assignments, decodes = max(states[phrases].values(), key=lambda route: route[:2])
    claimed = {(a[3], a[4]) for a in assignments}
    for i in range(phrases):
        window = (boundaries[i], boundaries[i + 1])
        if window not in claimed and not any(a[3] <= window[0] and window[1] <= a[4] for a in assignments):
            log.info("phrase %.2f-%.2fs matched nothing in the reference -- no segment emitted", *window)
    furthest = -1
    for (start, end, score, phrase_start, phrase_end), decoded in zip(assignments, decodes):
        log.info(
            "phrase %.2f-%.2fs -> %s:%d-%d (%.2f)%s %r",
            phrase_start,
            phrase_end,
            ref_words[start][0],
            ref_words[start][1] + 1,
            ref_words[end][1] + 1,
            score,
            " said again" if end <= furthest else "",
            decoded[:60],
        )
        furthest = max(furthest, end)

    return _finish_before_restart(
        _absorb_orphan_words(assignments, decodes, ref_words, decode, boundaries, floor=heard_before), decodes, ref_words
    )


#: The mushaf's own annotation of where a reciter may stop, which is the
#: question segmentation has to answer. `split_verse_words` glues these onto
#: the word they follow, so they arrive attached to the word they govern.
#:
#: They are *not* interchangeable, and treating them as one class was wrong in
#: both directions. Two of them forbid stopping rather than permitting it:
#:
#: * ``U+06D9`` (ۙ, لا) is lā -- do not stop, the meaning breaks if you do.
#: * ``U+06DC`` (ۜ, س) marks a saktah: a brief pause taken *without* breathing
#:   and without ending the phrase, so it is the opposite of a line ending.
#:
#: The rest permit a stop with different force, and that force decides how much
#: corroboration the audio has to supply (see `_stop_licence`).
_NEVER_STOP_MARKS = re.compile(r"[\u06D9\u06DC]")

#: ``U+06D8`` (ۘ, م) is waqf lāzim: stopping is compulsory because continuing
#: changes the meaning. Only 22 of them in the whole Quran, and at one the
#: reciter always stops -- so the least hesitation is enough to act on.
_COMPULSORY_STOP_MARK = re.compile(r"\u06D8")

#: ``U+06DB`` (ۛ, mu'ānaqa) comes in pairs and means "stop at one of these two,
#: never both": having stopped at the first, stopping at the second leaves the
#: sense incomplete. Twelve in the whole Quran.
_EITHER_OR_STOP_MARK = re.compile(r"\u06DB")

#: ``U+06D6`` (ۖ, صلى, continuing is better), ``U+06D7`` (ۗ, قلى, stopping is
#: better) and ``U+06DA`` (ۚ, ج, either is allowed). All are permission rather
#: than instruction, so each still needs the reciter's own pause to confirm it.
_WAQF_MARKS = re.compile(r"[\u06D6\u06D7\u06DA\u06DB]")

#: Unexplained audio at the end of a segment worth investigating for a repeat.
#: Every segment carries some trailing decay before the next boundary -- 1.0 to
#: 1.5s across the clips measured -- while the one phrase a reciter said twice
#: left 3.6s.
MIN_REPEAT_TAIL_SEC = 1.5

#: Skeleton characters that tail has to read back before it counts as speech
#: rather than a stray letter at the edge of a decode. The tails that are simply
#: silence read back as nothing at all; the one carrying a repeat read back
#: seven characters, against one for the closest thing to a false positive.
MIN_REPEAT_TAIL_CHARS = 3

#: Agreement between what the tail reads and the words that follow it.
MIN_REPEAT_TAIL_MATCH = 0.6


#: The least time between two utterances of the same word for it to be a real
#: repeat rather than a boundary artifact. See the restart rule in
#: `_segment_the_timeline`.
MIN_RESTART_GAP_SEC = float(os.getenv("ALIGN_MIN_RESTART_GAP_SEC", "0.30"))

#: A hole in the alignment narrower than this is ordinary word spacing.
REPEAT_GAP_SEC = float(os.getenv("ALIGN_REPEAT_GAP_SEC", "0.6"))

#: How many words a reciter may go back over when resuming. The practice is to
#: repeat the last word or two so the resumed phrase still carries its meaning;
#: allowing a long run instead lets this explain a hole with whatever fits.
MAX_REPEAT_WORDS = int(os.getenv("ALIGN_MAX_REPEAT_WORDS", "4"))

#: The aligner tends to stretch the word *before* a hole into it, swallowing
#: the onset of what was repeated. Reading a little earlier than the hole
#: recovers it: at the hole exactly, 33:22's repeated قَالُوا۟ reads back as
#: `طامُوا` and matches nothing; 0.2s earlier it reads `قَالُوا`.
REPEAT_LEAD_SEC = 0.2

#: How much of the candidate's spelling has to turn up in what was heard.
#: Measured as recall of the candidate rather than similarity between the two,
#: because the read-out of a hole carries bleed from its neighbours: against
#: `كذبقل` the correct قَالُوا۟ recalls 1.00 where plain similarity gives 0.57,
#: which is below any threshold that also rejects the wrong candidate (0.25).
MIN_REPEAT_MATCH = float(os.getenv("ALIGN_MIN_REPEAT_MATCH", "0.75"))

#: Too little read back to identify anything.
MIN_REPEAT_CHARS = 2

#: A whole phrase said twice is a different thing from going back a word or two
#: for context, and it can leave no hole at all: forced alignment must give
#: every frame to something, so instead of a gap it stretches one word over the
#: first pass. On one clip كَيْدُ was held for 8.3 seconds this way.
#:
#: Length alone cannot flag it -- madd stretches words legitimately -- so a
#: smear is only believed when the over-long word's own audio reads back as a
#: *run* of the reference, which elongation never does.
SMEAR_WORD_FACTOR = float(os.getenv("ALIGN_SMEAR_WORD_FACTOR", "4"))
MIN_SMEAR_SEC = float(os.getenv("ALIGN_MIN_SMEAR_SEC", "2.0"))
MIN_SMEAR_WORDS = 3
MAX_PHRASE_REPEAT_WORDS = int(os.getenv("ALIGN_MAX_PHRASE_REPEAT_WORDS", "8"))

#: Guard against a runaway: a recitation can be half repeats, but not twice its
#: own reference text.
MAX_REPEAT_INSERTIONS = 12


def _phrase_said_twice(
    pcm: np.ndarray,
    ref_words: list[tuple[str, int, str]],
    script: list[int],
    aligned: list[AlignedWord],
    spelling: dict[int, str],
):
    """A whole phrase recited twice, found where one word was stretched over it.

    The hole search cannot see this one. Forced alignment has to give every
    frame to some word, and where a phrase is repeated with no silence to
    separate the passes it covers the first pass by holding a single word --
    `كَيْدُ` for 8.3 seconds on one clip, rather than leaving a gap.

    A long word on its own proves nothing, since madd stretches words by
    design. What distinguishes a smear is that the word's own audio reads back
    as a *run* of the reference rather than as one elongated word.
    """
    lengths = sorted(word.end - word.start for word in aligned)
    if not lengths:
        return None
    typical = lengths[len(lengths) // 2]
    floor = max(MIN_SMEAR_SEC, SMEAR_WORD_FACTOR * typical)

    best = None
    for k, word in enumerate(aligned):
        if word.end - word.start < floor:
            continue
        chunk = pcm[int(word.start * SAMPLE_RATE) : int(word.end * SAMPLE_RATE)]
        if len(chunk) < SAMPLE_RATE // 2:
            continue
        emission = compute_emission(chunk)
        heard = "".join(_skeleton(t) for t in decode_window(emission, 0, emission.shape[1]).split())
        if len(heard) < MIN_REPEAT_CHARS:
            continue
        # The run the smear covered starts at or just before the stretched word.
        for start in range(max(0, k - 2), k + 1):
            for length in range(MIN_SMEAR_WORDS, MAX_PHRASE_REPEAT_WORDS + 1):
                if start + length > len(script):
                    break
                sequence = script[start : start + length]
                spelled = "".join(spelling[i] for i in sequence)
                if len(spelled) < MIN_REPEAT_CHARS:
                    continue
                matcher = difflib.SequenceMatcher(None, heard, spelled)
                matched = sum(block.size for block in matcher.get_matching_blocks())
                recall = matched / len(spelled)
                if recall < MIN_REPEAT_MATCH:
                    continue
                if best is None or (matched, recall) > best[:2]:
                    best = (matched, recall, start, list(sequence))
    return best


def _ayah_said_again(script: list[int], k: int, ref_words: list[tuple[str, int, str]]) -> list[list[int]]:
    """The ayah from its first word up to `script[k]`, as a repeat candidate longer than `MAX_REPEAT_WORDS`.

    Going back a word or two is one way to resume; the other is to start the
    ayah again, and that can be longer than any word-or-two limit. Ghafir 40:23
    is recited twice whole, six words, and capped at four the second pass was
    heard as مُوسَىٰ onwards and its caption lost وَلَقَدْ أَرْسَلْنَا. Only the run
    back to the ayah's own start is offered, so the cap still stops a hole from
    being explained by whatever run happens to fit.
    """
    last = script[k]
    first = last - ref_words[last][1]
    length = last - first + 1
    if not MAX_REPEAT_WORDS < length <= MAX_PHRASE_REPEAT_WORDS or k + 1 < length or first < 0:
        return []
    if ref_words[first][0] != ref_words[last][0] or ref_words[first][1] != 0:
        return []
    run = list(range(first, last + 1))
    return [run] if script[k + 1 - length : k + 1] == run else []


def _fill_gaps_with_repeats(
    pcm: np.ndarray,
    ref_words: list[tuple[str, int, str]],
    script: list[int],
    emission,
    sec_per_frame: float,
) -> tuple[list[int], list[dict]]:
    """Account for audio the script has no text for, using the words around it.

    Reciters resume by going back. Having stopped for breath they repeat the
    last word or two before carrying on, so the resumed phrase still reads
    whole -- the practice of ibtidā', and the tradition is explicit that after
    a pause you return far enough for the meaning to stand. A straight script
    has each word once, so the *first* utterance of the repeated words has no
    text to sit on, and the words around it get stretched over that audio.

    The hole is the signal, not the silence. The breath before a resumed phrase
    is often far too short to register as a pause: for the قَالُوا۟ of 33:22,
    recited twice, no dip threshold offers a boundary between the two
    utterances, yet the hole between them is 1.43s wide.

    Candidates are read rather than scored acoustically, which is the part the
    earlier attempt got wrong. Against the clip-wide emission these frames
    carry ~0.99 blank probability despite plainly containing speech, so every
    candidate scores *worse than silence* -- the correct قَالُوا۟ here scores
    -22.6 against it. Decoding the hole on its own emission answers the same
    question directly, because NeMo normalises features over whatever window it
    is handed.
    """
    applied: list[dict] = []
    # Parallel to `script`: True where this pass put a word back because the
    # audio says it was recited again. A backward step at one of these is a
    # repeat that has already been verified acoustically, which is a different
    # thing from two windows of the assignment search claiming the same word.
    inserted = [False] * len(script)
    aligned, _ = align_script(emission, ref_words, script, sec_per_frame)
    limit = 2 * len(ref_words)
    spelling = {i: "".join(_skeleton(t) for t in ref_words[i][2].split()) for i in range(len(ref_words))}

    for _ in range(MAX_REPEAT_INSERTIONS):
        if len(script) >= limit:
            log.warning("repeat detection stopped: script grew to %d words from %d", len(script), len(ref_words))
            break

        best = None  # (matched chars, recall, insert_at, sequence)
        carried_on = None  # the same, for words the reciter went on to before going back
        for k in range(len(aligned) - 1):
            if aligned[k + 1].start - aligned[k].end <= REPEAT_GAP_SEC:
                continue
            start_at = max(0.0, aligned[k].end - REPEAT_LEAD_SEC)
            chunk = pcm[int(start_at * SAMPLE_RATE) : int(aligned[k + 1].start * SAMPLE_RATE)]
            if len(chunk) < SAMPLE_RATE // 4:
                continue
            hole_emission = compute_emission(chunk)
            heard = "".join(
                _skeleton(t) for t in decode_window(hole_emission, 0, hole_emission.shape[1]).split()
            )
            if len(heard) < MIN_REPEAT_CHARS:
                continue

            for length in range(1, MAX_REPEAT_WORDS + 1):
                runs = []
                if k + 1 - length >= 0:  # the words just recited, said again
                    runs.append(script[k + 1 - length : k + 1])
                if k + 1 + length <= len(script):  # a run-up to the words about to be recited
                    runs.append(script[k + 1 : k + 1 + length])
                if length == MAX_REPEAT_WORDS:
                    runs += _ayah_said_again(script, k, ref_words)
                ahead = _carried_on(script, k, length, len(ref_words))
                if ahead:
                    runs.append(ahead)
                for sequence in runs:
                    spelled = "".join(spelling[i] for i in sequence)
                    if len(spelled) < MIN_REPEAT_CHARS:
                        continue
                    matcher = difflib.SequenceMatcher(None, heard, spelled)
                    matched = sum(block.size for block in matcher.get_matching_blocks())
                    recall = matched / len(spelled)
                    if recall < MIN_REPEAT_MATCH:
                        continue
                    # More of the candidate actually heard wins, so a longer
                    # real repeat beats a short one that merely fits.
                    if sequence is ahead:
                        if carried_on is None or (recall, matched) > (carried_on[1], carried_on[0]):
                            carried_on = (matched, recall, k + 1, list(sequence))
                    elif best is None or (matched, recall) > best[:2]:
                        best = (matched, recall, k + 1, list(sequence))

        # Going on and then back is more usual than going back twice running,
        # and a longer repeat outscores it on matched letters partly by the
        # tail of the word before, which the hole's lead takes in. So where
        # the words that come next fit the hole better, they are what it held.
        # Ar-Ra'd 13:11: «سُوٓءًا فَلَا» was read short of مَرَدَّ لَهُۥ, and the
        # hole after it -- 'لا مَرَدَّ ل' -- was filled with a third فَلَا مَرَدَّ
        # لَهُۥ at 83% rather than the مَرَدَّ لَهُۥ it heard whole.
        if carried_on is not None and (best is None or carried_on[1] > best[1]):
            best = carried_on

        if best is None:
            best = _phrase_said_twice(pcm, ref_words, script, aligned, spelling)
        if best is None:
            break

        matched, recall, insert_at, sequence = best
        spoken = " ".join(ref_words[i][2] for i in sequence)
        log.info(
            "repeat at %.1fs: %d word(s) recited again (%.0f%% of their spelling heard) -- %r",
            aligned[insert_at - 1].end,
            len(sequence),
            recall * 100,
            spoken,
        )
        applied.append(
            {
                "atSeconds": round(aligned[insert_at - 1].end, 2),
                "words": len(sequence),
                "match": round(recall, 2),
                "text": spoken,
            }
        )
        script = script[:insert_at] + sequence + script[insert_at:]
        inserted = inserted[:insert_at] + [True] * len(sequence) + inserted[insert_at:]
        aligned, _ = align_script(emission, ref_words, script, sec_per_frame)

    return script, applied, inserted


def _carried_on(script: list[int], k: int, length: int, words: int) -> list[int] | None:
    """The `length` words after `script[k]`, when the reciter goes back right after it -- or None.

    A hole just before a restart may be the reciter carrying the phrase on
    before going back over it, not saying something again.
    """
    if k + 1 >= len(script) or script[k + 1] > script[k] or script[k] + length >= words:
        return None
    return list(range(script[k] + 1, script[k] + 1 + length))


#: Tanween, and the vowels whose absence leaves a letter sākin.
_TANWEEN = "\u064B\u064C\u064D"
_VOWELS = "\u064E\u064F\u0650"

#: What a nūn sākinah or tanween does to the letter that follows it. Every one
#: of these is realised as a *held nasal* across the join -- idghām with
#: ghunnah into ي ن م و, iqlāb into ب, and ikhfā' before the fifteen. A mīm
#: sākinah does the same before م and ب.
_GHUNNAH_AFTER_NOON = set("يومنب") | set("تثجدذزسشصضطظفقك")
_GHUNNAH_AFTER_MEEM = set("مب")


#: A word ending in a madd letter, before a word opening on hamza, is madd
#: munfasil: the vowel is held across the join for several counts. Like a
#: ghunnah it is sustained sound rather than silence, and the aligner leaves it
#: as a gap -- وَٱغْفِرْ لَنَآ ۖ إِنَّكَ shows 0.88s of it without one quiet frame,
#: which was enough for a stop mark to put a caption boundary mid-phrase.
# Alef appears both bare (with a separate maddah sign) and precomposed.
_MADD_TAIL = "\u0627\u0622\u0648\u064A\u0649"
_MADDAH = "\u0653"
_HAMZA_HEAD = "\u0621\u0622\u0623\u0625\u0627\u0649"


def _madd_across_junction(first: str, second: str) -> bool:
    """Is a long vowel held from one word into the next (madd munfasil)?"""
    letters = [c for c in first if "\u0621" <= c <= "\u064A"]
    opening = [c for c in second if "\u0621" <= c <= "\u064A"]
    if not letters or not opening:
        return False
    if letters[-1] not in _MADD_TAIL:
        return False
    # The maddah sign is the unambiguous case; a bare madd letter before hamza
    # is the same rule, so both count.
    return opening[0] in _HAMZA_HEAD or _MADDAH in first


def _sustained_junction(first: str, second: str) -> bool:
    """Does the recitation itself hold a sound across this join?

    Either a ghunnah or a madd. Both are sustained voice rather than silence,
    both leave a gap in the alignment, and neither is the reciter stopping.
    """
    return _held_nasal_junction(first, second) or _madd_across_junction(first, second)


def _held_nasal_junction(first: str, second: str) -> bool:
    """Does tajweed hold a nasal across the join between these two words?

    This is the reason no acoustic test could tell a stop from a continuation.
    A ghunnah is a nasal hum held for about two counts: quiet, flat, and
    sustained -- the same shape as silence to anything measuring level, and
    energy, a neural VAD and the alignment gap all read it as a pause. But the
    reciter never stopped; they were still saying the word.

    It is not audible as a break and it is entirely predictable from the text,
    so the text is what settles it. `لَكُم مِّنَ` merges two mīms into one held
    nasal, and `بِكَلِمَـٰتٍ فَأَتَمَّهُنَّ` hides the tanween's nūn behind one -- both
    of which were being read as stops and splitting a phrase mid-word.

    A reciter may still stop at such a join if they choose, since stopping is
    allowed at any word end. This only says that the quiet found *there* is
    explained by the recitation itself, so it takes more than the usual
    evidence to call it a stop.
    """
    letters = [c for c in first if "\u0621" <= c <= "\u064A"]
    if not letters:
        return False
    last = letters[-1]
    tail = first[first.rfind(last) + 1 :]
    voweled = any(c in _VOWELS for c in tail)
    opening = [c for c in second if "\u0621" <= c <= "\u064A"]
    if not opening:
        return False
    head = opening[0]

    if any(c in _TANWEEN for c in first):
        return head in _GHUNNAH_AFTER_NOON
    if last == "\u0646" and not voweled:            # nūn sākinah
        return head in _GHUNNAH_AFTER_NOON
    if last == "\u0645" and not voweled:            # mīm sākinah
        return head in _GHUNNAH_AFTER_MEEM
    return False


def _stop_licence(text: str) -> str:
    """What the mushaf says about stopping after this word.

    ``"never"``   -- lā or a saktah: stopping breaks the sense, so no line ends here.
    ``"always"``  -- waqf lāzim: the reciter stops, so the least hesitation confirms it.
    ``"paired"``  -- mu'ānaqa: allowed, but only at one of the pair.
    ``"allowed"`` -- an ordinary permitted stop, needing the reciter's own pause.
    ``"none"``    -- no mark; only real silence can end a line here.
    """
    if _NEVER_STOP_MARKS.search(text):
        return "never"
    if _COMPULSORY_STOP_MARK.search(text):
        return "always"
    if _EITHER_OR_STOP_MARK.search(text):
        return "paired"
    if _WAQF_MARKS.search(text):
        return "allowed"
    return "none"


def _extend_over_repeated_tail(
    segments: list[Segment],
    spans: list[list[AlignedWord]],
    ref_words: list[tuple[str, int, str]],
    pcm: np.ndarray,
) -> list[Segment]:
    """Carry a segment over words it recited a second time at its own end.

    A reciter finishing a phrase often says its closing words again before
    going on, so the same text belongs to two consecutive segments. A
    straight-line reference cannot express that, and the second utterance --
    quieter and quicker than the first -- is read back too poorly for ordinary
    matching to find: `أَن طَهِّرَا` came back as `وَ عِنَبًاطَهِّرًا`, which shares no
    whole word with the reference and scores 0.00.

    So the comparison is by character rather than by word. Garbling scrambles
    which letters land in which token but leaves most of the letters, and
    `وعنبطهر` against `نطهر` agrees on four of them. That is enough to say what
    was said without needing the decode to be legible.

    Scored against the reference this way rather than acoustically, because the
    acoustic test cannot answer it: the clip-wide emission puts ~0.99 blank
    probability on these frames despite -16.5 dB of audio, and against the
    phrase's own emission the correct longer script still aligns worse than the
    incomplete short one.
    """
    index_of = {(key, position): i for i, (key, position, _) in enumerate(ref_words)}
    out: list[Segment] = []

    for position, (segment, span) in enumerate(zip(segments, spans)):
        out.append(segment)
        if not span:
            continue
        spoken_until = max(word.end for word in span)
        # Up to where the next segment's first word begins -- the whole of the
        # audio no word accounts for. Not `segment.end`: segments are made to
        # meet later, and measuring against a boundary that has already been
        # closed leaves only half the gap to read.
        following = next((s for s in spans[position + 1 :] if s), None)
        unclaimed_until = min(s.start for s in following) if following else segment.end
        if unclaimed_until - spoken_until < MIN_REPEAT_TAIL_SEC:
            continue
        last = index_of.get((segment.verse_key, segment.end_word))
        if last is None:
            continue

        chunk = pcm[int(spoken_until * SAMPLE_RATE) : int(unclaimed_until * SAMPLE_RATE)]
        if len(chunk) < SAMPLE_RATE // 4:
            continue
        emission = compute_emission(chunk)
        heard = "".join(_skeleton(t) for t in decode_window(emission, 0, emission.shape[1]).split())
        if len(heard) < MIN_REPEAT_TAIL_CHARS:
            continue

        best = None
        for length in range(1, MAX_ORPHAN_WORDS + 1):
            sequence = list(range(last + 1, last + 1 + length))
            if sequence[-1] >= len(ref_words) or ref_words[sequence[-1]][0] != segment.verse_key:
                break
            spelled = "".join(_skeleton(ref_words[i][2]) for i in sequence)
            ratio = difflib.SequenceMatcher(None, heard, spelled).ratio()
            if best is None or ratio > best[0]:
                best = (ratio, sequence)

        if best is None or best[0] < MIN_REPEAT_TAIL_MATCH:
            continue
        ratio, sequence = best
        log.info(
            "phrase %.2f-%.2fs says %d more word(s) in its last %.1fs than its text covered (%.2f): %r",
            segment.start,
            segment.end,
            len(sequence),
            unclaimed_until - spoken_until,
            ratio,
            " ".join(ref_words[i][2] for i in sequence),
        )
        out[-1] = Segment(
            verse_key=segment.verse_key,
            start_word=segment.start_word,
            end_word=ref_words[sequence[-1]][1],
            start=segment.start,
            # It was still reciting right up to the next segment, so it should
            # still be on screen: this is a caption that ended too early, not
            # only one missing words.
            end=round(unclaimed_until, 3),
            score=segment.score,
            is_restart=segment.is_restart,
            checks=segment.checks,
        )

    return out


# ---------------------------------------------------------------------------
# Segmentation from the aligned timeline
# ---------------------------------------------------------------------------

#: Evidence a decoded phrase must carry before it is allowed to say anything
#: about *where* in the reference the reciter is. See `carries_position`.
MIN_ANCHOR_TOKENS = 2
MIN_ANCHOR_CHARS = 4


#: A pause on a stop mark only has to be long enough to be deliberate; the
#: mark carries the rest of the decision. Expressed against the clip's own
#: word gaps so it travels across reciters and tempos.
#:
#: At 1.5 and 0.30s a gap of 0.32s on a mark broke the line where the reciter
#: ran on: test_this.mp3's مَوْلَىٰكُمْ ۖ, and Abdullah Al-Mousa's ذَٰلِكَ ۚ (4:153)
#: and ٱلظَّنِّ ۚ (4:157), whose stops at a mark are 0.48s and longer. Raised, the
#: ground-truth clips went 444 to 449 of 504, none worse.
WAQF_PAUSE_FACTOR = float(os.getenv("ALIGN_WAQF_PAUSE_FACTOR", "2.25"))
MIN_WAQF_PAUSE_SEC = float(os.getenv("ALIGN_MIN_WAQF_PAUSE_SEC", "0.36"))

#: How far below the clip's own speech level counts as "not making sound".
#:
#: Measured against the speech level rather than as a rank over the clip, so
#: that trimming a recording does not change where it splits. A rank moves with
#: whatever else is in the file -- on one recording p16 sat at -18.0 dB over the
#: whole 308s and -17.0 dB over a 96s excerpt of it, enough to segment identical
#: audio differently. The speech level barely moves between the two (-10.1 dB
#: against -10.0 dB), being a property of the reciter and the room rather than
#: of how much was kept.
QUIET_DROP_DB = float(os.getenv("ALIGN_QUIET_DROP_DB", "10"))

#: The drop above is how far a reciter's stops fall in most rooms, not in
#: every one. In a reverberant recording they never get that quiet: on
#: Abdullah_Almusa.mp3 (Ali 'Imran 3:187-195) the ayah-end stops -- stops the
#: reciter certainly took -- bottom out 8.4 dB under the speech level, so not
#: one pause inside an ayah could register and four real stops were run
#: together. Every other clip here stops 12.7 dB down or further. So each clip
#: is first asked how quiet its own ayah ends get, and where that is shallower
#: than the drop, the drop follows it down to this margin above it. Where the
#: ayah ends do reach the drop, nothing changes: lowering it for every clip
#: instead (to 8 or 9 dB) helped this one and broke stops in three others.
STOP_LEVEL_MARGIN_DB = float(os.getenv("ALIGN_STOP_LEVEL_MARGIN_DB", "0.5"))

#: The fewest stops -- ayah ends and restarts -- a clip's stop level is read
#: from. Fewer, and one odd join -- a reciter running straight on into the
#: next ayah -- would set it.
MIN_CALIBRATION_STOPS = 3

#: However shallow a clip's stops, a pause still has to be this far under its
#: speech level. Above it, the dips inside words would start to count.
MIN_QUIET_DROP_DB = 6.0

#: Quiet either side of a brief interruption is one pause. Drawing breath in
#: the middle of a silence is audible, so the run of quiet frames breaks in two
#: -- on one clip a plain 0.88s pause came back as 24 quiet frames out of 46
#: whose longest unbroken run was 0.16s, and was discarded for missing 0.18s by
#: a single frame. Joining across a gap this short recovers it without joining
#: anything a word could fit inside.
QUIET_MERGE_SEC = float(os.getenv("ALIGN_QUIET_MERGE_SEC", "0.12"))

#: How quiet, as a rank over the clip's own level, a stop mark's gap must get
#: somewhere for that gap to count as the reciter hesitating there.
#:
#: Deliberately a low demand -- one 20ms frame quieter than 70% of the clip --
#: because a real stop in a reverberant room need not go quiet: وَرَسُولُهُۥ ۚ
#: bottoms out at the 12th percentile. A vowel held across the join does not
#: dip at all. On the two Ash-Shura clips here بِهَا ۖ and بَيْنَنَا ۖ were
#: sustained straight into the next word, leaving 0.40s and 0.48s between the
#: aligned words that never fell below the 38th and 52nd percentiles. Across
#: every mark cut on the thirteen ground-truth clips, all 37 the reciter
#: really stopped at reached the 18th or lower.
#:
#: A rank, although `QUIET_DROP_DB` explains why ranks shift with trimming,
#: because in dB against the speech level the two groups sit only 2.2 dB apart
#: while 30 leaves 12 points to one side and 8 to the other. Fitted on two
#: false cuts; a third ground-truth file that lands between them should move it.
MARK_GAP_QUIET_PERCENTILE = float(os.getenv("ALIGN_MARK_GAP_QUIET_PERCENTILE", "30"))

#: How far short of a word's end a silence may stop and still be read as
#: following that word. Beyond this the word is plainly still being said after
#: the quiet, so the quiet is inside it rather than at the join.
#:
#: Tight, because a word can hold real silence inside itself. A shadda on a
#: stop consonant is a held closure: the vocal tract is shut and nothing comes
#: out, so it reads as quiet with the word still to come. The بّ of رَبَّنَا in
#: 25:65 measures 0.34s of it, released in a burst 30 dB louder, with 0.19s of
#: word left after -- and at 0.25 that passed for a stop and put a caption
#: break where the reciter never paused.
MAX_PAUSE_INSET = float(os.getenv("ALIGN_MAX_PAUSE_INSET", "0.10"))

#: The same allowance where the reciter stopped at a mark on a word ending in a
#: short vowel. Stopping drops that vowel -- وَبَيْنَكُمُ ۖ is said وَبَيْنَكُمْ --
#: but the reference still spells it, so the aligner has to put the ـُ somewhere
#: and puts it after the silence. On Ash-Shura 42:15 that left 0.19s of "word"
#: after a 0.74s stop, the stop read as quiet inside the word, and the next
#: phrase joined this caption. A held closure has no mark to stand on, so the
#: case `MAX_PAUSE_INSET` guards against is untouched.
MAX_WAQF_VOWEL_INSET = float(os.getenv("ALIGN_MAX_WAQF_VOWEL_INSET", "0.25"))

#: Final short vowels, and the tanwin that is dropped with them, at a stop. The
#: fathatan is left out: a stop turns it into a long ā that is still said.
_DROPPED_AT_WAQF = "\u064c\u064d\u064e\u064f\u0650"


def _drops_a_vowel_at_waqf(text: str) -> bool:
    """Whether the word ends in a vowel a reciter stopping on it does not say."""
    letters = re.sub(r"[\u06D6-\u06DC\s]", "", text)
    return bool(letters) and letters[-1] in _DROPPED_AT_WAQF

#: Quiet shorter than this is the ordinary articulation gap between two words,
#: not a stop.
MIN_PAUSE_SEC = float(os.getenv("ALIGN_MIN_PAUSE_SEC", "0.18"))

#: How long the reciter must stop for at a place the mushaf marks. Lower than
#: the unmarked bar because less hesitation is needed to mean it there -- but a
#: mark alone never ends a line. The reciter's own voice decides.
MIN_MARKED_PAUSE_SEC = float(os.getenv("ALIGN_MIN_MARKED_PAUSE_SEC", "0.18"))

#: How long the reciter must stop for it to end a line with no waqf mark
#: licensing it. A reciter may stop anywhere, not only where the mushaf marks
#: it, so this is not a high bar -- it is the same "they actually stopped"
#: threshold as `MIN_RESTART_GAP_SEC`, which is the point: a stop is a stop,
#: whether the reciter then repeats a word or starts a new line.
#:
#: Lowering it to 0.18 scores better on the reference clip (11/11 against 9/11)
#: and is still the wrong setting: it splits `ٱلْأَنْهَـٰرُ` into a caption of its
#: own on another recording, and makes the same passage segment differently
#: depending on how much audio surrounds it. Marginal decisions are where the
#: two disagree, so the bar is kept above them.
#:
#: At 0.34 a reverberant room's dip inside a phrase passed for a stop: Abdullah
#: Al-Mousa's 4:154 broke after بِمِيثَـٰقِهِمْ on 0.34s, where he ran on. At 0.38
#: the ground-truth clips went 449 to 452 of 504, none worse; at 0.44 test.mp3
#: and Al-Hadid lost real stops.
MIN_UNMARKED_PAUSE_SEC = float(os.getenv("ALIGN_MIN_UNMARKED_PAUSE_SEC", "0.38"))

#: The studio's "fewer / more screen breaks" setting: how far it moves every
#: bar for calling a pause a stop -- both pause bars and the stop mark's gap.
#:
#: A setting rather than a better rule, because the misses left at the bars are
#: judgement calls the audio does not settle. test.mp3 stops at the unmarked
#: وَرَسُولُهُۥ on 0.22s of quiet and test5 at ٱلْأَرْضِ on 0.24s, while other
#: clips run straight on over 0.24-0.26s; the WhatsApp voice note takes a 0.58s
#: breath at جَعَلَ that its ground truth does not count as a stop.
#:
#: Measured over the 18 ground-truth clips (229 captions, 212/230 exact):
#: "more" makes 244 captions and catches both of those stops, at 209/230;
#: "fewer" makes 217 and drops the breath, at 197/230. The ground truth is one
#: person's taste, so a lower score here is the setting working, not failing.
BREAK_SCALES = {"fewer": 1.75, "normal": 1.0, "more": 0.6}

#: How much more silence it takes to call a stop where tajweed already holds a
#: nasal across the join. Enough to cover the ghunnah itself and no more: on one
#: clip the held nasals measure 0.00s and 0.30s of quiet where the reciter did
#: not stop, against 0.72s at a join carrying the same rule where they did.
#: See `_held_nasal_junction`.
NASAL_JUNCTION_FACTOR = float(os.getenv("ALIGN_NASAL_JUNCTION_FACTOR", "2"))

#: The longest join a held nasal can be the explanation for.
#:
#: A ghunnah is held about two counts and a madd a little longer, so it can lie
#: under a short join -- but not under any join at all, which is what doubling
#: the bar with no ceiling amounted to. Ghafir 40:39 stops on `مَتَـٰعٌ` before
#: `وَإِنَّ`, a tanween into و and so a ghunnah join by the letters, and left a
#: **1.04s** hole with 0.56s of quiet in it; nothing is held for that long, and
#: the raised bar kept a plain stop inside one caption with the rest of the
#: ayah. Stopping there drops the tanween that makes it a ghunnah join at all.
#:
#: The joins the rule exists for are far shorter: 0.48s at `لَكُم مِّنَ`, and the
#: 0.5s the rules suite holds it to. Set above those and below a stop.
MAX_NASAL_JOIN_SEC = float(os.getenv("ALIGN_MAX_NASAL_JOIN_SEC", "0.7"))

#: Words a caption may not end on, because the next word is what completes them.
#:
#: The reciter's own silence decides an unmarked break, and it should: a stop
#: is a stop whether the mushaf marks it or not. What silence is *not* evidence
#: about is where a sentence can end, and on a hesitant reading the two come
#: apart. On one voice note there is 1.02s of true silence between أَن and
#: يَذَّكَّرَ, and 0.56s between ٱلَّذِينَ and يَمْشُونَ -- genuine stops, in a
#: file whose floor is digital silence rather than room tone -- at two places no
#: reader would end a line.
#:
#: Relative pronouns, the أن/إن family and the prepositions are the words that
#: cannot stand last: whatever follows them is what they govern. Measured
#: against every ground-truth file in `scripts/`, this costs nothing -- of the
#: 70 mid-ayah breaks they ask for, 39 are at a mushaf mark and all 31 of the
#: rest end on a noun or a verb. Not one ends on a word in this set.
#:
#: Only the unmarked break consults it. A waqf mark is the mushaf saying the
#: sense is complete, and it never falls on one of these anyway.
#:
#: Compared after `normalize_for_vocab`, so orthography does not matter. Two
#: words that belong here by sense are deliberately absent, because folding
#: puts them on top of a word that does end phrases: عَلَىٰ onto عَلِىٌّ, and
#: كَأَنَّ onto كَانَ. Blocking those would cost more than the pair is worth.
_CANNOT_END_A_PHRASE = {
    # Relative pronouns -- the clause they open is still to come.
    "الذي", "التي", "الذين", "اللذان", "اللذين", "اللتان", "اللتين",
    "اللاتي", "اللائي", "اللواتي",
    # Particles waiting on the clause they govern. "ان" is أَن, أَنَّ, إِن and
    # إِنَّ, which all reduce to it; ءَانٍ keeps its hamza and does not.
    "ان", "لكن", "لعل", "ليت", "لو", "لولا", "كي",
    # Prepositions, waiting on the noun they govern.
    "في", "من", "عن", "الي", "حتي", "مع", "لدي",
}


def _completed_by_what_follows(text: str) -> bool:
    """Would ending a caption here leave a word hanging on the next one?"""
    return normalize_for_vocab(text) in _CANNOT_END_A_PHRASE


def quiet_spans(pcm: np.ndarray, window_sec: float = 0.02, drop: float = QUIET_DROP_DB) -> list[tuple[float, float]]:
    """Stretches where the reciter is not making sound.

    An unmarked break is corroborated against *this*, not against holes in the
    alignment: a hole means the path had no text for those frames, which is
    what a repeated phrase or a smeared word looks like, and measured on real
    recitation those holes contain speech at 68-132% of average level.

    A rank rather than a level, because how quiet a recording gets between
    phrases is mostly a property of the room. On two clips here the same
    absolute drop found 28 pauses in one and 4 in the other, and the second was
    not the one that paused less -- it was the reverberant one, whose real
    stops never fall as far. `detect_boundaries` uses the same idea for the
    same reason; this is a separate, tighter setting because it is deciding
    rather than offering candidates.
    """
    hop = max(1, int(window_sec * SAMPLE_RATE))
    frames = np.array(
        [np.sqrt(np.mean(pcm[i : i + hop] ** 2) + 1e-12) for i in range(0, max(1, len(pcm) - hop), hop)]
    )
    if not len(frames):
        return []
    db = 20 * np.log10(frames + 1e-12)
    threshold = float(np.percentile(db, 70)) - drop

    runs: list[tuple[float, float]] = []
    run: int | None = None
    for i, hushed in enumerate(db < threshold):
        if hushed and run is None:
            run = i
        elif not hushed and run is not None:
            runs.append((run * window_sec, i * window_sec))
            run = None
    if run is not None:
        runs.append((run * window_sec, len(db) * window_sec))

    # Join runs a breath broke apart, then keep what is long enough to be a stop.
    merged: list[list[float]] = []
    for begin, end in runs:
        if merged and begin - merged[-1][1] <= QUIET_MERGE_SEC:
            merged[-1][1] = end
        else:
            merged.append([begin, end])
    return [(a, b) for a, b in merged if b - a >= MIN_PAUSE_SEC]


def _known_stops(aligned: list[AlignedWord], script: list[int] | None):
    """Each join the reciter certainly stopped at: every ayah end, and with `script` every restart."""
    for i, (word, nxt) in enumerate(zip(aligned, aligned[1:])):
        went_back = script is not None and i + 1 < len(script) and script[i + 1] <= script[i]
        if word.verse_key != nxt.verse_key or went_back:
            yield word, nxt


def _stop_level(db: np.ndarray, word: AlignedWord, nxt: AlignedWord, window_sec: float, quietest: int) -> float | None:
    """The level the quietest stretch of a known stop between two words stays under, or None if too short to read."""
    lo = max(0, int((word.end - 0.3) / window_sec))
    hi = max(int((nxt.start + 0.1) / window_sec), lo + quietest + 5)
    stop = np.sort(db[lo:hi])
    return float(stop[quietest - 1]) if len(stop) >= quietest else None


def calibrated_drop(
    pcm: np.ndarray, aligned: list[AlignedWord], window_sec: float = 0.02, script: list[int] | None = None
) -> float:
    """How far under this clip's speech level its own stops fall -- see `STOP_LEVEL_MARGIN_DB`.

    Read at the ayah ends, and with `script` at the restarts too, from shortly
    before the last word is placed to end until just after the next begins,
    since the aligner often stretches a word over the silence that follows it.
    A stop's level is the one its quietest 0.2s stays under, which is the
    shortest pause `quiet_spans` keeps.

    A restart is as certain a stop as an ayah end -- going back means having
    stopped -- and a short passage may have too few ayah ends to judge by, so
    there the restarts make up the count. On
    Fussilat 41:30-31 there is one, so the clip kept the usual 10 dB its
    reverberant room never reaches, and the reciter's three returns, each a
    stop 8.3-9.7 dB down, told it nothing.
    """
    hop = max(1, int(window_sec * SAMPLE_RATE))
    frames = np.array(
        [np.sqrt(np.mean(pcm[i : i + hop] ** 2) + 1e-12) for i in range(0, max(1, len(pcm) - hop), hop)]
    )
    if not len(frames):
        return QUIET_DROP_DB
    db = 20 * np.log10(frames + 1e-12)
    speech = float(np.percentile(db, 70))
    quietest = int(round(MIN_PAUSE_SEC / window_sec))
    ayah_ends: list[float] = []
    restarts: list[float] = []
    for word, nxt in _known_stops(aligned, script):
        level = _stop_level(db, word, nxt, window_sec, quietest)
        if level is not None:
            (ayah_ends if word.verse_key != nxt.verse_key else restarts).append(level - speech)
    # The restarts only make up a shortfall. Where the ayah ends are enough on
    # their own they decide, as they always have: folding a long passage's
    # restarts in as well moved Abdullah_Almusa.mp3's depth and cost it two
    # captions it had right.
    levels = ayah_ends if len(ayah_ends) >= MIN_CALIBRATION_STOPS else ayah_ends + restarts
    if len(levels) < MIN_CALIBRATION_STOPS:
        return QUIET_DROP_DB
    reached = -float(np.median(levels)) - STOP_LEVEL_MARGIN_DB
    return max(MIN_QUIET_DROP_DB, min(QUIET_DROP_DB, reached))


def hushes(pcm: np.ndarray, window_sec: float = 0.02) -> list[tuple[float, float]]:
    """Every moment, however brief, quieter than `MARK_GAP_QUIET_PERCENTILE` of the clip."""
    hop = max(1, int(window_sec * SAMPLE_RATE))
    frames = np.array(
        [np.sqrt(np.mean(pcm[i : i + hop] ** 2) + 1e-12) for i in range(0, max(1, len(pcm) - hop), hop)]
    )
    if not len(frames):
        return []
    db = 20 * np.log10(frames + 1e-12)
    return [(a, b) for a, b in _runs_below(db, window_sec, float(np.percentile(db, MARK_GAP_QUIET_PERCENTILE)))]


def _held_through(start: float, end: float, hush: list[tuple[float, float]] | None) -> bool:
    """Was sound kept up over the whole of this gap? Unknown without a level to read."""
    return hush is not None and not any(a < end and b > start for a, b in hush)


#: How long before the voice resumes a caption change comes, inside the silence it is seated in: see `_close_gaps`.
JOIN_LEAD_SEC = 0.1
#: A silence between two segments longer than this is left open, with no
#: caption over it, so the studio can shade it Not Quran: it does once a
#: stretch is 4 s after a 0.3 s margin either side (`src/lib/nonRecitation.ts`).
#: Closed, the caption before it ran on over it -- Al-Fatiha's 1:7 over the
#: seven silent seconds before Al-A'raf 7:80. Only a measured silence, never
#: the gap between two words as aligned: the aligner ends a word where its long
#: final vowel starts, and Al-Sarawi's «ٱلْحَـٰكِمِينَ» ending 7:87 was placed
#: four seconds short of its end, a gap that held his voice. What is heard
#: before a silence, such as an amin, stays under the caption.
OPEN_GAP_SEC = 4.6


def _join_in(gap_start: float, gap_end: float, quiet: list[tuple[float, float]]) -> tuple[float, float]:
    """Where the caption before a gap ends and the one after starts: see `_close_gaps`."""
    # The quiet actually lying between them, if any. The longest one, so a
    # breath broken into two short dips is judged on the real pause rather
    # than on whichever came first.
    overlaps = [(max(s, gap_start), min(e, gap_end)) for s, e in quiet if min(e, gap_end) > max(s, gap_start)]
    if not overlaps:
        # Words that run together with no measured quiet between them --
        # splitting the difference is as good as anything.
        middle = round((gap_start + gap_end) / 2, 3)
        return middle, middle
    start, end = max(overlaps, key=lambda span: span[1] - span[0])
    if end - JOIN_LEAD_SEC - start > OPEN_GAP_SEC:
        return round(start, 3), round(end - JOIN_LEAD_SEC, 3)
    middle = round(max((start + end) / 2, end - JOIN_LEAD_SEC), 3)
    return middle, middle


def _close_gaps(
    segments: list[Segment], duration: float, pauses: list[tuple[float, float]] | None = None
) -> list[Segment]:
    """Make consecutive segments meet, so a caption never blinks out.

    Runs *after* `_extend_over_repeated_tail`, and has to. Closing first hides
    the very evidence that pass reads: it looks at the audio between a
    segment's last aligned word and the next segment's first, and once the two
    have been made to meet in the middle only half of that is left. Decoding
    that half of one gap gave `وَامٌ وَاقب`, which matches nothing, where the
    whole gap reads `عِلَف طَهِّرًا` and matches at once.

    Where the two meet is decided by the audio when it can be. Splitting the
    gap down the middle sounds fair and is not: a silence only registers once
    the previous word has decayed below the threshold, so the arithmetic
    midpoint sits *before* the pause rather than in it -- and because captions
    are consecutive, the next one then appears while the previous phrase is
    still audible. Measured across a five-minute recitation, only 51% of joins
    landed inside a real silence, and every miss was early, by a median of
    0.2s. Seating the join in the silence takes that to 90%.

    Where in the silence: at its end, `JOIN_LEAD_SEC` before the voice resumes,
    so the old caption stays through the pause and the new one comes up with
    its first word (the owner's choice, 2026-10-17: in the middle of a long
    pause the next caption showed a second before it was said). A silence too
    short for that keeps the join in its middle.

    Except over a silence longer than `OPEN_GAP_SEC`, which stays open.
    """
    quiet = pauses or []
    for earlier, later in zip(segments, segments[1:]):
        earlier.end, later.start = _join_in(earlier.end, later.start, quiet)
    if segments and 0 < duration - segments[-1].end < 2.0:
        segments[-1].end = round(duration, 3)
    return segments


def _joins_forward(aligned: list[AlignedWord], script: list[int], i: int) -> bool:
    """Does word `i` run straight on into the next one of the same ayah?"""
    return (
        0 <= i < len(aligned) - 1
        and aligned[i].verse_key == aligned[i + 1].verse_key
        and script[i + 1] == script[i] + 1
    )


def _stop_at(aligned: list[AlignedWord], i: int, pauses: list[tuple[float, float]]) -> tuple[float, float]:
    """How firmly the reciter stopped after word `i`: the longest quiet at the join, then the gap."""
    begin, end = aligned[i].end - MAX_PAUSE_INSET, aligned[i + 1].start + MAX_PAUSE_INSET
    quiet = max((b - a for a, b in pauses if a < end and b > begin), default=0.0)
    return quiet, aligned[i + 1].start - aligned[i].end


def _lone_word_cuts(
    aligned: list[AlignedWord], script: list[int], cuts: set[int], pauses: list[tuple[float, float]]
) -> set[int]:
    """The cuts to take back so that no word is left alone on a caption inside its ayah.

    Of 230 ground-truth captions the only one of a single word is an ayah that
    is one word long, وَٱلطُّورِ. A caption of one word inside an ayah is a pause
    the reciter took within a phrase, not a phrase: At-Tahrim 66:12 stops for
    0.74s before وَصَدَّقَتْ and then 0.40s after it, and the second is enough
    for a line of its own on the bar for an unmarked stop, which left the word
    on screen by itself. It goes with the side it was said with -- the weaker
    of its two stops.

    Only a word with its ayah running straight on at both sides. One at an
    ayah's edge is left to the stop rules, and so is one a restart said again:
    Al-Mu'minun 23:96 in test2.mp3 repeats ٱلسَّيِّئَةَ ۚ on its own, and carried
    forward it swallowed the نَحْنُ أَعْلَمُ بِمَا يَصِفُونَ that follows.
    """
    remaining, dropped = set(cuts), set()
    while True:
        lone = None
        first = 0
        for cut in sorted(remaining):
            if cut == first and _joins_forward(aligned, script, first - 1) and _joins_forward(aligned, script, cut):
                lone = (first - 1, cut)
                break
            first = cut + 1
        if lone is None:
            return dropped
        weaker = min(lone, key=lambda i: _stop_at(aligned, i, pauses))
        remaining.discard(weaker)
        dropped.add(weaker)


#: How long an unmarked silence must be when the read-out also ended a phrase
#: there (`decoded_phrase_ends`), against `MIN_UNMARKED_PAUSE_SEC` when only
#: the silence speaks.
#:
#: Length alone cannot tell these short stops from breaths. Across the gauge's
#: clips some need the unmarked bar lowered to this (Fussilat 41:30-31 stops
#: for 0.24s after ٱسْتَقَـٰمُوا۟ and 0.30s before its second وَلَكُمْ, in a
#: reverberant room) and others lose captions to it, where the reciter only
#: breathed. Three signals agreeing is what decides: the room went quiet, the
#: words read as one phrase ending and the next beginning, and the aligner
#: placed the two words apart by at least the clip's stop gap (`waqf_pause`).
#: The last is what keeps ٱلطَّرْفِ | أَتْرَابٌ (0.08s apart) and the idafa
#: حُسْنُ ٱلثَّوَابِ (0.24s) together where the read-out happened to cut, while the
#: real stops were 0.40s and more.
BORDERLINE_PAUSE_SEC = float(os.getenv("ALIGN_BORDERLINE_PAUSE_SEC", "0.20"))

#: How far from a silence the read-out's phrase end may fall and still be the
#: same break: it cuts at the middle of a dip, which may be measured a little
#: wider or narrower than the silence.
PHRASE_END_SLACK_SEC = 0.15


def _read_out_ended_here(
    phrase_ends: list[tuple[float, int]] | None, word: int, pause_start: float, pause_end: float
) -> bool:
    """Did the read-out end a phrase on reference word `word`, within this silence?"""
    return any(
        last == word and pause_start - PHRASE_END_SLACK_SEC <= at <= pause_end + PHRASE_END_SLACK_SEC
        for at, last in phrase_ends or ()
    )


def _placed_inside(word: AlignedWord, start: float, end: float) -> bool:
    """Was this word placed wholly within the silence from `start` to `end`?"""
    return word.start >= start - 0.05 and word.end <= end + 0.05


def _segment_the_timeline(
    aligned: list[AlignedWord],
    script: list[int],
    duration: float,
    pauses: list[tuple[float, float]] | None = None,
    repeated: list[bool] | None = None,
    hush: list[tuple[float, float]] | None = None,
    bar_scale: float = 1.0,
    phrase_ends: list[tuple[float, int]] | None = None,
) -> tuple[list[Segment], list[list[AlignedWord]]]:
    """Cut the aligned word sequence into on-screen segments.

    Segments are read *off* the alignment rather than decided before it. The
    old path did the opposite -- energy dips fixed the phrases, each phrase's
    decode was searched for in the corpus, and the timeline was whatever that
    search returned -- which let a single mismatched fragment place a word two
    minutes from where it was said. Here the path decides when every word was
    spoken first, and a segment is only ever a *grouping* of consecutive words,
    so no segment can span audio its own words do not cover.

    A line breaks at the end of an ayah, where the reciter went back to repeat
    something, at a mushaf stop mark they paused on, or at a silence too long
    for anything else to explain.

    The stop mark carries most of that decision, and it has to, because the
    two signals available without it do not order these cases. Pause *length*
    does not: 0.20s of quiet after لَكُم and 0.26s after رِزْقًا ۚ are the same
    pause, and only the second ends a phrase -- what separates them is where
    the sentence ends, which the mushaf already annotates and the audio does
    not. A gap in the *alignment* does not either, and is worse than useless:
    a hole in the path means it had no text for those frames, which is what a
    repeat or a smeared word looks like, and on one 250s clip every unmarked
    break taken from a hole landed on no silence at all -- several on
    stretches louder than the clip average. That is what split a continuous
    `وَيُنَزِّلُ لَكُم مِّنَ السَّمَاءِ رِزْقًا` where the reciter never stopped.

    So a mark needs only weak corroboration that the reciter did pause, and
    that can come from the word gap. Breaking *without* a mark has to carry
    the whole decision alone, so it needs real silence in the audio, and
    enough of it that nothing articulatory accounts for it.
        """
    if not aligned:
        return [], []

    pauses = sorted(pauses or ())

    gaps = sorted(
        max(0.0, nxt.start - word.end)
        for word, nxt in zip(aligned, aligned[1:])
        if word.verse_key == nxt.verse_key
    )
    # What "no pause" costs this reciter, from the clip's own timing.
    typical = statistics.median(gaps[: max(1, len(gaps) // 2)]) if gaps else 0.0
    # `bar_scale` is the studio's setting -- see `BREAK_SCALES`. The pause bars
    # never go below `MIN_PAUSE_SEC`, since no shorter quiet is ever measured.
    waqf_pause = max(MIN_WAQF_PAUSE_SEC, WAQF_PAUSE_FACTOR * typical) * bar_scale
    marked_bar = max(MIN_PAUSE_SEC, MIN_MARKED_PAUSE_SEC * bar_scale)
    unmarked_bar = max(MIN_PAUSE_SEC, MIN_UNMARKED_PAUSE_SEC * bar_scale)
    borderline_bar = max(MIN_PAUSE_SEC, BORDERLINE_PAUSE_SEC * bar_scale)

    def stopped_between(word: AlignedWord, nxt: AlignedWord) -> bool:
        """Did the reciter actually fall silent around this junction?

        Searched over the whole of both words rather than the gap between them,
        because the aligner routinely stretches a word across a silence: on one
        clip إِلَيْكَ was held over a 1.42s pause, leaving the repeat that followed
        it 0.08s away and looking like an artifact.
        """
        return any(
            end - begin >= MIN_RESTART_GAP_SEC and begin < nxt.end and end > word.start
            for begin, end in pauses
        )

    # Index of the last word of each piece.
    cuts: set[int] = set()
    # Breaks taken on a stop mark and the alignment's own gap, kept apart until
    # the audio has had its say, so a break nothing else supports can be
    # reported as one to check.
    mark_breaks: set[int] = set()
    for i, (word, nxt) in enumerate(zip(aligned, aligned[1:])):
        if word.verse_key != nxt.verse_key:
            cuts.add(i)
        elif script[i + 1] <= script[i]:
            # The reciter went back rather than on: a restart starts its own
            # line -- but only if they stopped first, since going back means
            # having stopped. A word cannot be said twice with 0.08s between
            # the utterances; that is a boundary cutting close to a word so
            # both windows read it. The stop counts whether it shows as a gap
            # between the two or as silence the aligner covered over.
            # Either side: a phrase put back before the run it repeats leaves
            # the backward step on the *original* word, not the inserted one.
            verified = bool(repeated) and i + 1 < len(repeated) and (repeated[i] or repeated[i + 1])
            if verified or nxt.start - word.end >= MIN_RESTART_GAP_SEC or stopped_between(word, nxt):
                # `verified` is a repeat the audio was read for and found to
                # contain those words again; it needs no separate proof that
                # the reciter stopped. Asking for one anyway hid a repetition
                # of وَلَقَدْ أَرْسَلْنَا مُوسَىٰ behind a smeared بِـَٔايَـٰتِنَا, which
                # left the whole passage on screen as though said once.
                cuts.add(i)

    # A stop mark plus the reciter's own hesitation ends a line. The gap is
    # read from the alignment here rather than from measured silence, because
    # in a reverberant recording a real stop need not go quiet at all: the
    # break at وَرَسُولُهُۥ ۚ bottoms out at only the 12th percentile of its clip,
    # shallower than junctions elsewhere where the reciter plainly did not
    # stop. The mark is what makes the hesitation meaningful.
    for i, (word, nxt) in enumerate(zip(aligned, aligned[1:])):
        if word.verse_key != nxt.verse_key:
            continue
        if _stop_licence(word.text) in ("allowed", "always", "paired"):
            # The mark plus the reciter's own hesitation. The gap is read from
            # the alignment rather than from measured silence, because in a
            # reverberant recording a real stop need not go quiet at all -- the
            # break at وَرَسُولُهُۥ ۚ has no quiet frame in it whatever. What keeps
            # elongation from passing as hesitation here is `_sustained_junction`.
            if _sustained_junction(word.text, nxt.text):
                # The recitation itself accounts for the gap, so the gap says
                # nothing about hesitation and the mark has nothing to stand on.
                # Leave it to the pause loop below, which asks the audio.
                pass
            elif _held_through(word.end, nxt.start, hush):
                # Nor does a gap the voice never left: that is a vowel held
                # into the next word, not a hesitation. See
                # `MARK_GAP_QUIET_PERCENTILE`.
                pass
            elif nxt.start - word.end >= waqf_pause:
                mark_breaks.add(i)

    # Every stop the reciter took ends a line. The audio decides this and
    # nothing else does: a stop mark is permission rather than instruction, and
    # reciters continue past them all the time -- breaking at ٱلْخَيْرِ ۚ on the
    # strength of the mark alone put a caption boundary where the recitation
    # ran straight on. All a mark does here is lower the bar for how much
    # silence counts, because at a place the mushaf marks less hesitation is
    # needed to mean it. A reciter may stop anywhere, marked or not.
    for pause_start, pause_end in pauses:
        length = pause_end - pause_start
        if length < marked_bar:
            continue
        # The word the reciter had reached when the silence began. Chosen by
        # where each word *started*, so a word stretched over the silence is
        # still the one the pause follows.
        begun = [i for i, word in enumerate(aligned) if word.start <= pause_start]
        if not begun:
            continue
        i = max(begun)
        if i + 2 < len(aligned) and script[i + 2] <= script[i + 1] and _placed_inside(aligned[i + 1], pause_start, pause_end):
            # The next word sits wholly inside this silence, which no word can
            # be said in, and the reciter goes back right after it: the aligner
            # pushed it there, and it was said before they stopped, since what
            # follows the stop is the repeat. On Fussilat 41:31 فِى lay inside
            # the 0.28s before the return to نَحْنُ, and the break before it left
            # فِى alone on a caption. Away from a restart a word in a silence
            # could belong to either side, so it is left where it was.
            i += 1
        if i == len(aligned) - 1:
            # Inside or after the last word: nothing follows it to separate.
            # Leaving the last word out of the choice instead credited a
            # silence inside it to the word before -- the held closure of the
            # دّ in تَدَّعُونَ, 0.08s after the word began, put مَا at the end
            # of a caption and the last word alone in the next.
            continue
        marked = _stop_licence(aligned[i].text) in ("allowed", "always", "paired")
        # At a mark, the word's dropped final vowel may be what the aligner
        # laid past the silence -- see `MAX_WAQF_VOWEL_INSET`.
        inset = MAX_WAQF_VOWEL_INSET if marked and _drops_a_vowel_at_waqf(aligned[i].text) else MAX_PAUSE_INSET
        if pause_end < aligned[i].end - inset:
            # The silence stops well before this word does, so the word is
            # still going afterwards and the quiet is somewhere inside it, not
            # at the join. A word the aligner has stretched still ends where it
            # ends: لِّمَنِ smeared over 1.83s has 0.4s of quiet in its first
            # half and 0.6s of word after it, and splitting there left ٱلْمُلْكُ
            # alone in a caption. A silence the reciter really took runs *to*
            # the end of the word before it, or past it.
            continue
        follows = aligned[i + 1].start >= pause_start - 0.10
        covered = pause_end <= aligned[i].end + 0.10
        if not follows and not covered:
            # The next word had already run past this silence, so it separates
            # nothing -- the run-out at the end of a recording is silence after
            # the last word, not between two of them.
            continue
        if not marked and _completed_by_what_follows(aligned[i].text):
            # They stopped, but not where a line can end -- see
            # `_CANNOT_END_A_PHRASE`. Nothing but the mushaf's own mark
            # overrides this, and a mark never falls here.
            continue
        bar = marked_bar if marked else unmarked_bar
        gap = aligned[i + 1].start - aligned[i].end
        if not marked and gap >= waqf_pause and _read_out_ended_here(phrase_ends, script[i], pause_start, pause_end):
            # Too short to stand alone, but the read-out ended a phrase on this
            # same word and the words themselves were placed apart -- see
            # `BORDERLINE_PAUSE_SEC`.
            bar = borderline_bar
        held = gap <= MAX_NASAL_JOIN_SEC
        if _sustained_junction(aligned[i].text, aligned[i + 1].text) and not marked and held:
            # A ghunnah or a madd is held across this join, so quiet here is
            # partly the recitation itself and proves less than usual. With a
            # mark the bar is already the lower one and the mark carries the
            # rest: رِزْقًا ۚ is a ghunnah join the reciter does stop at, on 0.26s,
            # where the unmarked بِكَلِمَـٰتٍ does not on 0.30s.
            #
            # Only over a join short enough for something to be held across
            # it -- see `MAX_NASAL_JOIN_SEC`. Ghafir 40:39 stops on مَتَـٰعٌ
            # before وَإِنَّ, a ghunnah join by the letters, and leaves 1.04s
            # with 0.56s of quiet in it: no nasal is held that long, and the
            # raised bar kept that stop inside one caption with the rest of
            # the ayah.
            bar *= NASAL_JUNCTION_FACTOR
        if length >= bar:
            cuts.add(i)

    # A break only the mark and the alignment's gap stand behind: no ayah end,
    # no restart, no silence the audio measured.
    on_mark_alone = mark_breaks - cuts
    cuts |= mark_breaks
    cuts.add(len(aligned) - 1)
    cuts -= _lone_word_cuts(aligned, script, cuts, pauses)

    segments: list[Segment] = []
    spans: list[list[AlignedWord]] = []
    first = 0
    previous_end = -1
    for cut in sorted(cuts):
        span = aligned[first : cut + 1]
        if not span:
            continue
        scores = [w.score for w in span if w.score > 0]
        segments.append(
            Segment(
                verse_key=span[0].verse_key,
                start_word=span[0].word_index,
                end_word=span[-1].word_index,
                start=round(span[0].start, 3),
                end=round(span[-1].end, 3),
                score=round(float(np.mean(scores)) if scores else 0.0, 4),
                is_restart=script[first] <= previous_end,
                checks=["stop_mark"] if cut in on_mark_alone else [],
            )
        )
        spans.append(span)
        previous_end = script[cut]
        first = cut + 1

    return segments, spans


#: Of a word's letters (its skeleton, `_skeleton`), the share a reading must
#: carry, in order, for the word to count as heard.
UNHEARD_FRACTION = 0.5
#: How much of a caption's letters its best reading must carry before a word
#: missing from it means anything. A sliver at a repeat's edge reads as a
#: letter or nothing, which says only that it is short.
HEARD_ENOUGH = 0.6
#: Audio either side of a caption read with it, so a word at its edge is not
#: cut in half by the read-out.
UNHEARD_PAD_SEC = 0.12


def _heard_shares(decoded: str, words: list[str]) -> list[float]:
    """For each word, the share of its skeleton's letters a reading carries, in order.

    Letter by letter rather than word by word, so a reading that runs two
    words together or splits one, as the decoder often does, still hears both.
    """
    ref = [_skeleton(word) for word in words]
    heard = " ".join(token for token in (_skeleton(t) for t in _vocatives_joined(decoded.split())) if token)
    # Which word each letter of the joined text belongs to; -1 for the spaces.
    owner = np.array([k for k, letters in enumerate(ref) for k in [k] * len(letters) + [-1]], dtype=int)
    matched = np.zeros(len(owner), dtype=bool)
    for a, _, size in difflib.SequenceMatcher(None, " ".join(ref), heard, autojunk=False).get_matching_blocks():
        matched[a : a + size] = True
    hits = np.bincount(owner[matched & (owner >= 0)], minlength=len(ref))
    return [float(hits[k]) / max(1, len(letters)) for k, letters in enumerate(ref)]


def _caption_words(aligned: list[AlignedWord], segment: Segment) -> list[AlignedWord]:
    """The placed words a caption shows, each once, in order."""
    inside = [word for word in aligned if _placed_in(word, segment)]
    return [word for k, word in enumerate(inside) if all(w.word_index != word.word_index for w in inside[:k])]


def _placed_in(word: AlignedWord, segment: Segment) -> bool:
    """Is this placed word one of the caption's, said within its time?"""
    return (
        word.verse_key == segment.verse_key
        and segment.start_word <= word.word_index <= segment.end_word
        and segment.start - 0.05 <= word.start
        and word.end <= segment.end + 0.05
    )


def _caption_readings(pcm: np.ndarray, emission, sec_per_frame: float, segment: Segment) -> list[str]:
    """A caption's audio read again: out of the clip's emission, and from its own where long enough."""
    start = max(0.0, segment.start - UNHEARD_PAD_SEC)
    end = min(len(pcm) / SAMPLE_RATE, segment.end + UNHEARD_PAD_SEC)
    readings = [decode_window(emission, int(start / sec_per_frame), int(end / sec_per_frame) + 1)]
    chunk = pcm[int(start * SAMPLE_RATE) : int(end * SAMPLE_RATE)]
    if len(chunk) >= SAMPLE_RATE // 4:
        own = compute_emission(chunk)
        readings.append(decode_window(own, 0, own.shape[1]))
    return readings


def _not_heard(readings: list[str], words: list[AlignedWord]) -> list[AlignedWord]:
    """The words no reading carries `UNHEARD_FRACTION` of -- none where no reading carries `HEARD_ENOUGH` of them all."""
    texts = [word.text for word in words]
    letters = [len(_skeleton(text)) for text in texts]
    shares = [_heard_shares(reading, texts) for reading in readings]
    carried = max(sum(share * n for share, n in zip(each, letters)) / max(1, sum(letters)) for each in shares)
    if carried < HEARD_ENOUGH:
        return []
    return [word for word, best in zip(words, (max(column) for column in zip(*shares))) if best < UNHEARD_FRACTION]


def _mark_unheard(pcm: np.ndarray, emission, sec_per_frame: float, aligned: list[AlignedWord], segments: list[Segment]) -> None:
    """Mark the placed words the recogniser does not hear as written when it reads their caption again.

    The aligner fits the mushaf's words to whatever was said, so a word the
    reciter got wrong is captioned as written and nothing shows it. Read
    again, a caption's audio says what was heard: once from its own emission
    and once from the clip's, as `span_decoder` reads a phrase, since the two
    do not make the same mistakes -- a word either hears is heard. A word
    neither carries half of is marked. That is a reciter's slip, or the
    recogniser mishearing a sound one, or the aligner putting a word where it
    was not said. Each is worth a listen; none changes a caption.

    Each word once, however many times the aligner placed it within the
    caption: the caption shows it once. Measured on the 544 captions of the
    ground-truth clips (2026-10-30) this marked 12 words in 11 captions --
    Al-Mousa's صَلَبُوهُ heard «صدقوا», إِلَيْكَ heard «إليه» -- where reading each
    placing marked 22 captions, most of them for a word placed twice inside
    one caption and heard once, which nobody watching could see.
    """
    for segment in segments:
        words = _caption_words(aligned, segment)
        if words:
            _mark_caption(_caption_readings(pcm, emission, sec_per_frame, segment), words, aligned, segment)


def _mark_caption(readings: list[str], words: list[AlignedWord], aligned: list[AlignedWord], segment: Segment) -> None:
    """Mark every placing, within this caption, of a word its readings did not hear as written."""
    missed = {word.word_index for word in _not_heard(readings, words)}
    for word in words:
        if word.word_index in missed:
            log.info("%s:%d not heard as written in %r", word.verse_key, word.word_index + 1, max(readings, key=len)[:60])
    for placed in aligned:
        if placed.word_index in missed and _placed_in(placed, segment):
            placed.unheard = True


def _with_unheard(segments: list[Segment], aligned: list[AlignedWord]) -> list[Segment]:
    """Each caption with the words `_mark_unheard` marked in it listed, and `misheard` among its checks."""
    for segment in segments:
        unheard = [word for word in _caption_words(aligned, segment) if word.unheard]
        segment.unheard = [{"word": word.word_index, "start": round(word.start, 3), "end": round(word.end, 3)} for word in unheard]
        if unheard and "misheard" not in segment.checks:
            segment.checks.append("misheard")
    return segments


def decode_agreement(
    aligned: list[AlignedWord],
    boundaries: list[float],
    decoded_phrases: list[str],
) -> float | None:
    """How far the free decode and the forced path agree on what is where.

    Forced alignment cannot fail loudly. Give it any text and any audio and it
    returns a complete, monotonic, confident-looking timeline -- so a user who
    picked the wrong ayah range gets plausible garbage rather than an error.

    `reference_coverage` used to be the guard, on the reasoning that a wrong
    reference cannot be walked to its end. Under a single global alignment that
    reasoning no longer holds: every reference word is placed by construction,
    correct range or not, so coverage reads 1.00 either way and separates
    nothing. (It read 1.00 on the run that dropped ayahs 14-20 entirely.)

    This separates them because it is an *independent* reading of the same
    audio. For each phrase, what the decoder heard is compared with the words
    the alignment placed in those seconds -- two different methods answering
    the same question. On the right text they describe the same recitation; on
    the wrong text the aligner is fitting text to audio that never said it, and
    the two stop agreeing. No corpus search is involved, so unlike the old
    coverage figure this cannot be talked into agreeing with itself.
    """
    ratios: list[float] = []
    for i, text in enumerate(decoded_phrases):
        if i + 1 >= len(boundaries):
            break
        tokens = [t for t in (_skeleton(t) for t in _vocatives_joined(text.split())) if t]
        if len(tokens) < MIN_ANCHOR_TOKENS or sum(len(t) for t in tokens) < MIN_ANCHOR_CHARS:
            # Too little read back to be evidence either way -- see MIN_ANCHOR_TOKENS.
            continue
        start, end = boundaries[i], boundaries[i + 1]
        here = [_skeleton(w.text) for w in aligned if w.start < end and w.end > start]
        ratios.append(difflib.SequenceMatcher(None, tokens, here).ratio() if here else 0.0)

    # None, not 0.0: nothing was read back to compare against, which is not
    # the same as reading back something that disagreed.
    return round(float(np.mean(ratios)), 4) if ratios else None


@dataclass
class Grouping:
    """Everything that decides where captions break, once the words are placed.

    None of it depends on the screen-break setting, so a match can be cut again
    at another setting from this alone, without decoding or aligning a second
    time -- which is what lets the studio's Fewer / More act at once. The
    recording itself is kept because a phrase recited twice at its own end is
    read from the audio (`_extend_over_repeated_tail`).
    """

    pcm: np.ndarray
    aligned: list[AlignedWord]
    script: list[int]
    repeated: list[bool]
    ref_words: list[tuple[str, int, str]]
    quiet: list[tuple[float, float]]
    hush: list[tuple[float, float]]
    #: Where the read-out ended a phrase -- see `decoded_phrase_ends`.
    phrase_ends: list[tuple[float, int]] = field(default_factory=list)


def prepare_grouping(
    pcm: np.ndarray,
    aligned: list[AlignedWord],
    script: list[int],
    repeated: list[bool],
    ref_words: list[tuple[str, int, str]],
    phrase_ends: list[tuple[float, int]] | None = None,
) -> Grouping:
    """Measure this recording's pauses, at its own stop depth -- see `calibrated_drop`.

    Asked once the words are placed, because the ayah ends are where this
    clip's stops are known to be.
    """
    drop = calibrated_drop(pcm, aligned, script=script)
    if drop < QUIET_DROP_DB:
        log.info("stops in this recording reach only %.1f dB down -- reading pauses at that depth", drop + STOP_LEVEL_MARGIN_DB)
    return Grouping(pcm, aligned, script, repeated, ref_words, quiet_spans(pcm, drop=drop), hushes(pcm), list(phrase_ends or ()))


def group_recitation(grouping: Grouping, breaks: str = "normal") -> list[Segment]:
    """Cut the placed words into captions at one screen-break setting (a key of `BREAK_SCALES`)."""
    duration = len(grouping.pcm) / SAMPLE_RATE
    segments, spans = _segment_the_timeline(
        grouping.aligned,
        grouping.script,
        duration,
        grouping.quiet,
        grouping.repeated,
        grouping.hush,
        BREAK_SCALES[breaks],
        grouping.phrase_ends,
    )
    segments = _extend_over_repeated_tail(segments, spans, grouping.ref_words, grouping.pcm)
    return _with_unheard(_close_gaps(segments, duration, grouping.quiet), grouping.aligned)


#: How well both phrases either side of a join must match the reference for the
#: read-out's break there to count as evidence of a stop -- see
#: `decoded_phrase_ends`.
MIN_DECODE_BREAK_SCORE = float(os.getenv("ALIGN_MIN_DECODE_BREAK_SCORE", "0.8"))


def decoded_phrase_ends(assignments: list[tuple[int, int, float, float, float]]) -> list[tuple[float, int]]:
    """Where the read-out ended one well-matched phrase and began the next, as (time, last reference word).

    The read-out cuts the recording at its quietest places and keeps a cut
    only where the text on both sides reads better for it. That is a second,
    independent judgement of where a phrase ends, from what was said rather
    than how quiet it got, and it is what lets a short silence be told from a
    breath (see `BORDERLINE_PAUSE_SEC`).
    """
    return [
        (first[4], first[1])
        for first, second in zip(assignments, assignments[1:])
        if first[2] >= MIN_DECODE_BREAK_SCORE and second[2] >= MIN_DECODE_BREAK_SCORE
    ]


def _script_by_decode(
    pcm: np.ndarray,
    ref_words: list[tuple[str, int, str]],
    boundaries: list[float],
    emission,
    sec_per_frame: float,
    decoded_phrases: list[str] | None = None,
    phrase_ends: list[tuple[float, int]] | None = None,
    whole: str = "",
    heard_before: int = 0,
    on_phrase: Callable[[int, int], None] | None = None,
) -> tuple[list[int], list[bool]]:
    """What was recited, by decoding each phrase and finding it in the reference: the script, and its repeats.

    `phrase_ends`, when given, is filled with where the read-out ended one
    phrase and began the next, as (time, last reference word) -- see
    `decoded_phrase_ends`.
    """
    assignments = assign_phrase_ranges_by_decode(
        pcm, ref_words, boundaries, decoded_phrases, emission, sec_per_frame, heard_before, on_phrase
    )
    if phrase_ends is not None:
        phrase_ends.extend(decoded_phrase_ends(assignments))

    # The script is every assigned range concatenated, so a restart appears as
    # the same reference words twice -- which is exactly what was recited, and
    # what gives the alignment below text to put over the second utterance
    # instead of stretching its neighbours across it.
    script: list[int] = []
    for begin, finish, _, _, _ in assignments:
        script.extend(range(begin, finish + 1))
    if not script:
        script = list(range(len(ref_words)))

    # An ayah no phrase window could claim is still an ayah that was recited.
    # See `_restore_skipped_ayahs` -- without this it leaves the pipeline here
    # and never reappears.
    script = _restore_skipped_ayahs(script, ref_words, whole)

    # Give the reciter's own repeats text of their own, so the words around a
    # hole are not stretched across audio that said something else. See
    # `_fill_gaps_with_repeats`.
    script, _, repeated = _fill_gaps_with_repeats(pcm, ref_words, script, emission, sec_per_frame)
    return script, repeated


#: How what was recited is read when nothing else is asked for: restart by
#: restart (`phoneme_reading.mixed`), the phoneme model's reading of where the
#: reciter went back, joined with the phrase read-out's where it is sure.
#: Measured on the gauge's 21 clips (2026-10-07) it scored 265/273 against the
#: phrase read-out's 256, better on both At-Tawbah clips' dense restarts (+4,
#: +5) and worse on none. Where the phoneme model cannot be loaded or cannot
#: read the passage, the phrase read-out is used as before.
DEFAULT_PHONEME_READING = "mixed"

#: Names that ask for the phrase read-out alone, as before restart-by-restart
#: reading was the default -- how the lab and the gauge still compare with it.
DECODE_READINGS = {"fastconformer", "decode", "none"}


def align_recitation(
    pcm: np.ndarray,
    ref_words: list[tuple[str, int, str]],
    boundaries: list[float] | None = None,
    decoded_phrases: list[str] | None = None,
    breaks: str = "normal",
    phoneme_timing: str = "",
    phoneme_reading: str = "",
    whole: str = "",
    heard_before: int = 0,
    on_phrase: Callable[[int, int], None] | None = None,
) -> RecitationResult:
    """Full pipeline: decide *what* was recited, then align it, then group it.

    Each stage now does only the job it is good at, which is the change that
    matters. Reading the audio back says which words were said and where the
    reciter went back on themselves -- it is reliable at that and nothing else
    replaces it. One forced alignment then decides *when* every one of those
    words was said. Segments are only a grouping of consecutive aligned words.

    Timing used to come from the read-out too, and that is what broke long
    recitations. Energy dips fixed the phrases, each phrase's decode was
    searched for in the corpus, and the timeline was whatever came back -- so a
    boundary landing inside a word left a one-letter tail, the tail matched a
    word eight ayahs away exactly, and 34 correctly-decoded phrases were then
    dropped for being "behind" it. 139 seconds of recitation became a single
    one-word caption, reported at confidence 1.00. Two things stop that here:
    the search can no longer be moved by a read-out that carries no position
    (`carries_position`), and it no longer discards routes that are behind on
    score but ahead on truth (see the state keying in the assignment search).

    Taking timing off the alignment fixes the quieter half of the same problem.
    A dip in the energy envelope is evidence of a pause, not proof of one, and
    treating every dip as a segment break split a continuous
    `وَيُنَزِّلُ لَكُم مِّنَ السَّمَاءِ رِزْقًا` across a breath the reciter never took.
    Segments now break where a reader would break them -- see
    `_segment_the_timeline`.

    `boundaries` and `decoded_phrases` may be passed in when the caller has
    already computed them -- range auto-detection needs the same decodes, and
    they are the expensive part. `breaks` is a key of `BREAK_SCALES`.

    `phoneme_timing` names a phoneme model (`phoneme.MODELS`) whose word times
    replace this alignment's before the captions are cut, and `phoneme_reading`
    one that reads what was recited (`phoneme_reading`) -- trials, off by
    default; `ALIGN_PHONEME_TIMING` and `ALIGN_PHONEME_READING` set them for
    every call, which is how `./gauge.sh` measures them.

    `on_phrase(done, total)` is told as each phrase is found in the text
    (`assign_phrase_ranges_by_decode`), for a caller showing how far it has
    got; it changes nothing about the alignment.
    """
    duration = len(pcm) / SAMPLE_RATE
    emission = compute_emission(pcm)
    sec_per_frame = duration / emission.shape[1]

    # Before anything reads it: a stretch the clip-wide pass cannot see costs
    # every stage below it, and it is cheap to look again. See
    # `_reread_blind_spans`.
    emission = _reread_blind_spans(emission, pcm, sec_per_frame)

    if boundaries is None:
        boundaries = detect_boundaries(pcm)

    # What was recited, restarts included: read restart by restart by default
    # (`DEFAULT_PHONEME_READING`), by another phoneme model when one is asked
    # for, and by decoding each phrase when that is asked for or no model can
    # read this passage.
    phoneme_reading = phoneme_reading or os.getenv("ALIGN_PHONEME_READING", "") or DEFAULT_PHONEME_READING
    if phoneme_reading in DECODE_READINGS:
        phoneme_reading = ""

    phrase_ends: list[tuple[float, int]] = []

    def by_decode() -> tuple[list[int], list[bool]]:
        return _script_by_decode(
            pcm, ref_words, boundaries, emission, sec_per_frame, decoded_phrases, phrase_ends, whole, heard_before, on_phrase
        )

    def placed(words: list[int]) -> list[AlignedWord]:
        return align_script(emission, ref_words, words, sec_per_frame)[0]

    script, repeated = _script_heard(phoneme_reading, pcm, ref_words, by_decode, placed) if phoneme_reading else by_decode()

    # The one pass that decides all timing, over the whole clip at once.
    # Monotonic and gapless by construction: every scripted word is given
    # frames, in order, so no word can be placed outside the path and none can
    # be dropped. Measured against per-ayah ground truth on a 220s recitation,
    # this placed all 177 words with a mean ayah-start error of 0.48s.
    aligned, _ = align_script(emission, ref_words, script, sec_per_frame)

    phoneme_timing = phoneme_timing or os.getenv("ALIGN_PHONEME_TIMING", "")
    if phoneme_timing:
        from . import phoneme  # a trial's model, loaded only when asked for

        phoneme.retime_words(phoneme_timing, pcm, aligned)

    grouping = prepare_grouping(pcm, aligned, script, repeated, ref_words, phrase_ends)
    segments = group_recitation(grouping, breaks)
    # Once, on the words: a re-cut at another setting (`group_recitation`) lists them again without reading.
    _mark_unheard(pcm, emission, sec_per_frame, aligned, segments)
    segments = _with_unheard(segments, aligned)

    if decoded_phrases is None:
        # Not free, but this is the only check that can catch a wrong ayah
        # range, and a supplied reference is exactly where one gets picked.
        try:
            decoded_phrases = decode_phrases(pcm, boundaries)
        except AlignError:
            decoded_phrases = []
    agreement = decode_agreement(aligned, boundaries, decoded_phrases or [])

    mean_score = float(np.mean([word.score for word in aligned])) if aligned else 0.0

    # Distinct reference words that were actually given time -- not how far
    # into the reference the pipeline reached, which is what this used to
    # measure and which read 1.00 on a run that placed only 10% of the words.
    assigned = {(word.verse_key, word.word_index) for word in aligned}
    coverage = len(assigned) / len(ref_words) if ref_words else 0.0
    if coverage < 1.0:
        log.info(
            "reference coverage %.2f -- %d of %d word(s) were never recited",
            coverage,
            len(ref_words) - len(assigned),
            len(ref_words),
        )

    return RecitationResult(
        words=aligned,
        segments=segments,
        mean_score=mean_score,
        reference_coverage=round(coverage, 4),
        decode_agreement=agreement,
        grouping=grouping,
    )


def _script_heard(
    name: str,
    pcm: np.ndarray,
    ref_words: list[tuple[str, int, str]],
    by_decode: Callable[[], tuple[list[int], list[bool]]],
    placed: Callable[[list[int]], list[AlignedWord]],
) -> tuple[list[int], list[bool]]:
    """The script as the phoneme reading ``name`` has it, or the decoder where that cannot read the passage.

    With the words it passed by put back (`passed_by`), and without the repeats
    nobody recited (`said_twice`). ``placed`` gives a script's words their times.
    """
    from . import passed_by, phoneme, phoneme_reading, said_twice  # a model, loaded only when asked for

    script, repeated = phoneme_reading.read_script(name, pcm, ref_words, by_decode) or by_decode()

    def listen() -> said_twice.Listener:
        return said_twice.Listener(pcm, ref_words, _skeletons(ref_words), phoneme.load(phoneme_reading.BEST_READER), _letters_heard)

    return said_twice.drop_unsaid(*passed_by.put_back(script, repeated, placed, listen), placed, listen)


def _letters_heard(clip: np.ndarray) -> str:
    """The letters a stretch of audio reads back as, read by itself."""
    emission = compute_emission(clip)
    return "".join(_skeleton(token) for token in decode_window(emission, 0, emission.shape[1]).split())
