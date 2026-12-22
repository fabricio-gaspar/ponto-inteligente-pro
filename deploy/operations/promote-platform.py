#!/usr/bin/env python3
"""Coordena a publicação de funções e frontend sem aplicar migrações implicitamente."""
import argparse
import fcntl
import re
import subprocess
import sys
from pathlib import Path

RECORDS = Path("/opt/ponto-sistema-wfd/deployments")
SCHEMA = Path("/etc/wfponto/schema-source.sha256")
HERE = Path(__file__).resolve().parent


def run(*args):
    result = subprocess.run([sys.executable, *map(str, args)], capture_output=True, text=True)
    if result.returncode:
        if result.stderr:
            print(result.stderr.strip(), file=sys.stderr)
        raise RuntimeError("Etapa de publicação falhou. Consulte o registro da etapa.")
    return result.stdout


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=("check", "apply"))
    parser.add_argument("--edge", required=True, type=Path)
    parser.add_argument("--frontend", required=True, type=Path)
    parser.add_argument("--frontend-sha256", required=True)
    parser.add_argument("--commit", required=True)
    parser.add_argument("--schema-sha256", required=True)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{64}", args.schema_sha256) or SCHEMA.read_text().strip() != args.schema_sha256:
        raise RuntimeError("O esquema de origem mudou. Migração e homologação são necessárias.")
    edge = HERE / "promote-edge.py"
    frontend = HERE / "promote-frontend.py"
    with (RECORDS / ".platform-transaction.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        output = run(edge, "check", args.edge, args.commit)
        baseline = re.search(r"Base ([a-f0-9]{64})\.", output)
        if not baseline:
            raise RuntimeError("Base das funções indisponível.")
        run(frontend, "check", args.frontend, args.frontend_sha256, args.commit)
        print("Pacotes e base verificados.", flush=True)
        if args.action == "check":
            return
        output = run(edge, "apply", args.edge, args.commit, baseline.group(1))
        record = re.search(r"Registro de reversão: (/[^\n]+)", output)
        try:
            result = run(frontend, "apply", args.frontend, args.frontend_sha256, args.commit)
        except BaseException:
            if record:
                run(edge, "rollback", record.group(1))
                print("Funções anteriores restauradas.", file=sys.stderr)
            raise
        if record:
            print(output.strip())
        print(result.strip())


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Operação interrompida:", type(error).__name__, file=sys.stderr)
        sys.exit(1)
