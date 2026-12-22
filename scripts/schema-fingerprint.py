#!/usr/bin/env python3
"""Identifica os arquivos de esquema versionados de um commit, sem acessar o banco."""
import hashlib
import re
import subprocess
import sys

if len(sys.argv) != 2 or not re.fullmatch(r"[a-f0-9]{40}", sys.argv[1]):
    raise SystemExit("Uso: schema-fingerprint.py COMMIT_COMPLETO")
tree = subprocess.check_output(
    ["git", "ls-tree", "-r", sys.argv[1], "--", "supabase/migrations", "database/postgresql"]
)
if not tree:
    raise SystemExit("Árvore de esquema vazia.")
print(hashlib.sha256(tree).hexdigest())
