import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./edge-release.mjs", import.meta.url));

test("gera pacote rastreável e rejeita alteração, arquivos extras e fonte suja", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "edge-release-"));
  try {
    const git = (...args) => execFileSync("git", args, { cwd: root, stdio: "pipe" });
    const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: "utf8" });
    git("init", "-q");
    const functionDir = path.join(root, "supabase/functions/example");
    mkdirSync(functionDir, { recursive: true });
    writeFileSync(path.join(functionDir, "index.ts"), "export const value = 1;\n");
    writeFileSync(path.join(functionDir, "example_test.ts"), "export {};\n");
    writeFileSync(path.join(functionDir, "deno.lock"), "{}\n");
    writeFileSync(path.join(root, "deno.lock"), "{}\n");
    git("add", ".");
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "fixture");
    const bundle = path.join(root, "bundle");
    assert.equal(run("build", bundle).status, 0);
    const manifest = JSON.parse(readFileSync(path.join(bundle, "manifest.json"), "utf8"));
    assert.deepEqual(Object.keys(manifest.files).sort(), ["deno.lock", "functions/example/deno.lock", "functions/example/index.ts"]);
    assert.equal(run("verify", bundle).status, 0);
    const entry = path.join(bundle, "functions/example/index.ts");
    writeFileSync(entry, "alterado");
    assert.notEqual(run("verify", bundle).status, 0);
    writeFileSync(entry, "export const value = 1;\n");
    writeFileSync(path.join(bundle, "extra"), "extra");
    assert.notEqual(run("verify", bundle).status, 0);
    writeFileSync(path.join(functionDir, "index.ts"), "alterado");
    assert.notEqual(run("build", path.join(root, "outro")).status, 0);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
