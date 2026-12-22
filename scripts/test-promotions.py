#!/usr/bin/env python3
import hashlib
import importlib.util
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).resolve().parent.parent


def load(name):
    spec = importlib.util.spec_from_file_location(name, ROOT / "deploy/operations" / (name + ".py"))
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


class PromotionTest(unittest.TestCase):
    def test_verificadores_https(self):
        edge = load("promote-edge")
        frontend = load("promote-frontend")
        real = subprocess.check_output

        def responses(args, **kwargs):
            if args[0] == "docker":
                return "healthy"
            if args[0] == "curl":
                return "HTTP/2 204\r\naccess-control-allow-origin: " + edge.ORIGIN + "\r\n\r\n\n204"
            return real(args, **kwargs)

        with patch.object(edge.subprocess, "run"), patch.object(edge.subprocess, "check_output", side_effect=responses):
            edge.restart_and_check()
        with tempfile.TemporaryDirectory() as tmp:
            targets = Path(tmp) / "targets"
            targets.write_text("https://wfponto.com.br/\n")
            commit = "a" * 40
            data = b"pagina"
            def frontend_response(args, **kwargs):
                output = json.dumps({"commit": commit}).encode() if "wf-release.json" in args[-1] else data
                return subprocess.CompletedProcess(args, 0, stdout=output)
            with patch.object(frontend, "TARGETS", targets), \
                    patch.object(frontend.subprocess, "run", side_effect=frontend_response):
                frontend.health(hashlib.sha256(data).hexdigest(), commit)

    def test_frontend_rollback(self):
        frontend = load("promote-frontend")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            base = root / "web"
            (base / "releases").mkdir(parents=True)
            (base / "releases/abc1234/dist/assets").mkdir(parents=True)
            (base / "releases/abc1234/dist/assets/old.js").write_text("anterior")
            records = root / "records"
            records.mkdir()
            config = root / "nginx"
            original = b"root /var/www/wfponto/releases/abc1234/dist;\n"
            config.write_bytes(original)
            dist = root / "dist"
            dist.mkdir()
            (dist / "index.html").write_text("teste")
            archive = root / "frontend.tar.gz"
            commit = "a" * 40
            subprocess.run([sys.executable, str(ROOT / "scripts/frontend-bundle.py"), str(dist), commit, str(archive)],
                           check=True, stdout=subprocess.DEVNULL)
            checksum = hashlib.sha256(archive.read_bytes()).hexdigest()
            with patch.multiple(frontend, BASE=base, NGINX=config, RECORDS=records), \
                    patch.object(frontend, "command"), patch.object(frontend, "health", side_effect=RuntimeError):
                with self.assertRaises(RuntimeError):
                    frontend.promote(archive, checksum, commit, True)
                self.assertEqual(config.read_bytes(), original)
                self.assertFalse((base / "current").exists())
                self.assertEqual((base / ("releases/" + commit + "/dist/assets/old.js")).read_text(), "anterior")
            # Uma versão retida não pode ser sobrescrita.
            with self.assertRaises(RuntimeError):
                with patch.multiple(frontend, BASE=base, NGINX=config, RECORDS=records):
                    frontend.promote(archive, checksum, commit, False)

    def test_edge_baseline_e_reversao(self):
        edge = load("promote-edge")
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            live = root / "live"
            live.mkdir()
            records = root / "records"
            records.mkdir()
            bundle = root / "bundle"
            source = bundle / "functions/record-punch/index.ts"
            source.parent.mkdir(parents=True)
            source.write_bytes(b"novo")
            old = live / "record-punch/index.ts"
            old.parent.mkdir()
            old.write_bytes(b"antigo")
            commit = "b" * 40
            (bundle / "manifest.json").write_text(json.dumps({
                "version": 1, "commit": commit,
                "files": {"functions/record-punch/index.ts": hashlib.sha256(b"novo").hexdigest()},
            }))
            with patch.multiple(edge, LIVE=live, RECORDS=records), patch.object(edge, "restart_and_check"):
                with self.assertRaises(RuntimeError):
                    edge.promote(bundle, commit, True, "incorreto")
                baseline = edge.digest(json.dumps({"record-punch/index.ts": edge.digest(b"antigo")}, sort_keys=True).encode())
                edge.promote(bundle, commit, True, baseline)
                self.assertEqual(old.read_bytes(), b"novo")
                edge.rollback(next(records.iterdir()))
                self.assertEqual(old.read_bytes(), b"antigo")


if __name__ == "__main__":
    unittest.main()
