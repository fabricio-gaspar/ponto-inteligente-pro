"""Find candidate faces inside the private UniFace service.

This is only the identification step. The caller must still perform the
server-generated liveness challenge and authorize the resulting employee.
Images and biometric vectors are neither saved nor logged.
"""

from __future__ import annotations

from typing import Any
from uuid import UUID

import numpy as np

from .inference import InvalidCapture, _decode_image, _unit_embedding, _validated_face
from .vectors import valid_vector

MAX_REFERENCES = 24


def identify(engine: Any, request: Any) -> dict[str, Any]:
    if not isinstance(request, dict) or set(request) != {"session_id", "frame", "references"}:
        raise InvalidCapture("Requisição de identificação inválida")
    try:
        session_id = str(UUID(request["session_id"]))
    except (ValueError, TypeError, AttributeError) as exc:
        raise InvalidCapture("Sessão inválida") from exc

    references = request["references"]
    if not isinstance(references, list) or not 1 <= len(references) <= MAX_REFERENCES:
        raise InvalidCapture("Referências inválidas")

    _, image = _decode_image(request["frame"], reference=False)
    faces = engine.detector.detect(image)
    if len(faces) != 1:
        raise InvalidCapture("A captura deve conter um único rosto")
    face = _validated_face(faces[0], image, engine.min_face_pixels, engine.min_detection_confidence)
    captured_vector = _unit_embedding(engine.recognizer, image, face.landmarks)

    matches = []
    seen = set()
    for item in references:
        if not isinstance(item, dict) or set(item) not in (
            {"employee_id", "reference"}, {"employee_id", "reference", "templates"}
        ):
            raise InvalidCapture("Referência inválida")
        templates = item.get("templates", [])
        if not isinstance(templates, list) or len(templates) > 5:
            raise InvalidCapture("Referências faciais inválidas")
        try:
            employee_id = str(UUID(item["employee_id"]))
        except (ValueError, TypeError, AttributeError) as exc:
            raise InvalidCapture("Referência inválida") from exc
        if employee_id in seen:
            raise InvalidCapture("Referência duplicada")
        seen.add(employee_id)
        _, reference = _decode_image(item["reference"], reference=True)
        reference_faces = engine.detector.detect(reference)
        if len(reference_faces) != 1:
            raise InvalidCapture("Foto de referência sem rosto único")
        reference_face = _validated_face(
            reference_faces[0], reference, engine.min_face_pixels, engine.min_detection_confidence
        )
        reference_vector = _unit_embedding(engine.recognizer, reference, reference_face.landmarks)
        candidates = [reference_vector, *[valid_vector(template) for template in templates]]
        score = max(float(np.clip(np.dot(captured_vector, candidate), -1, 1)) for candidate in candidates)
        if not np.isfinite(score):
            raise InvalidCapture("Comparação facial inválida")
        matches.append({"employee_id": employee_id, "score": score})

    matches.sort(key=lambda item: item["score"], reverse=True)
    return {"session_id": session_id, "matches": matches[:2]}
