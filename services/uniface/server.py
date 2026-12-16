"""Private experimental inference endpoint; not wired to Ponto production.

The HTTP caller must be a trusted backend on an isolated network. It is
responsible for authorization, one-use session binding and atomic persistence.
"""

from __future__ import annotations

import hmac
import json
import math
import os
import signal
import socket
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from socketserver import ThreadingMixIn
from typing import Any

from .inference import InferenceEngine, InvalidCapture, load_models

MAX_BODY_BYTES = 3_000_000
ENV_POLICY = {
    "min_real_confidence": "UNIFACE_MIN_REAL_CONFIDENCE",
    "min_cosine_similarity": "UNIFACE_MIN_COSINE_SIMILARITY",
    "max_neutral_yaw": "UNIFACE_MAX_NEUTRAL_YAW",
    "min_turn_delta": "UNIFACE_MIN_TURN_DELTA",
    "max_return_delta": "UNIFACE_MAX_RETURN_DELTA",
}


def load_settings(environ: dict[str, str]) -> tuple[str, dict[str, float], str, float, int]:
    token = environ.get("UNIFACE_INTERNAL_TOKEN", "")
    if len(token) < 32 or len(token) > 256 or not token.isascii() or any(c.isspace() for c in token):
        raise ValueError("Token interno não configurado")
    calibration = environ.get("UNIFACE_CALIBRATION_REFERENCE", "").strip()
    if not calibration or len(calibration) > 120:
        raise ValueError("Referência de calibração não configurada")
    policy: dict[str, float] = {}
    for key, variable in ENV_POLICY.items():
        try:
            value = float(environ[variable])
        except (KeyError, ValueError) as exc:
            raise ValueError("Limiares do UniFace não configurados") from exc
        if not math.isfinite(value) or not 0 < value <= 1:
            raise ValueError("Limiar do UniFace inválido")
        policy[key] = value
    if policy["min_real_confidence"] < 0.5:
        raise ValueError("Limiar antifraude inválido")
    try:
        detection_confidence = float(environ["UNIFACE_MIN_DETECTION_CONFIDENCE"])
        min_face_pixels = int(environ["UNIFACE_MIN_FACE_PIXELS"])
    except (KeyError, ValueError) as exc:
        raise ValueError("Limites de detecção não configurados") from exc
    if (
        not math.isfinite(detection_confidence)
        or not 0.5 <= detection_confidence <= 1
        or not 16 <= min_face_pixels <= 2_000
    ):
        raise ValueError("Limites de detecção inválidos")
    return token, policy, calibration, detection_confidence, min_face_pixels


def _unique_object(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("Chave JSON duplicada")
        result[key] = value
    return result


class InferenceHTTPServer(ThreadingMixIn, HTTPServer):
    # One inference at a time; a small number of other connections can receive
    # an immediate busy response rather than waiting behind the CPU job.
    request_queue_size = 8
    daemon_threads = True
    block_on_close = False

    def __init__(self, address: tuple[str, int], token: str, engine: Any, calibration: str):
        self.token = token
        self.engine = engine
        self.calibration = calibration
        self.connections = threading.BoundedSemaphore(4)
        self.inference = threading.BoundedSemaphore(1)
        super().__init__(address, Handler)

    def process_request(self, request: Any, client_address: Any) -> None:
        if not self.connections.acquire(blocking=False):
            self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except BaseException:
            self.connections.release()
            raise

    def process_request_thread(self, request: Any, client_address: Any) -> None:
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.connections.release()


class Handler(BaseHTTPRequestHandler):
    server: InferenceHTTPServer
    server_version = "PontoBiometric"
    sys_version = ""

    def setup(self) -> None:
        super().setup()
        self.connection.settimeout(15)

    def log_message(self, format: str, *args: Any) -> None:
        # Requests may contain biometric material. Never log URLs, headers or bodies.
        return

    def _reply(self, status: int, body: dict[str, Any], *, retry_after: int | None = None) -> None:
        encoded = json.dumps(body, separators=(",", ":"), allow_nan=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Cache-Control", "no-store")
        if retry_after is not None:
            self.send_header("Retry-After", str(retry_after))
        self.end_headers()
        self.wfile.write(encoded)

    def _authorized(self) -> bool:
        values = self.headers.get_all("Authorization", [])
        if len(values) != 1:
            return False
        candidate = values[0]
        if not candidate.startswith("Bearer ") or not candidate.isascii():
            return False
        return hmac.compare_digest(candidate[7:], self.server.token)

    def do_GET(self) -> None:
        if not self._authorized():
            self._reply(401, {"error": "unauthorized"})
        elif self.path != "/health":
            self._reply(404, {"error": "not_found"})
        else:
            self._reply(200, {"ready": True, "calibration": self.server.calibration})

    def do_POST(self) -> None:
        if not self._authorized():
            self._reply(401, {"error": "unauthorized"})
            return
        if self.path != "/verify":
            self._reply(404, {"error": "not_found"})
            return
        if self.headers.get("Transfer-Encoding") or self.headers.get_content_type() != "application/json":
            self._reply(400, {"error": "invalid_request"})
            return
        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1 or not lengths[0].isdigit():
            self._reply(411, {"error": "length_required"})
            return
        size = int(lengths[0])
        if not 0 < size <= MAX_BODY_BYTES:
            self._reply(413, {"error": "request_too_large"})
            return
        if not self.server.inference.acquire(blocking=False):
            self._reply(503, {"error": "busy"}, retry_after=5)
            return
        try:
            raw = self.rfile.read(size)
            if len(raw) != size:
                raise ValueError("Requisição incompleta")
            payload = json.loads(raw, object_pairs_hook=_unique_object)
            result = self.server.engine.verify(payload)
            result["calibration"] = self.server.calibration
            self._reply(200, result)
        except (InvalidCapture, ValueError, UnicodeDecodeError, json.JSONDecodeError):
            self._reply(422, {"error": "invalid_capture"})
        except (TimeoutError, socket.timeout):
            self._reply(408, {"error": "timeout"})
        except Exception:
            # Do not print exception details: libraries may include input data.
            self._reply(503, {"error": "inference_unavailable"})
        finally:
            self.server.inference.release()


def main() -> None:
    token, policy, calibration, detection_confidence, min_face_pixels = load_settings(dict(os.environ))
    detector, recognizer, spoofers = load_models(detection_confidence)
    engine = InferenceEngine(detector, recognizer, spoofers, policy, detection_confidence, min_face_pixels)
    host = os.environ.get("UNIFACE_BIND", "127.0.0.1")
    port = int(os.environ.get("UNIFACE_PORT", "8080"))
    if not 1 <= port <= 65535:
        raise ValueError("Porta inválida")
    server = InferenceHTTPServer((host, port), token, engine, calibration)

    def terminate(_signum: int, _frame: Any) -> None:
        # A stopped inference has no persisted side effects and fails closed in
        # the caller. A handler is required because this Python process is PID 1.
        raise SystemExit(0)

    signal.signal(signal.SIGTERM, terminate)
    try:
        server.serve_forever()
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
