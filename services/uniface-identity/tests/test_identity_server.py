import json
import threading
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError
from urllib.request import Request, urlopen

from services.uniface import identity_server, server


TOKEN = "synthetic-test-token-with-more-than-32-characters"


class IdentityHTTPTests(unittest.TestCase):
    def setUp(self):
        self.previous_handler = server.Handler
        server.Handler = identity_server.IdentifyHandler
        self.engine = Mock()
        self.server = server.InferenceHTTPServer(("127.0.0.1", 0), TOKEN, self.engine, "synthetic-tests-only")
        self.port = self.server.server_address[1]
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=3)
        server.Handler = self.previous_handler

    def request(self, path, *, token=TOKEN, payload=b"{}", content_type="application/json"):
        headers = {"Content-Type": content_type}
        if token is not None:
            headers["Authorization"] = "Bearer " + token
        request = Request(f"http://127.0.0.1:{self.port}{path}", method="POST", headers=headers, data=payload)
        try:
            with urlopen(request, timeout=3) as response:
                return response.status, json.load(response)
        except HTTPError as error:
            return error.code, json.load(error)

    def test_identification_and_template_require_internal_authentication(self):
        with patch.object(identity_server, "identify") as identify, patch.object(identity_server, "extract_template") as extract:
            for path in ("/identify", "/template"):
                for token in (None, "wrong"):
                    with self.subTest(path=path, token=token):
                        self.assertEqual(self.request(path, token=token)[0], 401)
            identify.assert_not_called()
            extract.assert_not_called()

    def test_rejects_duplicate_fields_and_wrong_content_type(self):
        with patch.object(identity_server, "identify") as identify:
            self.assertEqual(self.request("/identify", payload=b'{"x":1,"x":2}')[0], 422)
            self.assertEqual(self.request("/identify", content_type="text/plain")[0], 400)
            identify.assert_not_called()

    def test_routes_valid_requests_to_the_correct_function(self):
        with patch.object(identity_server, "identify", return_value={"matches": []}) as identify, \
             patch.object(identity_server, "extract_template", return_value={"passed": False}) as extract:
            self.assertEqual(self.request("/identify", payload=b'{"sample":"synthetic"}'), (200, {"matches": []}))
            self.assertEqual(self.request("/template", payload=b'{"sample":"synthetic"}'), (200, {"passed": False}))
            identify.assert_called_once_with(self.engine, {"sample": "synthetic"})
            extract.assert_called_once_with(self.engine, {"sample": "synthetic"})

    def test_busy_inference_is_refused(self):
        self.server.inference.acquire()
        try:
            with patch.object(identity_server, "identify") as identify:
                self.assertEqual(self.request("/identify"), (503, {"error": "busy"}))
                identify.assert_not_called()
        finally:
            self.server.inference.release()


if __name__ == "__main__":
    unittest.main()
