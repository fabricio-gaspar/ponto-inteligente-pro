import base64
import io
import unittest
from types import SimpleNamespace
from unittest.mock import Mock

import numpy as np
from PIL import Image

from services.uniface.inference import InferenceEngine, InvalidCapture
from services.uniface.vectors import extract_template


POLICY = {
    # Values below are synthetic test inputs, not operational calibration.
    "min_real_confidence": 0.90,
    "min_cosine_similarity": 0.80,
    "max_neutral_yaw": 0.10,
    "min_turn_delta": 0.15,
    "max_return_delta": 0.10,
}
SESSION = "a2e4d6ad-b7fb-4185-963b-3c677b9ead8a"


def image_data(shade=128, *, image_format="JPEG", size=(128, 128)):
    image = Image.new("RGB", size, (shade, shade, shade))
    output = io.BytesIO()
    image.save(output, format=image_format)
    media_type = {"JPEG": "jpeg", "PNG": "png", "WEBP": "webp"}[image_format]
    return f"data:image/{media_type};base64," + base64.b64encode(output.getvalue()).decode()


def sample_request():
    return {
        "session_id": SESSION,
        "direction": "nose_left",
        "reference": image_data(110),
        "frames": [image_data(120), image_data(130), image_data(140)],
    }


class FakeDetector:
    def __init__(self, *, multiple_on=None):
        self.calls = 0
        self.multiple_on = multiple_on

    def detect(self, image):
        self.calls += 1
        nose = 52.0 if self.calls == 3 else 60.0
        face = SimpleNamespace(
            bbox=np.array([20.0, 15.0, 108.0, 115.0]),
            landmarks=np.array([[40.0, 40.0], [80.0, 40.0], [nose, 60.0], [50.0, 75.0], [70.0, 75.0]]),
            confidence=0.99,
        )
        return [face, face] if self.calls == self.multiple_on else [face]


class FakeRecognizer:
    def get_normalized_embedding(self, image, landmarks):
        embedding = np.zeros(512)
        embedding[0] = 1
        return embedding


class FakeSpoofer:
    def __init__(self, real=True, confidence=0.99):
        self.result = SimpleNamespace(is_real=real, confidence=confidence)

    def predict(self, image, bbox):
        return self.result


def engine(*, detector=None, spoofers=None):
    return InferenceEngine(
        detector or FakeDetector(),
        FakeRecognizer(),
        spoofers or [FakeSpoofer(), FakeSpoofer()],
        dict(POLICY),
        0.85,
        40,
    )


class InferenceTests(unittest.TestCase):
    def test_matching_server_observations_require_all_three_challenge_steps(self):
        response = engine().verify(sample_request())
        self.assertTrue(response["passed"])
        self.assertEqual(response["session_id"], SESSION)
        self.assertEqual(response["minimum_cosine"], 1)

    def test_repeated_capture_or_spoof_does_not_pass(self):
        repeated = sample_request()
        repeated["frames"][1] = repeated["frames"][0]
        repeated_result = engine().verify(repeated)
        self.assertFalse(repeated_result["passed"])
        rejected = engine(spoofers=[FakeSpoofer(), FakeSpoofer(real=False, confidence=0.99)])
        result = rejected.verify(sample_request())
        self.assertFalse(result["passed"])
        self.assertAlmostEqual(result["minimum_real_probability"], 0.01)

    def test_passive_check_requires_no_head_turn_but_rejects_spoofs_and_duplicate_frames(self):
        request = sample_request()
        request["mode"] = "passive"

        class StillDetector(FakeDetector):
            def detect(self, image):
                face = super().detect(image)[0]
                face.landmarks[2][0] = 60.0
                return [face]

        self.assertTrue(engine(detector=StillDetector()).verify(request)["passed"])
        spoof = engine(detector=StillDetector(), spoofers=[FakeSpoofer(), FakeSpoofer(real=False, confidence=0.99)])
        self.assertFalse(spoof.verify(request)["passed"])
        request["frames"][1] = request["frames"][0]
        self.assertFalse(engine(detector=StillDetector()).verify(request)["passed"])

    def test_passive_check_accepts_a_trusted_reference_but_keeps_anti_spoofing(self):
        class DifferentReference:
            def __init__(self):
                self.calls = 0

            def get_normalized_embedding(self, image, landmarks):
                self.calls += 1
                value = np.zeros(512)
                value[0 if self.calls == 1 else 1] = 1
                return value

        trusted = np.zeros(512)
        trusted[1] = 1
        request = sample_request()
        request.update(mode="passive", trusted_templates=[trusted.tolist()])
        candidate = engine()
        candidate.recognizer = DifferentReference()
        self.assertTrue(candidate.verify(request)["passed"])
        request["trusted_templates"] = []
        candidate = engine()
        candidate.recognizer = DifferentReference()
        self.assertFalse(candidate.verify(request)["passed"])

    def test_extracts_only_validated_face_vectors(self):
        request = {"session_id": SESSION, "frame": image_data(120)}
        result = extract_template(engine(), request)
        self.assertTrue(result["passed"])
        self.assertEqual(len(result["vector"]), 512)
        rejected = engine(spoofers=[FakeSpoofer(), FakeSpoofer(real=False, confidence=0.99)])
        self.assertFalse(extract_template(rejected, request)["passed"])

    def test_client_cannot_supply_passed_scores_reference_url_or_extra_fields(self):
        for field, value in (("passed", True), ("score", 1.0), ("reference_url", "http://example.invalid")):
            request = sample_request()
            request[field] = value
            detector = Mock()
            with self.subTest(field=field), self.assertRaises(InvalidCapture):
                engine(detector=detector).verify(request)
            detector.detect.assert_not_called()

    def test_no_or_multiple_faces_fail_in_reference_and_capture(self):
        for call in (1, 2, 3, 4):
            with self.subTest(call=call), self.assertRaises(InvalidCapture):
                engine(detector=FakeDetector(multiple_on=call)).verify(sample_request())

    def test_low_confidence_small_or_out_of_bounds_faces_fail_closed(self):
        for change in ("confidence", "small", "outside", "landmarks"):
            class InvalidDetector(FakeDetector):
                def detect(self, image):
                    face = super().detect(image)[0]
                    if change == "confidence":
                        face.confidence = 0.20
                    elif change == "small":
                        face.bbox = np.array([20.0, 20.0, 30.0, 30.0])
                    elif change == "outside":
                        face.bbox = np.array([-1.0, 20.0, 80.0, 80.0])
                    else:
                        face.landmarks[0][0] = np.nan
                    return [face]

            with self.subTest(change=change), self.assertRaises(InvalidCapture):
                engine(detector=InvalidDetector()).verify(sample_request())

    def test_invalid_images_and_wrong_frame_format_fail_closed(self):
        for frame in ("", "https://example.invalid/a.jpg", "data:image/jpeg;base64,!!!", image_data(image_format="PNG")):
            request = sample_request()
            request["frames"][0] = frame
            with self.subTest(frame=frame[:30]), self.assertRaises(InvalidCapture):
                engine().verify(request)
        request = sample_request()
        request["reference"] = image_data(size=(2001, 64))
        with self.assertRaises(InvalidCapture):
            engine().verify(request)

    def test_reference_accepts_existing_supported_image_formats(self):
        for image_format in ("JPEG", "PNG", "WEBP"):
            request = sample_request()
            request["reference"] = image_data(image_format=image_format)
            with self.subTest(image_format=image_format):
                self.assertTrue(engine().verify(request)["passed"])


if __name__ == "__main__":
    unittest.main()
