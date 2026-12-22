#!/usr/bin/env python3
"""Publicação controlada do frontend. Preserva versões e configuração anteriores."""
import argparse
import fcntl
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tarfile
import tempfile
import time
from pathlib import Path, PurePosixPath

BASE = Path("/var/www/wfponto")
NGINX = Path("/etc/nginx/conf.d/wfponto.conf")
RECORDS = Path("/opt/ponto-sistema-wfd/deployments")
TARGETS = Path("/etc/wfponto/health-targets")
ROOT_PATTERN = re.compile(r"(?m)^([ \t]*root[ \t]+)/var/www/wfponto/(?:releases/[a-f0-9]+|current)/dist;[ \t]*$")


def sha(data):
    return hashlib.sha256(data).hexdigest()


def command(*args):
    subprocess.run(args, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)


def atomic_file(path, data, mode):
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


def pointer(target):
    current = BASE / "current"
    if target is None:
        if current.is_symlink():
            current.unlink()
        elif current.exists():
            raise RuntimeError("O ponteiro atual não é um link.")
        return
    temporary = BASE / (".current-" + str(time.time_ns()))
    temporary.symlink_to(target)
    os.replace(temporary, current)


def unpack(archive, expected_sha, commit):
    if not re.fullmatch(r"[a-f0-9]{64}", expected_sha) or not re.fullmatch(r"[a-f0-9]{40}", commit):
        raise RuntimeError("Identificadores inválidos.")
    if sha(archive.read_bytes()) != expected_sha:
        raise RuntimeError("Checksum do pacote inválido.")
    contents = {}
    total = 0
    with tarfile.open(archive, "r:gz") as bundle:
        for member in bundle:
            name = member.name
            parts = PurePosixPath(name).parts
            if not member.isfile() or name in contents or not parts or any(p in (".", "..", "/") for p in parts):
                raise RuntimeError("Entrada inválida no pacote.")
            if name != "manifest.json" and not name.startswith("dist/"):
                raise RuntimeError("Caminho fora do pacote.")
            total += member.size
            if total > 150 * 1024 * 1024:
                raise RuntimeError("Pacote excede o limite.")
            contents[name] = bundle.extractfile(member).read()
    manifest = json.loads(contents.pop("manifest.json"))
    if manifest.get("version") != 1 or manifest.get("commit") != commit:
        raise RuntimeError("Manifesto não corresponde ao commit.")
    expected = {"dist/" + name: digest for name, digest in manifest["files"].items()}
    if set(contents) != set(expected) or "dist/index.html" not in contents:
        raise RuntimeError("Lista de arquivos divergente.")
    if any(sha(data) != expected[name] for name, data in contents.items()):
        raise RuntimeError("Hash de arquivo divergente.")
    return contents


def health(index, commit):
    urls = [line.strip() for line in TARGETS.read_text().splitlines() if line.strip() and not line.startswith("#")]
    if not urls:
        raise RuntimeError("Nenhum endereço configurado para validação.")
    for url in urls:
        if not re.fullmatch(r"https://[a-z0-9.-]*wfponto\.com\.br/?", url):
            raise RuntimeError("Endereço de validação inválido.")
        def fetch(path):
            result = subprocess.run([
                "curl", "--fail", "--silent", "--show-error", "--proto", "=https",
                "--max-time", "25", "--max-filesize", "1048576",
                "--header", "Cache-Control: no-cache", url.rstrip("/") + path,
            ], capture_output=True)
            if result.returncode:
                raise RuntimeError(f"HTTPS {url} {path.split('?')[0]} falhou (curl {result.returncode}).")
            return result.stdout
        if sha(fetch("/?wf_release=" + index)) != index:
            raise RuntimeError(f"HTML público divergente em {url}.")
        try:
            marker = json.loads(fetch("/wf-release.json?version=" + commit))
        except (ValueError, TypeError) as error:
            raise RuntimeError(f"Marcador público inválido em {url}.") from error
        if marker.get("commit") != commit:
            raise RuntimeError(f"Marcador público divergente em {url}.")


def retain_assets(previous, release):
    source = previous / "dist/assets"
    if not source.is_dir():
        raise RuntimeError("Assets da versão anterior indisponíveis.")
    for file in source.rglob("*"):
        if file.is_symlink():
            raise RuntimeError("Link simbólico nos assets anteriores.")
        if not file.is_file():
            continue
        target = release / "dist/assets" / file.relative_to(source)
        if target.exists():
            if sha(target.read_bytes()) != sha(file.read_bytes()):
                raise RuntimeError("Colisão de conteúdo nos assets.")
            continue
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(file, target)
        except OSError:
            shutil.copy2(file, target)


def restore(record, verify_state=True):
    state = json.loads((record / "state.json").read_text())
    current = BASE / "current"
    if verify_state and (not current.is_symlink() or os.readlink(current) != state["release"] or
                         sha(NGINX.read_bytes()) != state["new_config_sha"]):
        raise RuntimeError("Estado mudou após a publicação. Reversão automática recusada.")
    atomic_file(NGINX, (record / "nginx.before").read_bytes(), state["config_mode"])
    pointer(state["previous_current"])
    command("nginx", "-t")
    command("systemctl", "reload", "nginx")


def promote(archive, digest, commit, apply):
    contents = unpack(archive, digest, commit)
    config = NGINX.read_bytes()
    text, count = ROOT_PATTERN.subn(r"\1/var/www/wfponto/current/dist;", config.decode())
    if count != 1:
        raise RuntimeError("A raiz Nginx não corresponde ao padrão esperado.")
    previous_match = re.search(
        r"(?m)^[ \t]*root[ \t]+/var/www/wfponto/(releases/[a-f0-9]+|current)/dist;", config.decode()
    )
    previous_release = (BASE / previous_match.group(1)).resolve()
    if (BASE / "releases").resolve() not in previous_release.parents:
        raise RuntimeError("Versão anterior fora do diretório esperado.")
    current = BASE / "current"
    if current.exists() and not current.is_symlink():
        raise RuntimeError("Ponteiro atual inválido.")
    previous = os.readlink(current) if current.is_symlink() else None
    release = BASE / "releases" / commit
    if release.exists():
        raise RuntimeError("A versão já existe. Revise a publicação anterior.")
    command("nginx", "-t")
    if not apply:
        print("Pacote e configuração aprovados. Nenhuma alteração aplicada.")
        return
    release.mkdir(mode=0o755)
    for name, data in contents.items():
        target = release / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)
        target.chmod(0o644)
    retain_assets(previous_release, release)
    record = Path(tempfile.mkdtemp(prefix="frontend-" + commit[:12] + "-", dir=RECORDS))
    mode = NGINX.stat().st_mode & 0o777
    (record / "nginx.before").write_bytes(config)
    (record / "nginx.before").chmod(0o600)
    state = {"release": str(release), "previous_current": previous, "config_mode": mode,
             "new_config_sha": sha(text.encode()), "commit": commit}
    (record / "state.json").write_text(json.dumps(state))
    (record / "state.json").chmod(0o600)
    try:
        pointer(str(release))
        atomic_file(NGINX, text.encode(), mode)
        command("nginx", "-t")
        command("systemctl", "reload", "nginx")
        health(sha(contents["dist/index.html"]), commit)
    except BaseException as error:
        restore(record, verify_state=False)
        print("Falha na publicação. Configuração anterior restaurada.", type(error).__name__,
              str(error) if isinstance(error, RuntimeError) else "", file=sys.stderr)
        raise
    print("Publicação validada. Registro de reversão:", record)


def main():
    parser = argparse.ArgumentParser()
    actions = parser.add_subparsers(dest="action", required=True)
    for action in ("check", "apply"):
        sub = actions.add_parser(action)
        sub.add_argument("archive", type=Path)
        sub.add_argument("sha256")
        sub.add_argument("commit")
    sub = actions.add_parser("rollback")
    sub.add_argument("record", type=Path)
    args = parser.parse_args()
    if os.geteuid() != 0:
        raise SystemExit("A operação exige administrador no servidor.")
    with (RECORDS / ".platform-promotion.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        if args.action == "rollback":
            record = args.record.resolve()
            if record.parent != RECORDS.resolve() or not record.name.startswith("frontend-"):
                raise SystemExit("Registro de reversão inválido.")
            restore(record)
            print("Versão anterior restaurada.")
        else:
            promote(args.archive, args.sha256, args.commit, args.action == "apply")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("Operação interrompida:", type(error).__name__,
              str(error) if isinstance(error, RuntimeError) else "", file=sys.stderr)
        sys.exit(1)
