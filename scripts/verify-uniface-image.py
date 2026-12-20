#!/usr/bin/env python3
"""Compare a composed UniFace image with this checkout without network access."""
import hashlib
import json
import pathlib
import subprocess
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
FILES = {
    "__init__.py": "services/uniface/__init__.py",
    "server.py": "services/uniface/server.py",
    "challenge.py": "services/uniface-identity/challenge.py",
    "identity.py": "services/uniface-identity/identity.py",
    "identity_server.py": "services/uniface-identity/identity_server.py",
    "inference.py": "services/uniface-identity/inference.py",
    "vectors.py": "services/uniface-identity/vectors.py",
}
MODELS = {
    "retinaface_r50.onnx": "905eac744dc165dbcd62960938a191de3fecea6bef198fb1c5e13e690bc6a828",
    "auraface_r100.onnx": "291665ffcaed5c78bd55c6c20bdf506c1232206a7f59ca145db3cd986fd1b77a",
    "minifasnet_v1se.onnx": "ebab7f90c7833fbccd46d3a555410e78d969db5438e169b6524be444862b3676",
    "minifasnet_v2.onnx": "b32929adc2d9c34b9486f8c4c7bc97c1b69bc0ea9befefc380e4faae4e463907",
}


def docker(*args: str) -> str:
    result = subprocess.run(["docker", *args], text=True, capture_output=True, check=True, timeout=45)
    return result.stdout.strip()


def main() -> None:
    if len(sys.argv) != 2 or not sys.argv[1] or sys.argv[1].startswith("-"):
        raise ValueError("Uso: python3 scripts/verify-uniface-image.py <imagem-ou-id>")
    image = sys.argv[1]
    entrypoint = json.loads(docker("image", "inspect", "--format", "{{json .Config.Entrypoint}}", image))
    if entrypoint != ["python", "-m", "services.uniface.identity_server"]:
        raise ValueError("A imagem não inicia o serviço completo de identidade facial.")
    script = ('import hashlib,json,pathlib,sys; p=pathlib.Path("/app/services/uniface"); '
              'print(json.dumps({n:hashlib.sha256((p/n).read_bytes()).hexdigest() for n in sys.argv[1:]}))')
    hashes = json.loads(docker("run", "--rm", "--network", "none", "--entrypoint", "python", image, "-c", script, *FILES))
    different = [name for name, path in FILES.items()
                 if hashes.get(name) != hashlib.sha256((ROOT / path).read_bytes()).hexdigest()]
    if different:
        raise ValueError("Código da imagem diverge do repositório: " + ", ".join(different))
    expected = {}
    for line in (ROOT / "services/uniface/requirements.lock").read_text().splitlines():
        if line.strip() and not line.lstrip().startswith("#"):
            name, version = line.strip().split("==", 1)
            expected[name] = version
    expected["uniface"] = "4.5.0"
    check = ('import hashlib,importlib.metadata as m,json,pathlib,sys; '
             'names=json.loads(sys.argv[1]); models=json.loads(sys.argv[2]); '
             'root=pathlib.Path("/opt/uniface-models"); '
             'print(json.dumps({"versions":{n:m.version(n) for n in names},'
             '"models":{n:hashlib.sha256((root/n).read_bytes()).hexdigest() for n in models}}))')
    runtime = json.loads(docker("run", "--rm", "--network", "none", "--entrypoint", "python", image,
                                "-c", check, json.dumps(list(expected)), json.dumps(list(MODELS))))
    bad_deps = [name for name, version in expected.items() if runtime["versions"].get(name) != version]
    if bad_deps:
        raise ValueError("Dependências da imagem divergem das versões fixadas: " + ", ".join(bad_deps))
    bad_models = [name for name, digest in MODELS.items() if runtime["models"].get(name) != digest]
    if bad_models:
        raise ValueError("Pesos dos modelos divergentes: " + ", ".join(bad_models))
    print(f"Código, ponto de entrada, {len(expected)} dependências e {len(MODELS)} modelos conferidos.")
    print("A verificação não substitui testes de precisão, configuração ou infraestrutura.")


if __name__ == "__main__":
    try:
        main()
    except (ValueError, OSError, subprocess.SubprocessError, json.JSONDecodeError) as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
