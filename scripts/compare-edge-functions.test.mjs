import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { compare } from "./compare-edge-functions.mjs";

test("classifica diferenças sem alterar os diretórios", () => {
  const root = mkdtempSync(path.join(os.tmpdir(), "edge-compare-"));
  try {
    const source = path.join(root, "source");
    const deployed = path.join(root, "deployed");
    mkdirSync(source);
    mkdirSync(deployed);
    const put = (dir, name, text) => writeFileSync(path.join(dir, name), text);
    put(source, "equal.ts", "export const value = 1;");
    put(deployed, "equal.ts", "export const value = 1;");
    put(source, "format.ts", 'export function f() { return "a"; }');
    put(deployed, "format.ts", "export function f() {\n  return 'a';\n}");
    put(source, "changed.ts", "export const value = 1;");
    put(deployed, "changed.ts", "export const value = 2;");
    put(source, "source.ts", "export {};");
    put(deployed, "runtime.ts", "export {};");
    assert.deepEqual(compare(source, deployed), {
      identical: ["equal.ts"],
      similarStructure: ["format.ts"],
      different: ["changed.ts"],
      sourceOnly: ["source.ts"],
      deployedOnly: ["runtime.ts"],
    });
    symlinkSync(path.join(source, "equal.ts"), path.join(deployed, "link.ts"));
    assert.throws(() => compare(source, deployed), /Link simbólico/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
