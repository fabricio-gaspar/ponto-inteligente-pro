import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const git = (...args) => execFileSync("git", args, { encoding: "utf8" });
const digest = (file) => createHash("sha256").update(readFileSync(file)).digest("hex");

function inventory(root, relative = "") {
  return readdirSync(path.join(root, relative), { withFileTypes: true }).flatMap((entry) => {
    const name = path.posix.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Link simbólico não permitido: ${name}`);
    if (entry.isDirectory()) return inventory(root, name);
    if (!entry.isFile()) throw new Error(`Tipo de arquivo não permitido: ${name}`);
    return [name];
  }).sort();
}

function build(destination) {
  if (existsSync(destination)) throw new Error("O destino deve ser uma pasta nova.");
  execFileSync("git", ["diff", "--quiet", "HEAD", "--", "supabase/functions", "deno.lock"]);
  if (git("ls-files", "--others", "--exclude-standard", "--", "supabase/functions").trim()) {
    throw new Error("Há arquivos novos de funções fora do Git.");
  }
  const tracked = git("ls-files", "-z", "--", "supabase/functions", "deno.lock").split("\0").filter(Boolean);
  const selected = tracked.filter((file) => file === "deno.lock" ||
    (!file.endsWith("_test.ts") && (file.endsWith(".ts") || /\/deno\.(json|lock)$/.test(file))));
  const commit = git("rev-parse", "HEAD").trim();
  mkdirSync(destination);
  const entries = {};
  for (const file of selected.sort()) {
    if (!lstatSync(file).isFile()) throw new Error(`Origem inválida: ${file}`);
    const name = file === "deno.lock" ? file : file.replace(/^supabase\/functions\//, "functions/");
    const target = path.join(destination, name);
    mkdirSync(path.dirname(target), { recursive: true });
    copyFileSync(file, target);
    entries[name] = digest(target);
  }
  writeFileSync(path.join(destination, "manifest.json"), JSON.stringify({ version: 1, commit, files: entries }, null, 2) + "\n");
  verify(destination);
}

function verify(directory) {
  const manifest = JSON.parse(readFileSync(path.join(directory, "manifest.json"), "utf8"));
  if (manifest.version !== 1 || !/^[a-f0-9]{40}$/.test(manifest.commit) ||
    !manifest.files || typeof manifest.files !== "object") throw new Error("Manifesto inválido.");
  const actual = inventory(directory).filter((name) => name !== "manifest.json");
  const expected = Object.keys(manifest.files).sort();
  if (JSON.stringify(actual) !== JSON.stringify(expected)) throw new Error("Lista de arquivos divergente.");
  for (const name of actual) {
    if (digest(path.join(directory, name)) !== manifest.files[name]) throw new Error(`Hash divergente: ${name}`);
  }
  console.log(`Pacote verificado: ${actual.length} arquivos, commit ${manifest.commit.slice(0, 7)}.`);
}

try {
  const [action, directory] = process.argv.slice(2);
  if (!directory || !["build", "verify"].includes(action)) {
    throw new Error("Uso: node scripts/edge-release.mjs build|verify DIRETORIO");
  }
  if (action === "build") build(path.resolve(directory));
  else verify(path.resolve(directory));
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
