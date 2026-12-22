#!/usr/bin/env python3
"""Instala uma tarefa de cópia criptografada na conta atual do macOS."""
import argparse
import os
import plistlib
import shutil
import subprocess
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--host", required=True)
    parser.add_argument("--identity", required=True, type=Path)
    args = parser.parse_args()
    if not args.identity.is_file():
        raise SystemExit("Identidade SSH ausente.")
    home = Path.home()
    root = home / "Library/Application Support/WF Ponto"
    agent = home / "Library/LaunchAgents/com.wfponto.offsite-backup.plist"
    if agent.exists() or root.exists():
        raise SystemExit("A instalação já existe. Revise-a antes de substituir.")
    root.mkdir(parents=True, mode=0o700)
    (root / "backups").mkdir(mode=0o700)
    script = root / "offsite-backup.py"
    shutil.copyfile(Path(__file__).with_name("offsite-backup.py"), script)
    script.chmod(0o700)
    agent.parent.mkdir(parents=True, exist_ok=True)
    definition = {
        "Label": "com.wfponto.offsite-backup",
        "ProgramArguments": [
            "/usr/bin/python3", str(script), "fetch", "--host", args.host,
            "--identity", str(args.identity.resolve()), "--destination", str(root / "backups"),
        ],
        "StartCalendarInterval": {"Hour": 7, "Minute": 0},
        "RunAtLoad": True,
        "StandardOutPath": str(root / "backup.log"),
        "StandardErrorPath": str(root / "backup-error.log"),
    }
    with agent.open("xb") as output:
        plistlib.dump(definition, output)
    agent.chmod(0o600)
    subprocess.run(["launchctl", "bootstrap", f"gui/{os.getuid()}", str(agent)], check=True)
    print("Tarefa diária instalada para 07h no horário do Mac.")


if __name__ == "__main__":
    main()
