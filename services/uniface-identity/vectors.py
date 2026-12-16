"""Validate and extract face vectors inside the isolated biometric service."""

from __future__ import annotations

import math
from typing import Any
from uuid import UUID

import numpy as np


def valid_vector(value: Any) -> np.ndarray:
    # Imported lazily to avoid a module cycle with inference.py.
    from .inference import InvalidCapture

    if not isinstance(value, list) or len(value) != 512 or any(
        isinstance(item, bool) or not isinstance(item, (int, float)) for item in value
    ):
        raise InvalidCapture("Referência facial inválida")
    vector = np.asarray(value, dtype=np.float64)
    norm = float(np.linalg.norm(vector))
    if not np.isfinite(vector).all() or not math.isfinite(norm) or not 0.99 <= norm <= 1.01:
        raise InvalidCapture("Referência facial inválida")
    return vector


def extract_template(engine: Any, request: Any) -> dict[str, Any]:
    from .inference import InvalidCapture, _decode_image, _real_probability, _unit_embedding, _validated_face

    if not isinstance(request, dict) or set(request) != {"session_id", "frame"}:
        raise InvalidCapture("Requisição inválida")
    try:
        session_id = str(UUID(request["session_id"]))
    except (ValueError, TypeError, AttributeError) as exc:
        raise InvalidCapture("Sessão inválida") from exc
    _, image = _decode_image(request["frame"], reference=False)
    faces = engine.detector.detect(image)
    if len(faces) != 1:
        raise InvalidCapture("A captura deve conter um único rosto")
    face = _validated_face(faces[0], image, engine.min_face_pixels, engine.min_detection_confidence)
    probability = min(_real_probability(model.predict(image, face.bbox)) for model in engine.spoofers)
    if probability < engine.policy["min_real_confidence"]:
        return {"session_id": session_id, "passed": False}
    vector = _unit_embedding(engine.recognizer, image, face.landmarks)
    return {"session_id": session_id, "passed": True, "vector": vector.tolist()}
