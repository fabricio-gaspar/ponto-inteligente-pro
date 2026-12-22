import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

const git = (...args) => execFileSync("git", args);
const hash = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");
const edge = (action, dir) => execFileSync(process.execPath, ["scripts/edge-release.mjs", action, dir], { stdio: "inherit" });

function inventory(root, relative = "") {
  return readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Link não permitido: ${name}`);
    if (entry.isDirectory()) return inventory(root, name);
    if (!entry.isFile() || !lstatSync(path.join(root, name)).isFile()) throw new Error(`Arquivo inválido: ${name}`);
    return [name];
  }).sort();
}

function verify(dir) {
  const manifest = JSON.parse(readFileSync(path.join(dir, "manifest.json"), "utf8"));
  if (manifest.version !== 1 || !/^[a-f0-9]{40}$/.test(manifest.commit) || !manifest.files) {
    throw new Error("Manifesto inválido.");
  }
  const actual = inventory(dir).filter((name) => name !== "manifest.json");
  if (JSON.stringify(actual) !== JSON.stringify(Object.keys(manifest.files).sort())) {
    throw new Error("Lista de arquivos divergente.");
  }
  for (const name of actual) {
    if (hash(path.join(dir, name)) !== manifest.files[name]) throw new Error(`Hash divergente: ${name}`);
  }
  edge("verify", path.join(dir, "edge"));
  console.log(`Pacote da plataforma verificado: ${manifest.commit.slice(0, 7)}.`);
}

try {
  const [action, directory] = process.argv.slice(2);
  if (!directory || !["build", "verify"].includes(action)) throw new Error("Uso: platform-release.mjs build|verify DIRETORIO");
  const dir = path.resolve(directory);
  if (action === "build") {
    if (existsSync(dir)) throw new Error("O destino deve ser uma pasta nova.");
    if (git("status", "--porcelain", "--untracked-files=normal").toString().trim()) {
      throw new Error("A publicação central exige um checkout limpo do Git.");
    }
    const commit = git("rev-parse", "HEAD").toString().trim();
    const archive = execFileSync("git", ["archive", "--format=tar", commit], { maxBuffer: 128 * 1024 * 1024 });
    mkdirSync(dir);
    writeFileSync(path.join(dir, "source.tar.gz"), gzipSync(archive));
    edge("build", path.join(dir, "edge"));
    const files = Object.fromEntries(inventory(dir).map((name) => [name, hash(path.join(dir, name))]));
    const schemaSha256 = execFileSync("python3", ["scripts/schema-fingerprint.py", commit], { encoding: "utf8" }).trim();
    writeFileSync(path.join(dir, "manifest.json"), JSON.stringify({ version: 1, commit, schemaSha256, files }, null, 2) + "\n");
  }
  verify(dir);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
