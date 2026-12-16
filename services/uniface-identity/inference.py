"""Server-side image validation and inference; no images are stored or logged.

The caller must authenticate the employee/device, bind the direction and the
reference image to a one-use session, and enforce the outcome atomically. This
module does not prove that a frame originated from a physical camera.
"""

from __future__ import annotations

import base64
import binascii
import hashlib
import io
import math
import os
from pathlib import Path
from typing import Any
from uuid import UUID

import numpy as np
from PIL import Image, ImageOps, UnidentifiedImageError

from .challenge import evaluate_challenge
from .vectors import valid_vector

MAX_FRAME_BYTES = 250_000
MAX_REFERENCE_BYTES = 1_400_000
MAX_PIXELS = 2_000_000
MIN_EDGE = 64
MAX_EDGE = 2_000


class InvalidCapture(ValueError):
    """The request cannot be evaluated safely."""


def _decode_image(value: Any, *, reference: bool) -> tuple[bytes, np.ndarray]:
    if not isinstance(value, str) or not value:
        raise InvalidCapture("Imagem ausente")
    maximum = MAX_REFERENCE_BYTES if reference else MAX_FRAME_BYTES
    declared_format = None
    if value.startswith("data:"):
        try:
            header, encoded = value.split(",", 1)
        except ValueError as exc:
            raise InvalidCapture("Imagem inválida") from exc
        formats = {
            "data:image/jpeg;base64": "JPEG",
            "data:image/png;base64": "PNG",
            "data:image/webp;base64": "WEBP",
        }
        declared_format = formats.get(header.lower())
        if not declared_format or (not reference and declared_format != "JPEG"):
            raise InvalidCapture("Formato de imagem inválido")
    elif reference:
        encoded = value
    else:
        raise InvalidCapture("Formato de captura inválido")

    if len(encoded) > ((maximum + 2) // 3) * 4:
        raise InvalidCapture("Imagem excede o limite")
    try:
        raw = base64.b64decode(encoded, validate=True)
    except (binascii.Error, ValueError) as exc:
        raise InvalidCapture("Imagem inválida") from exc
    if not raw or len(raw) > maximum:
        raise InvalidCapture("Imagem excede o limite")

    try:
        with Image.open(io.BytesIO(raw)) as probe:
            width, height = probe.size
            image_format = probe.format
            if (
                image_format not in {"JPEG", "PNG", "WEBP"}
                or (declared_format and image_format != declared_format)
                or (not reference and image_format != "JPEG")
                or getattr(probe, "is_animated", False)
                or min(width, height) < MIN_EDGE
                or max(width, height) > MAX_EDGE
                or width * height > MAX_PIXELS
            ):
                raise InvalidCapture("Dimensões ou formato de imagem inválidos")
            probe.verify()
        with Image.open(io.BytesIO(raw)) as image:
            # Respect the orientation of uploaded reference photographs.
            rgb = np.asarray(ImageOps.exif_transpose(image).convert("RGB"))
            bgr = np.ascontiguousarray(rgb[:, :, ::-1])
    except (UnidentifiedImageError, OSError, ValueError, Image.DecompressionBombError) as exc:
        raise InvalidCapture("Imagem inválida") from exc
    return raw, bgr


def _unit_embedding(recognizer: Any, image: np.ndarray, landmarks: Any) -> np.ndarray:
    vector = np.asarray(recognizer.get_normalized_embedding(image, landmarks), dtype=np.float64)
    if vector.shape != (512,) or not np.isfinite(vector).all():
        raise InvalidCapture("Representação facial inválida")
    norm = float(np.linalg.norm(vector))
    if not math.isfinite(norm) or not 0.99 <= norm <= 1.01:
        raise InvalidCapture("Representação facial inválida")
    return vector


def _real_probability(result: Any) -> float:
    confidence = result.confidence
    if isinstance(confidence, bool) or not isinstance(confidence, (float, int)):
        raise InvalidCapture("Resposta antifraude inválida")
    confidence = float(confidence)
    if not math.isfinite(confidence) or not 0 <= confidence <= 1 or not isinstance(result.is_real, bool):
        raise InvalidCapture("Resposta antifraude inválida")
    # UniFace reports confidence of the selected class, not always p(real).
    return confidence if result.is_real else 1 - confidence


def verify_model_files(cache_dir: str, expected: dict[str, str]) -> None:
    """Fail before model construction if a pinned local weight is absent or changed."""
    root = Path(cache_dir).resolve(strict=True)
    for name, digest in expected.items():
        if Path(name).name != name or len(digest) != 64:
            raise RuntimeError("Registro de modelo inválido")
        path = root / name
        if path.is_symlink() or not path.is_file():
            raise RuntimeError("Modelo local indisponível")
        hasher = hashlib.sha256()
        with path.open("rb") as file:
            for chunk in iter(lambda: file.read(1024 * 1024), b""):
                hasher.update(chunk)
        if hasher.hexdigest() != digest:
            raise RuntimeError("Integridade do modelo inválida")


def load_models(min_detection_confidence: float) -> tuple[Any, Any, list[Any]]:
    """Load the explicitly selected weights on CPU after verifying the local cache."""
    from uniface.constants import AuraFaceWeights, MiniFASNetWeights, RetinaFaceWeights
    from uniface.detection import RetinaFace
    from uniface.recognition import AuraFace
    from uniface.spoofing import MiniFASNet

    # Values are from UniFace v4.5.0 at commit 1c366b7452955802e357fe5fe017c76a1d31a454.
    verify_model_files(os.environ.get("UNIFACE_CACHE_DIR", "/opt/uniface-models"), {
        "retinaface_r50.onnx": "905eac744dc165dbcd62960938a191de3fecea6bef198fb1c5e13e690bc6a828",
        "auraface_r100.onnx": "291665ffcaed5c78bd55c6c20bdf506c1232206a7f59ca145db3cd986fd1b77a",
        "minifasnet_v1se.onnx": "ebab7f90c7833fbccd46d3a555410e78d969db5438e169b6524be444862b3676",
        "minifasnet_v2.onnx": "b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907",
    })
    cpu = ["CPUExecutionProvider"]
    detector = RetinaFace(
        model_name=RetinaFaceWeights.RESNET50,
        confidence_threshold=min_detection_confidence,
        providers=cpu,
    )
    recognizer = AuraFace(model_name=AuraFaceWeights.R100, providers=cpu)
    spoofers = [
        MiniFASNet(model_name=MiniFASNetWeights.V1SE, providers=cpu),
        MiniFASNet(model_name=MiniFASNetWeights.V2, providers=cpu),
    ]
    return detector, recognizer, spoofers


def _validated_face(face: Any, image: np.ndarray, min_pixels: int, min_confidence: float) -> Any:
    try:
        bbox = np.asarray(face.bbox, dtype=float)
        landmarks = np.asarray(face.landmarks, dtype=float)
        confidence = float(face.confidence)
        height, width = image.shape[:2]
        valid = (
            bbox.shape == (4,)
            and landmarks.shape == (5, 2)
            and np.isfinite(bbox).all()
            and np.isfinite(landmarks).all()
            and math.isfinite(confidence)
            and min_confidence <= confidence <= 1
        )
        if valid:
            x1, y1, x2, y2 = bbox
            valid = (
                0 <= x1 < x2 <= width
                and 0 <= y1 < y2 <= height
                and min(x2 - x1, y2 - y1) >= min_pixels
                and (landmarks[:, 0] >= 0).all()
                and (landmarks[:, 0] <= width).all()
                and (landmarks[:, 1] >= 0).all()
                and (landmarks[:, 1] <= height).all()
            )
    except (AttributeError, TypeError, ValueError, OverflowError):
        valid = False
    if not valid:
        raise InvalidCapture("Rosto detectado inválido")
    return face


class InferenceEngine:
    def __init__(
        self,
        detector: Any,
        recognizer: Any,
        spoofers: list[Any],
        policy: dict[str, float],
        min_detection_confidence: float,
        min_face_pixels: int,
    ):
        if len(spoofers) != 2:
            raise ValueError("Dois modelos antifraude são obrigatórios")
        if (
            not math.isfinite(min_detection_confidence)
            or not 0.5 <= min_detection_confidence <= 1
            or type(min_face_pixels) is not int
            or not 16 <= min_face_pixels <= MAX_EDGE
        ):
            raise ValueError("Limites de detecção inválidos")
        self.detector = detector
        self.recognizer = recognizer
        self.spoofers = spoofers
        self.policy = policy
        self.min_detection_confidence = min_detection_confidence
        self.min_face_pixels = min_face_pixels

    def verify(self, request: Any) -> dict[str, Any]:
        if not isinstance(request, dict):
            raise InvalidCapture("Requisição inválida")
        mode = request.get("mode", "active")
        if not isinstance(mode, str):
            raise InvalidCapture("Modo de verificação inválido")
        expected_fields = {"session_id", "direction", "reference", "frames"}
        if mode == "passive":
            expected_fields.add("mode")
            if "trusted_templates" in request:
                expected_fields.add("trusted_templates")
        if mode not in {"active", "passive"} or set(request) != expected_fields:
            raise InvalidCapture("Modo de verificação inválido")
        try:
            session_id = str(UUID(request["session_id"]))
        except (ValueError, TypeError, AttributeError) as exc:
            raise InvalidCapture("Sessão inválida") from exc
        direction = request["direction"]
        frames = request["frames"]
        if (
            not isinstance(direction, str)
            or direction not in {"nose_left", "nose_right"}
            or not isinstance(frames, list)
            or len(frames) != 3
        ):
            raise InvalidCapture("Desafio inválido")

        _, reference = _decode_image(request["reference"], reference=True)
        reference_faces = self.detector.detect(reference)
        if len(reference_faces) != 1:
            raise InvalidCapture("Referência sem rosto único")
        reference_face = _validated_face(
            reference_faces[0], reference, self.min_face_pixels, self.min_detection_confidence
        )
        reference_vector = _unit_embedding(self.recognizer, reference, reference_face.landmarks)
        trusted_templates = request.get("trusted_templates", [])
        if not isinstance(trusted_templates, list) or len(trusted_templates) > 2:
            raise InvalidCapture("Referências confiáveis inválidas")
        anchors = [reference_vector, *[valid_vector(item) for item in trusted_templates]]

        samples = []
        for frame in frames:
            raw, image = _decode_image(frame, reference=False)
            faces = self.detector.detect(image)
            if len(faces) != 1:
                raise InvalidCapture("Captura sem rosto único")
            face = _validated_face(faces[0], image, self.min_face_pixels, self.min_detection_confidence)
            vector = _unit_embedding(self.recognizer, image, face.landmarks)
            similarity = max(float(np.clip(np.dot(anchor, vector), -1, 1)) for anchor in anchors)
            probabilities = [_real_probability(model.predict(image, face.bbox)) for model in self.spoofers]
            samples.append({
                "digest": hashlib.sha256(raw).hexdigest(),
                "face_count": len(faces),
                "landmarks": np.asarray(face.landmarks, dtype=float).tolist(),
                "real_confidence": min(probabilities),
                "cosine_similarity": similarity,
            })

        if mode == "passive":
            # Identity and both anti-spoofing models still have to pass for
            # every frame. Distinct frames do not establish camera authenticity.
            passed = len({sample["digest"] for sample in samples}) == 3 and all(
                sample["cosine_similarity"] >= self.policy["min_cosine_similarity"]
                and sample["real_confidence"] >= self.policy["min_real_confidence"]
                for sample in samples
            )
        else:
            try:
                passed = bool(evaluate_challenge(samples, direction, self.policy))
            except ValueError as exc:
                raise InvalidCapture("Desafio inválido") from exc
        return {
            "session_id": session_id,
            "passed": passed,
            "minimum_cosine": min(sample["cosine_similarity"] for sample in samples),
            "minimum_real_probability": min(sample["real_confidence"] for sample in samples),
            "models": "uniface-4.5.0:retinaface-r50:auraface-r100:minifasnet-v1se-v2",
        }
