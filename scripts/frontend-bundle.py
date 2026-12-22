#!/usr/bin/env python3
"""Gera um pacote verificável do frontend sem incluir arquivos fora de dist."""
import argparse
import hashlib
import json
import re
import tarfile
import tempfile
from pathlib import Path


def sha(data):
    return hashlib.sha256(data).hexdigest()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("dist", type=Path)
    parser.add_argument("commit")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    if not re.fullmatch(r"[a-f0-9]{40}", args.commit) or not (args.dist / "index.html").is_file():
        raise SystemExit("Commit ou build inválido.")
    files = {}
    for file in sorted(args.dist.rglob("*")):
        if file.is_symlink():
            raise SystemExit("Links simbólicos não são permitidos.")
        if file.is_file():
            files[file.relative_to(args.dist).as_posix()] = sha(file.read_bytes())
    if "wf-release.json" in files:
        raise SystemExit("Marcador de versão já existe.")
    marker = (json.dumps({"commit": args.commit}, sort_keys=True) + "\n").encode()
    files["wf-release.json"] = sha(marker)
    manifest = {"version": 1, "commit": args.commit, "files": files}
    with tempfile.TemporaryDirectory() as temp:
        manifest_path = Path(temp) / "manifest.json"
        manifest_path.write_text(json.dumps(manifest, sort_keys=True) + "\n")
        with tarfile.open(args.output, "x:gz") as bundle:
            bundle.add(manifest_path, arcname="manifest.json", recursive=False)
            for name in files:
                if name == "wf-release.json":
                    marker_path = Path(temp) / "wf-release.json"
                    marker_path.write_bytes(marker)
                    bundle.add(marker_path, arcname="dist/" + name, recursive=False)
                else:
                    bundle.add(args.dist / name, arcname="dist/" + name, recursive=False)
    print("SHA-256:", sha(args.output.read_bytes()))


if __name__ == "__main__":
    main()
