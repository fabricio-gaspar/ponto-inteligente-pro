"""Experimental, server-side check of a three-frame facial challenge.

The caller must generate the direction unpredictably on the server, bind it to
the session, compute each SHA-256 digest from the captured image bytes, and
provide observations produced by trusted server-side analysis. This module
does not read a client request, image, clock, database, or model configuration.

Landmarks must be five ``[x, y]`` lists, in RetinaFace order: image-left eye,
image-right eye, nose, image-left mouth corner, image-right mouth corner. All
coordinates must use the same image orientation, including any mirroring.
``nose_left`` and ``nose_right`` mean decreasing or increasing x in that image,
not the subject's anatomical left and right. Convert model-specific arrays and
scalars to Python lists and numbers before calling this function.

``max_neutral_yaw`` is a dimensionless proxy, not an angle: the nose's x
displacement from the eye midpoint divided by horizontal eye separation.
The mouth landmarks are validated but are not used to estimate head pose.
The caller must calibrate all five policy thresholds and ensure sufficiently
large, well-aligned faces. This proxy does not check pitch, roll, image bounds,
frame timestamps, image authenticity, or the identity of the capture device.

Distinct digests only detect identical image bytes within this one evaluation.
They do not prevent replay across sessions, re-encoding, synthetic images, or
virtual cameras. A successful result is neither proof of camera origin nor a
claim of equivalence with another provider's liveness system.
"""

import math
import string


_SAMPLE_FIELDS = frozenset(
    {"digest", "face_count", "landmarks", "real_confidence", "cosine_similarity"}
)
_POLICY_FIELDS = frozenset(
    {
        "min_real_confidence",
        "min_cosine_similarity",
        "max_neutral_yaw",
        "min_turn_delta",
        "max_return_delta",
    }
)
_HEX_DIGITS = frozenset(string.hexdigits)


def _finite_number(value):
    """Return a finite float or None; booleans and numeric strings are invalid."""
    if type(value) not in (int, float):
        return None
    try:
        number = float(value)
    except (OverflowError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _nose_offset(landmarks):
    if type(landmarks) is not list or len(landmarks) != 5:
        return None
    points = []
    for pair in landmarks:
        if type(pair) is not list or len(pair) != 2:
            return None
        x, y = (_finite_number(coordinate) for coordinate in pair)
        if x is None or y is None:
            return None
        points.append((x, y))

    left_eye, right_eye, nose = points[:3]
    eye_width = right_eye[0] - left_eye[0]
    if not math.isfinite(eye_width) or eye_width <= 0:
        return None
    eye_midpoint = left_eye[0] + eye_width / 2
    displacement = nose[0] - eye_midpoint
    if not math.isfinite(eye_midpoint) or not math.isfinite(displacement):
        return None
    offset = displacement / eye_width
    return offset if math.isfinite(offset) else None


def evaluate_challenge(samples, direction, policy) -> bool:
    """Evaluate exactly three trusted observations; invalid input returns False.

    ``policy`` must contain exactly the five named thresholds, with no defaults.
    Neutrality is checked independently in the first and last frames; the
    middle frame must move by at least ``min_turn_delta`` from the first in the
    requested direction, and the final offset must return within
    ``max_return_delta`` of the first. All offsets use the eye-width proxy
    described above. Threshold comparisons are inclusive.
    """
    if type(samples) not in (list, tuple) or len(samples) != 3:
        return False
    if type(direction) is not str or direction not in ("nose_left", "nose_right"):
        return False
    if (
        type(policy) is not dict
        or any(type(key) is not str for key in policy)
        or policy.keys() != _POLICY_FIELDS
    ):
        return False

    limits = {key: _finite_number(policy[key]) for key in _POLICY_FIELDS}
    if any(value is None for value in limits.values()):
        return False
    if not 0 <= limits["min_real_confidence"] <= 1:
        return False
    if not -1 <= limits["min_cosine_similarity"] <= 1:
        return False
    if limits["max_neutral_yaw"] < 0 or limits["max_return_delta"] < 0:
        return False
    if limits["min_turn_delta"] <= 0:
        return False

    offsets = []
    digests = set()
    for sample in samples:
        if (
            type(sample) is not dict
            or any(type(key) is not str for key in sample)
            or sample.keys() != _SAMPLE_FIELDS
        ):
            return False
        digest = sample["digest"]
        if (
            type(digest) is not str
            or len(digest) != 64
            or any(character not in _HEX_DIGITS for character in digest)
        ):
            return False
        digests.add(digest.lower())
        if type(sample["face_count"]) is not int or sample["face_count"] != 1:
            return False

        real_confidence = _finite_number(sample["real_confidence"])
        similarity = _finite_number(sample["cosine_similarity"])
        if real_confidence is None or not 0 <= real_confidence <= 1:
            return False
        if similarity is None or not -1 <= similarity <= 1:
            return False
        if real_confidence < limits["min_real_confidence"]:
            return False
        if similarity < limits["min_cosine_similarity"]:
            return False
        offset = _nose_offset(sample["landmarks"])
        if offset is None:
            return False
        offsets.append(offset)

    if len(digests) != 3:
        return False
    start, turned, end = offsets
    if abs(start) > limits["max_neutral_yaw"] or abs(end) > limits["max_neutral_yaw"]:
        return False
    turn = turned - start if direction == "nose_right" else start - turned
    returned = abs(end - start)
    return (
        math.isfinite(turn)
        and math.isfinite(returned)
        and turn >= limits["min_turn_delta"]
        and returned <= limits["max_return_delta"]
    )
