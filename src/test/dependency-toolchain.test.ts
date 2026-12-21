import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const projectRoot = process.cwd();
const binDir = join(projectRoot, "node_modules", ".bin");
const childEnv = { PATH: process.env.PATH || "" };

describe("compatibilidade das ferramentas de desenvolvimento", () => {
  it("usa o carregador corrigido para transformar TypeScript de forma síncrona e assíncrona", () => {
    const script = String.raw`
      const { createRequire } = require("node:module");
      const { pathToFileURL } = require("node:url");
      const vm = require("node:vm");

      (async () => {
        const drizzleRequire = createRequire(require.resolve("drizzle-kit"));
        const loaderRequire = createRequire(drizzleRequire.resolve("@esbuild-kit/esm-loader"));
        const corePath = loaderRequire.resolve("@esbuild-kit/core-utils");
        const coreRequire = createRequire(corePath);
        const version = coreRequire("esbuild").version.split(".").map(Number);
        if (version[0] === 0 && version[1] < 25) {
          throw new Error("O carregador resolveu uma versão vulnerável do esbuild");
        }

        const core = await import(pathToFileURL(corePath).href);
        const source = "export const add = (a: number, b: number): number => a + b;";
        for (const result of [
          core.transformSync(source, "fixture.ts", { format: "cjs" }),
          await core.transform(source, "fixture.ts", { format: "cjs" }),
        ]) {
          const module = { exports: {} };
          vm.runInNewContext(result.code, { module, exports: module.exports });
          if (module.exports.add(2, 3) !== 5) throw new Error("Transformação incorreta");
        }
        process.stdout.write("ok");
      })().catch((error) => {
        console.error(error);
        process.exitCode = 1;
      });
    `;

    const result = execFileSync(process.execPath, ["-e", script], {
      cwd: projectRoot,
      env: childEnv,
      encoding: "utf8",
      timeout: 15_000,
    });

    expect(result).toBe("ok");
  }, 20_000);

  it("exporta um esquema fictício e compila os arquivos indicados no projeto", () => {
    const fixture = mkdtempSync(join(tmpdir(), "wfponto-toolchain-"));

    try {
      symlinkSync(join(projectRoot, "node_modules"), join(fixture, "node_modules"), "dir");
      const schema = join(fixture, "schema.ts");
      writeFileSync(
        schema,
        `import { pgTable, uuid, text } from "drizzle-orm/pg-core";
         export const employees = pgTable("synthetic_employees", {
           id: uuid("id").primaryKey(),
           name: text("name").notNull(),
         });\n`,
      );

      const sql = execFileSync(
        process.execPath,
        [join(binDir, "drizzle-kit"), "export", "--dialect", "postgresql", "--schema", schema],
        { cwd: fixture, env: childEnv, encoding: "utf8", timeout: 15_000 },
      );
      expect(sql).toContain('CREATE TABLE "synthetic_employees"');
      expect(sql).toContain('"name" text NOT NULL');

      const migrations = join(fixture, "migrations");
      execFileSync(
        process.execPath,
        [join(binDir, "drizzle-kit"), "generate", "--dialect", "postgresql", "--schema", schema,
          "--out", migrations, "--name", "synthetic"],
        { cwd: fixture, env: childEnv, encoding: "utf8", timeout: 15_000 },
      );
      expect(readFileSync(join(migrations, "0000_synthetic.sql"), "utf8"))
        .toContain('CREATE TABLE "synthetic_employees"');

      const sample = join(fixture, "sample");
      mkdirSync(join(sample, "src", "nested"), { recursive: true });
      writeFileSync(
        join(sample, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: { outDir: "../compiled", module: "commonjs" },
          include: ["src/**/*.{ts,js}"],
        }),
      );
      writeFileSync(join(sample, "src", "index.ts"), "export const value: number = 3;\n");
      writeFileSync(
        join(sample, "src", "nested", "item.ts"),
        "export function label(value: number): string { return String(value); }\n",
      );
      writeFileSync(join(sample, "src", "nested", "ignore.d.ts"), "export declare const ignored: string;\n");

      execFileSync(process.execPath, [join(binDir, "sucrase"), "--project", "sample"], {
        cwd: fixture,
        env: childEnv,
        encoding: "utf8",
        timeout: 15_000,
      });

      const load = createRequire(import.meta.url);
      expect(load(join(fixture, "compiled", "src", "index.js")).value).toBe(3);
      expect(load(join(fixture, "compiled", "src", "nested", "item.js")).label(7)).toBe("7");
      expect(existsSync(join(fixture, "compiled", "src", "nested", "ignore.d.js"))).toBe(false);
    } finally {
      rmSync(fixture, { recursive: true, force: true });
    }
  }, 20_000);
});
