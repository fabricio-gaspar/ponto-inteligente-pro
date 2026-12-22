import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

function files(root, relative = "") {
  const result = new Map();
  for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (entry.isSymbolicLink()) throw new Error(`Link simbólico não suportado: ${name}`);
    if (entry.isDirectory()) {
      for (const [key, value] of files(root, name)) result.set(key, value);
    } else if (entry.isFile() && name.endsWith(".ts")) {
      result.set(name, readFileSync(path.join(root, name), "utf8"));
    }
  }
  return result;
}

function hash(source) {
  return createHash("sha256").update(source).digest("hex");
}

// Heurística de triagem. Não demonstra equivalência semântica ou de execução.
function structure(source) {
  const js = ts.transpileModule(source, {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      removeComments: true,
    },
  }).outputText;
  const tree = ts.createSourceFile("source.js", js, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
  const nodes = [];
  function visit(node) {
    if (ts.isParenthesizedExpression(node)) return visit(node.expression);
    if (ts.isBlock(node) && node.statements.length === 1 &&
      (ts.isThrowStatement(node.statements[0]) || ts.isReturnStatement(node.statements[0]) ||
        ts.isExpressionStatement(node.statements[0]))) return visit(node.statements[0]);
    if (ts.isNamedImports(node)) {
      nodes.push("imports", node.elements.map((entry) => entry.getText(tree)).sort());
      return;
    }
    const hasText = ts.isIdentifier(node) || ts.isStringLiteralLike(node) ||
      ts.isNumericLiteral(node) || ts.isRegularExpressionLiteral(node) ||
      ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node);
    nodes.push(node.kind, hasText ? node.text : null);
    ts.forEachChild(node, visit);
    nodes.push("end");
  }
  visit(tree);
  return JSON.stringify(nodes);
}

export function compare(sourceRoot, deployedRoot) {
  const source = files(sourceRoot);
  const deployed = files(deployedRoot);
  const result = { identical: [], similarStructure: [], different: [], sourceOnly: [], deployedOnly: [] };
  for (const name of [...new Set([...source.keys(), ...deployed.keys()])].sort()) {
    if (!source.has(name)) result.deployedOnly.push(name);
    else if (!deployed.has(name)) result.sourceOnly.push(name);
    else if (hash(source.get(name)) === hash(deployed.get(name))) result.identical.push(name);
    else if (structure(source.get(name)) === structure(deployed.get(name))) result.similarStructure.push(name);
    else result.different.push(name);
  }
  return result;
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  const [sourceRoot, deployedRoot] = process.argv.slice(2);
  if (!sourceRoot || !deployedRoot) {
    console.error("Uso: node scripts/compare-edge-functions.mjs <origem> <cópia-implantada>");
    process.exitCode = 2;
  } else {
    try {
      console.log(JSON.stringify(compare(sourceRoot, deployedRoot), null, 2));
    } catch (error) {
      console.error(error.message);
      process.exitCode = 2;
    }
  }
}
