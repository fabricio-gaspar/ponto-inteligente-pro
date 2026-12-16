import http.client
import json
import threading
import unittest
from unittest.mock import Mock
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from services.uniface.server import InferenceHTTPServer, load_settings


TOKEN = "synthetic-test-token-with-more-than-32-characters"
VALID_ENV = {
    "UNIFACE_INTERNAL_TOKEN": TOKEN,
    "UNIFACE_CALIBRATION_REFERENCE": "synthetic-tests-only",
    "UNIFACE_MIN_REAL_CONFIDENCE": "0.95",
    "UNIFACE_MIN_COSINE_SIMILARITY": "0.60",
    "UNIFACE_MAX_NEUTRAL_YAW": "0.20",
    "UNIFACE_MIN_TURN_DELTA": "0.15",
    "UNIFACE_MAX_RETURN_DELTA": "0.10",
    "UNIFACE_MIN_DETECTION_CONFIDENCE": "0.85",
    "UNIFACE_MIN_FACE_PIXELS": "40",
}


class SettingsTests(unittest.TestCase):
    def test_configuration_requires_explicit_calibration_and_all_thresholds(self):
        token, policy, calibration, detection, pixels = load_settings(VALID_ENV)
        self.assertEqual(token, TOKEN)
        self.assertEqual(calibration, "synthetic-tests-only")
        self.assertEqual(policy["min_real_confidence"], 0.95)
        self.assertEqual((detection, pixels), (0.85, 40))
        for key in VALID_ENV:
            missing = dict(VALID_ENV)
            del missing[key]
            with self.subTest(missing=key), self.assertRaises(ValueError):
                load_settings(missing)

    def test_rejects_nonfinite_weak_or_malformed_settings(self):
        for key, value in [
            ("UNIFACE_INTERNAL_TOKEN", "short"),
            ("UNIFACE_MIN_REAL_CONFIDENCE", "0.49"),
            ("UNIFACE_MIN_COSINE_SIMILARITY", "NaN"),
            ("UNIFACE_MIN_TURN_DELTA", "0"),
            ("UNIFACE_MAX_RETURN_DELTA", "2"),
            ("UNIFACE_MIN_DETECTION_CONFIDENCE", "0.49"),
            ("UNIFACE_MIN_FACE_PIXELS", "15"),
        ]:
            invalid = dict(VALID_ENV, **{key: value})
            with self.subTest(key=key), self.assertRaises(ValueError):
                load_settings(invalid)


class HTTPTests(unittest.TestCase):
    def setUp(self):
        self.engine = Mock()
        self.engine.verify.return_value = {"session_id": "synthetic", "passed": False}
        self.server = InferenceHTTPServer(("127.0.0.1", 0), TOKEN, self.engine, "synthetic-tests-only")
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)

    def request(self, path, *, token=TOKEN, payload=None, content_type="application/json"):
        headers = {"Content-Type": content_type}
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        request = Request(
            f"http://127.0.0.1:{self.port}{path}",
            method="POST" if payload is not None else "GET",
            headers=headers,
            data=payload,
        )
        try:
            with urlopen(request, timeout=3) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            return error.code, json.load(error)

    def test_inference_requires_internal_authentication(self):
        for token in (None, "wrong"):
            status, _ = self.request("/verify", token=token, payload=b"{}")
            self.assertEqual(status, 401)
        self.engine.verify.assert_not_called()

    def test_duplicate_keys_and_wrong_content_type_never_reach_engine(self):
        status, _ = self.request("/verify", payload=b'{"session_id":"one","session_id":"two"}')
        self.assertEqual(status, 422)
        status, _ = self.request("/verify", payload=b"{}", content_type="text/plain")
        self.assertEqual(status, 400)
        self.engine.verify.assert_not_called()

    def test_oversized_body_is_rejected_before_reading_it(self):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=3)
        try:
            connection.putrequest("POST", "/verify")
            connection.putheader("Authorization", "Bearer " + TOKEN)
            connection.putheader("Content-Type", "application/json")
            connection.putheader("Content-Length", "3000001")
            connection.endheaders()
            response = connection.getresponse()
            self.assertEqual(response.status, 413)
            response.read()
        finally:
            connection.close()
        self.engine.verify.assert_not_called()

    def test_response_for_trusted_caller(self):
        status, result = self.request("/verify", payload=b'{"sample":"synthetic"}')
        self.assertEqual(status, 200)
        self.assertFalse(result["passed"])
        self.assertEqual(result["calibration"], "synthetic-tests-only")
        self.engine.verify.assert_called_once_with({"sample": "synthetic"})
        status, health = self.request("/health")
        self.assertEqual(status, 200)
        self.assertTrue(health["ready"])

    def test_busy_inference_is_rejected_without_an_unbounded_queue(self):
        started = threading.Event()
        release = threading.Event()

        def blocking_inference(payload):
            started.set()
            if not release.wait(timeout=5):
                raise TimeoutError("Synthetic test timed out")
            return {"session_id": "synthetic", "passed": False}

        self.engine.verify.side_effect = blocking_inference
        first_result = []
        first = threading.Thread(target=lambda: first_result.append(self.request("/verify", payload=b"{}")))
        first.start()
        try:
            self.assertTrue(started.wait(timeout=3))
            status, body = self.request("/verify", payload=b"{}")
            self.assertEqual((status, body["error"]), (503, "busy"))
            self.assertEqual(self.engine.verify.call_count, 1)
        finally:
            release.set()
            first.join(timeout=5)
        self.assertEqual(first_result[0][0], 200)


if __name__ == "__main__":
    unittest.main()
