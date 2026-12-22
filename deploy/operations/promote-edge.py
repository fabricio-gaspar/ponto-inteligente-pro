#!/usr/bin/env python3
"""Promove somente arquivos gerenciados das funções, preservando o runtime."""
import argparse
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path, PurePosixPath

LIVE = Path("/opt/ponto-sistema-wfd/volumes/functions")
RECORDS = Path("/opt/ponto-sistema-wfd/deployments")
CONTAINER = "ponto-supabase-functions"
SMOKE = ("record-punch", "kiosk-terminal", "biometric-session", "access-admin",
         "commercial-status", "master-customer-password")
ORIGIN = "https://seasaembalagens.wfponto.com.br"


def digest(data):
    return hashlib.sha256(data).hexdigest()


def safe_path(root, name):
    parts = PurePosixPath(name).parts
    if not parts or name.startswith("/") or any(p in (".", "..", "/") for p in parts):
        raise RuntimeError("Caminho inválido.")
    path = root
    for part in parts:
        path = path / part
        if path.is_symlink():
            raise RuntimeError("Link simbólico não permitido.")
    return path


def write_atomic(path, data, mode):
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, name = tempfile.mkstemp(prefix=".wfponto-", dir=path.parent)
    try:
        with os.fdopen(fd, "wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.chmod(name, mode)
        os.replace(name, path)
    finally:
        if os.path.exists(name):
            os.unlink(name)


def bundle_files(bundle, commit):
    manifest = json.loads((bundle / "manifest.json").read_text())
    if manifest.get("version") != 1 or manifest.get("commit") != commit or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise RuntimeError("Manifesto inválido.")
    result = {}
    for name, expected in manifest["files"].items():
        source = safe_path(bundle, name)
        data = source.read_bytes()
        if digest(data) != expected:
            raise RuntimeError("Hash divergente.")
        if name == "deno.lock":
            continue
        if not name.startswith("functions/"):
            raise RuntimeError("Arquivo fora do escopo.")
        relative = name[len("functions/"):]
        if not (relative.endswith(".ts") or relative.endswith("/deno.json") or relative.endswith("/deno.lock")):
            raise RuntimeError("Tipo de arquivo fora do escopo.")
        if relative.startswith(("main/", "hello/")) or relative == "deno.jsonc":
            raise RuntimeError("O pacote não pode substituir o runtime.")
        safe_path(LIVE, relative)
        result[relative] = data
    if not result or "record-punch/index.ts" not in result:
        raise RuntimeError("Pacote incompleto.")
    return result


def restart_and_check():
    subprocess.run(["docker", "restart", CONTAINER], check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    for _ in range(90):
        status = subprocess.check_output(
            ["docker", "inspect", "--format", "{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}", CONTAINER],
            text=True,
        ).strip()
        if status in ("healthy", "running"):
            break
        time.sleep(1)
    else:
        raise RuntimeError("O runtime não ficou saudável.")
    for function in SMOKE:
        response = subprocess.check_output([
            "curl", "--silent", "--show-error", "--proto", "=https", "--max-time", "25",
            "--request", "OPTIONS", "--header", "Origin: " + ORIGIN,
            "--header", "Access-Control-Request-Method: POST", "--dump-header", "-",
            "--output", "/dev/null", "--write-out", "\n%{http_code}",
            ORIGIN + "/functions/v1/" + function,
        ], text=True)
        headers, status = response.rsplit("\n", 1)
        origins = [line.split(":", 1)[1].strip() for line in headers.splitlines()
                   if line.lower().startswith("access-control-allow-origin:")]
        if status != "204" or not origins or origins[-1] != ORIGIN:
            raise RuntimeError("Verificação pública do runtime falhou.")


def rollback(record):
    state = json.loads((record / "state.json").read_text())
    for name, item in state["files"].items():
        target = safe_path(LIVE, name)
        current = digest(target.read_bytes()) if target.exists() else None
        if current not in (item["old"], item["new"]):
            raise RuntimeError("Arquivo mudou após a publicação. Reversão recusada.")
    for name, item in state["files"].items():
        target = safe_path(LIVE, name)
        if item["old"] is None:
            if target.exists():
                target.unlink()
        else:
            data = safe_path(record / "before", name).read_bytes()
            if digest(data) != item["old"]:
                raise RuntimeError("Cópia de reversão inválida.")
            write_atomic(target, data, item["mode"])
    restart_and_check()


def promote(bundle, commit, apply, expected_baseline=None):
    files = bundle_files(bundle, commit)
    changes = {}
    baseline = {}
    for name, data in files.items():
        target = safe_path(LIVE, name)
        old = digest(target.read_bytes()) if target.exists() else None
        baseline[name] = old
        if old != digest(data):
            changes[name] = {"old": old, "new": digest(data),
                             "mode": target.stat().st_mode & 0o777 if target.exists() else 0o644}
    baseline_hash = digest(json.dumps(baseline, sort_keys=True).encode())
    print(f"Arquivos gerenciados {len(files)}, alterações {len(changes)}. Base {baseline_hash}.", flush=True)
    if apply and expected_baseline != baseline_hash:
        raise RuntimeError("A base ativa mudou desde a verificação.")
    if not apply or not changes:
        return
    record = Path(tempfile.mkdtemp(prefix="edge-" + commit[:12] + "-", dir=RECORDS))
    for name, item in changes.items():
        if item["old"] is not None:
            destination = safe_path(record / "before", name)
            destination.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(safe_path(LIVE, name), destination)
    (record / "state.json").write_text(json.dumps({"commit": commit, "files": changes}))
    (record / "state.json").chmod(0o600)
    try:
        for name, item in changes.items():
            write_atomic(safe_path(LIVE, name), files[name], item["mode"])
        restart_and_check()
    except BaseException:
        rollback(record)
        print("Alterações revertidas.", file=sys.stderr)
        raise
    print("Funções publicadas. Registro de reversão:", record)


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action", required=True)
    for action in ("check", "apply"):
        p = sub.add_parser(action)
        p.add_argument("bundle", type=Path)
        p.add_argument("commit")
        if action == "apply":
            p.add_argument("baseline")
    sub.add_parser("rollback").add_argument("record", type=Path)
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise RuntimeError("Administrador necessário.")
    with (RECORDS / ".platform-promotion.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.action == "rollback":
            record = args.record.resolve()
            if record.parent != RECORDS.resolve() or not record.name.startswith("edge-"):
                raise RuntimeError("Registro inválido.")
            rollback(record)
            print("Funções revertidas.")
        else:
            promote(args.bundle, args.commit, args.action == "apply", getattr(args, "baseline", None))


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Operação interrompida:", type(error).__name__, file=sys.stderr)
        sys.exit(1)
