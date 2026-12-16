import unittest
from types import SimpleNamespace
from unittest.mock import patch

import numpy as np

from services.uniface.identity import identify
from services.uniface.inference import InvalidCapture


class IdentifyTests(unittest.TestCase):
    def setUp(self):
        self.face = SimpleNamespace(landmarks="landmarks")
        self.engine = SimpleNamespace(
            detector=SimpleNamespace(detect=lambda image: [self.face]),
            recognizer=object(),
            min_face_pixels=80,
            min_detection_confidence=0.85,
        )
        self.request = {
            "session_id": "00000000-0000-4000-8000-000000000001",
            "frame": "capture",
            "references": [
                {"employee_id": "00000000-0000-4000-8000-000000000002", "reference": "ref1"},
                {"employee_id": "00000000-0000-4000-8000-000000000003", "reference": "ref2"},
            ],
        }

    def test_returns_best_candidates_in_order(self):
        vectors = {
            "capture": np.array([1.0, 0.0]),
            "ref1": np.array([0.7, 0.7]),
            "ref2": np.array([0.9, 0.4]),
        }
        with patch("services.uniface.identity._decode_image", side_effect=lambda v, **_: (b"", v)), \
             patch("services.uniface.identity._validated_face", side_effect=lambda face, *_: face), \
             patch("services.uniface.identity._unit_embedding", side_effect=lambda _r, img, _l: vectors[img]):
            result = identify(self.engine, self.request)
        self.assertEqual(result["matches"][0]["employee_id"], self.request["references"][1]["employee_id"])
        self.assertEqual(len(result["matches"]), 2)

    def test_rejects_more_than_one_captured_face(self):
        self.engine.detector.detect = lambda _image: [self.face, self.face]
        with patch("services.uniface.identity._decode_image", return_value=(b"", "image")):
            with self.assertRaises(InvalidCapture):
                identify(self.engine, self.request)

    def test_rejects_duplicate_employee_references(self):
        self.request["references"][1]["employee_id"] = self.request["references"][0]["employee_id"]
        with patch("services.uniface.identity._decode_image", side_effect=lambda v, **_: (b"", v)), \
             patch("services.uniface.identity._validated_face", side_effect=lambda face, *_: face), \
             patch("services.uniface.identity._unit_embedding", return_value=np.array([1.0, 0.0])):
            with self.assertRaises(InvalidCapture):
                identify(self.engine, self.request)

    def test_additional_vector_improves_only_its_own_candidate(self):
        first = np.zeros(512)
        first[0] = 1
        second = np.zeros(512)
        second[1] = 1
        self.request["references"][0]["templates"] = [first.tolist()]
        vectors = {"capture": first, "ref1": second, "ref2": second}
        with patch("services.uniface.identity._decode_image", side_effect=lambda v, **_: (b"", v)), \
             patch("services.uniface.identity._validated_face", side_effect=lambda face, *_: face), \
             patch("services.uniface.identity._unit_embedding", side_effect=lambda _r, img, _l: vectors[img]):
            result = identify(self.engine, self.request)
        self.assertEqual(result["matches"][0]["employee_id"], self.request["references"][0]["employee_id"])
        self.assertEqual(result["matches"][0]["score"], 1)
        self.assertEqual(result["matches"][1]["score"], 0)

    def test_rejects_invalid_additional_vector(self):
        self.request["references"][0]["templates"] = [[1.0, 0.0]]
        with patch("services.uniface.identity._decode_image", side_effect=lambda v, **_: (b"", v)), \
             patch("services.uniface.identity._validated_face", side_effect=lambda face, *_: face), \
             patch("services.uniface.identity._unit_embedding", return_value=np.array([1.0, 0.0])):
            with self.assertRaises(InvalidCapture):
                identify(self.engine, self.request)


if __name__ == "__main__":
    unittest.main()
