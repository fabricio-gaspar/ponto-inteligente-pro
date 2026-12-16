"""Add private identification to the existing authenticated UniFace server."""

from __future__ import annotations

import json
import socket

from . import server
from .identity import identify
from .inference import InvalidCapture
from .vectors import extract_template


class IdentifyHandler(server.Handler):
    def do_POST(self) -> None:
        if self.path not in {"/identify", "/template"}:
            super().do_POST()
            return
        if not self._authorized():
            self._reply(401, {"error": "unauthorized"})
            return
        if self.headers.get("Transfer-Encoding") or self.headers.get_content_type() != "application/json":
            self._reply(400, {"error": "invalid_request"})
            return
        lengths = self.headers.get_all("Content-Length", [])
        if len(lengths) != 1 or not lengths[0].isdigit():
            self._reply(411, {"error": "length_required"})
            return
        size = int(lengths[0])
        if not 0 < size <= server.MAX_BODY_BYTES:
            self._reply(413, {"error": "request_too_large"})
            return
        if not self.server.inference.acquire(blocking=False):
            self._reply(503, {"error": "busy"}, retry_after=5)
            return
        try:
            raw = self.rfile.read(size)
            if len(raw) != size:
                raise ValueError("Requisição incompleta")
            payload = json.loads(raw, object_pairs_hook=server._unique_object)
            result = (identify if self.path == "/identify" else extract_template)(self.server.engine, payload)
            self._reply(200, result)
        except (InvalidCapture, ValueError, UnicodeDecodeError, json.JSONDecodeError):
            self._reply(422, {"error": "invalid_capture"})
        except (TimeoutError, socket.timeout):
            self._reply(408, {"error": "timeout"})
        except Exception:
            # Model exceptions can contain input data; do not log them.
            self._reply(503, {"error": "inference_unavailable"})
        finally:
            self.server.inference.release()


if __name__ == "__main__":
    server.Handler = IdentifyHandler
    server.main()
