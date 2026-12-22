#!/usr/bin/env python3
"""Cópia criptografada para o Mac. A senha fica no Chaveiro do macOS."""
import argparse
import hashlib
import hmac
import json
import os
import re
import secrets
import shlex
import subprocess
import sys
import tempfile
from pathlib import Path

SERVICE = "com.wfponto.offsite-backup"
MAGIC = b"WFPOINTBACKUP1 "
REMOTE_DIR = "/root/ponto-sistema-wfd-backups"
CHUNK = 1024 * 1024


def keychain(initialize=False):
    account = os.environ.get("USER") or Path.home().name
    command = ["security", "find-generic-password", "-s", SERVICE, "-a", account, "-w"]
    result = subprocess.run(command, capture_output=True)
    if result.returncode == 0:
        return result.stdout.rstrip(b"\n")
    if not initialize:
        raise RuntimeError("Chave ausente no Chaveiro. Inicialize antes do primeiro backup.")
    password = secrets.token_urlsafe(48).encode()
    subprocess.run(
        ["security", "add-generic-password", "-s", SERVICE, "-a", account, "-w", password.decode()],
        check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    return password


def openssl_args(password, decrypt=False):
    read_fd, write_fd = os.pipe()
    os.write(write_fd, password + b"\n")
    os.close(write_fd)
    args = ["openssl", "enc", "-aes-256-cbc", "-pbkdf2", "-iter", "600000", "-pass", f"fd:{read_fd}"]
    if decrypt:
        args.append("-d")
    else:
        args.append("-salt")
    return args, read_fd


def mac_key(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password, b"wfponto-mac:" + salt, 600000, 32)


def verify(file, password):
    size = file.stat().st_size
    with file.open("rb") as source, tempfile.TemporaryFile(dir=file.parent) as encrypted:
        header = source.readline(2048)
        if not header.startswith(MAGIC) or not header.endswith(b"\n") or size < len(header) + 48:
            raise RuntimeError("Formato de backup inválido.")
        metadata = json.loads(header[len(MAGIC):])
        salt = bytes.fromhex(metadata["salt"])
        mac = hmac.new(mac_key(password, salt), header, "sha256")
        remaining = size - len(header) - 32
        while remaining:
            block = source.read(min(CHUNK, remaining))
            if not block:
                raise RuntimeError("Backup incompleto.")
            mac.update(block)
            encrypted.write(block)
            remaining -= len(block)
        if not hmac.compare_digest(mac.digest(), source.read(32)):
            raise RuntimeError("Autenticação do backup falhou.")
        encrypted.seek(0)
        args, fd = openssl_args(password, decrypt=True)
        try:
            process = subprocess.Popen(args, stdin=encrypted, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, pass_fds=(fd,))
        finally:
            os.close(fd)
        digest = hashlib.sha256()
        with process.stdout:
            for block in iter(lambda: process.stdout.read(CHUNK), b""):
                digest.update(block)
        if process.wait() != 0 or digest.hexdigest() != metadata["sha256"]:
            raise RuntimeError("Conteúdo restaurado não confere.")
        return metadata


def stream(file, password):
    # Autentica e confere todo o conteúdo antes de emitir qualquer byte.
    verify(file, password)
    with file.open("rb") as source, tempfile.TemporaryFile(dir=file.parent) as encrypted:
        source.readline(2048)
        remaining = file.stat().st_size - source.tell() - 32
        while remaining:
            block = source.read(min(CHUNK, remaining))
            if not block:
                raise RuntimeError("Backup incompleto.")
            encrypted.write(block)
            remaining -= len(block)
        encrypted.seek(0)
        args, fd = openssl_args(password, decrypt=True)
        try:
            subprocess.run(args, stdin=encrypted, stdout=sys.stdout.buffer, stderr=subprocess.DEVNULL,
                           pass_fds=(fd,), check=True)
        finally:
            os.close(fd)


def ssh(identity, host, command, **kwargs):
    return subprocess.run(
        ["ssh", "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-i", str(identity), host, command],
        check=True, **kwargs,
    )


def fetch(identity, host, destination, password):
    if not re.fullmatch(r"[a-zA-Z0-9_.-]+@[a-zA-Z0-9_.:-]+", host):
        raise RuntimeError("Destino SSH inválido.")
    latest = ssh(identity, host, "list", capture_output=True, text=True).stdout.strip()
    match = re.fullmatch(r"ponto_lovable-(\d{8}T\d{6}Z)\.dump", latest)
    if not match:
        raise RuntimeError("Backup de banco recente não encontrado.")
    stamp = match.group(1)
    paths = [latest, f"ponto_arquivos-config-{stamp}.tar.gz", f"ponto_operacao-{stamp}.tar.gz"]
    destination.mkdir(parents=True, exist_ok=True, mode=0o700)
    if destination.is_symlink() or destination.stat().st_mode & 0o077:
        raise RuntimeError("A pasta de backups deve ser privada (0700).")
    for remote in paths:
        quoted = shlex.quote(remote)
        checksum = ssh(identity, host, f"checksum {quoted}", capture_output=True, text=True).stdout.strip()
        if not re.fullmatch(r"[a-f0-9]{64}", checksum):
            raise RuntimeError("Checksum remoto inválido.")
        target = destination / (Path(remote).name + ".wfbak")
        if target.exists():
            if verify(target, password)["sha256"] != checksum:
                raise RuntimeError("Backup existente diverge da origem.")
            print(f"Já verificado: {target.name}")
            continue
        metadata = {"name": Path(remote).name, "sha256": checksum, "salt": secrets.token_hex(16)}
        header = MAGIC + json.dumps(metadata, separators=(",", ":")).encode() + b"\n"
        partial_fd, partial_name = tempfile.mkstemp(prefix=".pending-", dir=destination)
        partial = Path(partial_name)
        try:
            with os.fdopen(partial_fd, "w+b") as output:
                output.write(header)
                output.flush()
                args, fd = openssl_args(password)
                try:
                    transfer = subprocess.Popen(
                        ["ssh", "-o", "BatchMode=yes", "-o", "IdentitiesOnly=yes", "-i", str(identity), host, f"stream {quoted}"],
                        stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                    )
                    try:
                        cipher = subprocess.run(args, stdin=transfer.stdout, stdout=output, stderr=subprocess.DEVNULL, pass_fds=(fd,))
                    finally:
                        transfer.stdout.close()
                    if transfer.wait() != 0 or cipher.returncode != 0:
                        raise RuntimeError("Falha na transferência criptografada.")
                finally:
                    os.close(fd)
                output.flush()
                output.seek(0)
                mac = hmac.new(mac_key(password, bytes.fromhex(metadata["salt"])), digestmod="sha256")
                for block in iter(lambda: output.read(CHUNK), b""):
                    mac.update(block)
                output.write(mac.digest())
                output.flush()
                os.fsync(output.fileno())
            verify(partial, password)
            os.link(partial, target)  # Não sobrescreve uma cópia existente.
            print(f"Criado e verificado: {target.name}")
        finally:
            partial.unlink(missing_ok=True)


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="action", required=True)
    sub.add_parser("initialize")
    get = sub.add_parser("fetch")
    get.add_argument("--host", required=True)
    get.add_argument("--identity", type=Path, required=True)
    get.add_argument("--destination", type=Path, required=True)
    check = sub.add_parser("verify")
    check.add_argument("file", type=Path)
    restore = sub.add_parser("stream")
    restore.add_argument("file", type=Path)
    args = parser.parse_args()
    password = keychain(args.action == "initialize")
    if args.action == "initialize":
        print("Chave disponível no Chaveiro.")
    elif args.action == "fetch":
        fetch(args.identity, args.host, args.destination, password)
    elif args.action == "verify":
        verify(args.file, password)
        print("Backup autenticado e conteúdo conferido.")
    else:
        stream(args.file, password)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError, subprocess.SubprocessError) as error:
        print(f"Backup não concluído: {error}", file=sys.stderr)
        sys.exit(1)
