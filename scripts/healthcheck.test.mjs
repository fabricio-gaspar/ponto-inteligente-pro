import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("../deploy/operations/wfponto-healthcheck.sh", import.meta.url));

test("monitora HTTPS e sinaliza falhas e listas inválidas", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "wfponto-health-"));
  try {
    const curl = path.join(dir, "curl");
    const targets = path.join(dir, "targets");
    writeFileSync(curl, '#!/bin/bash\ncase "${@: -1}" in *falha*) echo 503;; *) echo 200;; esac\n');
    chmodSync(curl, 0o755);
    const run = () => spawnSync("bash", [script], {
      encoding: "utf8",
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, WF_PONTO_HEALTH_TARGETS: targets },
    });
    writeFileSync(targets, "https://example.test/\n");
    assert.equal(run().status, 0);
    writeFileSync(targets, "https://falha.test/\n");
    assert.equal(run().status, 1);
    writeFileSync(targets, "http://example.test/\n");
    assert.equal(run().status, 1);
    writeFileSync(targets, "# vazio\n");
    assert.equal(run().status, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
