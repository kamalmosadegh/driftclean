import test from "node:test";
import assert from "node:assert/strict";
import { parseJsFile } from "../src/parser-js.js";
import { buildFixPlan } from "../src/fixplan.js";
import { DEFAULT_CONFIG } from "../src/config.js";

/**
 * Regression tests for the whole-repo TypeScript crash (2026-12-09):
 * `node dist/src/cli.js ~/workspace/hard-repos/TypeScript --json` died
 * with `TypeError: Cannot read properties of undefined (reading
 * 'includes')` at fixplan.js:31. Root cause: the TS parser
 * error-recovers on intentionally invalid import syntax in test
 * fixtures — `import { a }, from "./x"`, `import { * } from "./x"`,
 * and the not-yet-supported `import defer type * as ns1 from "./a"` —
 * by producing an ImportDeclaration whose moduleSpecifier is a
 * BinaryExpression, which has no `.text`. The old unchecked cast
 * `(node.moduleSpecifier as ts.StringLiteral).text` therefore recorded
 * an ImportInfo with `module: undefined`, and buildFixPlan crashed on
 * `i.module.includes(...)`. Five such imports exist in
 * `tsc/testdata` (es6ImportNamedImportParsingError + importDeferTypeConflict2,
 * plus their .js baseline copies).
 */

test("crash: invalid import syntax yields no import with an undefined module", () => {
  const a = parseJsFile("es6ImportNamedImportParsingError.ts", `
// @filename: es6ImportNamedImportParsingError_0.ts
export var a = 10;
// @filename: es6ImportNamedImportParsingError_1.ts
import { * } from "./es6ImportNamedImportParsingError_0";
import defaultBinding, from "./es6ImportNamedImportParsingError_0";
import , { a } from "./es6ImportNamedImportParsingError_0";
import { a }, from "./es6ImportNamedImportParsingError_0";
`);
  const b = parseJsFile("importDeferTypeConflict2.ts", `
export function foo() { console.log("foo from a"); }
import defer type * as ns1 from "./a";
`);
  for (const f of [a, b]) {
    assert.ok(f.imports.every((i) => typeof i.module === "string"),
      `all imports must have a string module in ${f.file}, got: ${JSON.stringify(f.imports)}`);
  }
  // The unparseable imports are skipped, not recorded as broken entries:
  // none of them may claim the (unreadable) module.
  assert.ok(!a.imports.some((i) => i.localName === "a" && i.module === undefined));
});

test("crash: buildFixPlan survives an import entry with no module (defence in depth)", () => {
  const a = parseJsFile("a.ts", `export function dup(x: any) { const y = x + 1; if (y) { return y; } return 0; }`);
  const b = parseJsFile("b.ts", `import { dup } from "./a";
export function dup(x: any) { const y = x + 1; if (y) { return y; } return 0; }`);
  // Simulate a producer that slipped an undefined module through anyway:
  // fixplan must never crash the whole run on one malformed entry.
  (b.imports as unknown as { module: undefined }[]).push(
    { importedName: "x", localName: "x", module: undefined, file: "b.ts", kind: "named" } as never,
  );
  const plan = buildFixPlan([[a.functions[0], b.functions[0]]], [a, b], DEFAULT_CONFIG);
  assert.equal(plan.merges.length, 1);
  assert.ok(plan.merges[0].canonicalFile);
});

test("crash: fixplan still ranks the canonical file by real imports", () => {
  const a = parseJsFile("a.ts", `export function dup(x: any) { const y = x + 1; if (y) { return y; } return 0; }`);
  const b = parseJsFile("b.ts", `import { dup } from "./a";
export function dup(x: any) { const y = x + 1; if (y) { return y; } return 0; }`);
  const plan = buildFixPlan([[a.functions[0], b.functions[0]]], [a, b], DEFAULT_CONFIG);
  assert.equal(plan.merges.length, 1);
  // b.ts imports from a.ts, so a.ts is the canonical home.
  assert.equal(plan.merges[0].canonicalFile, "a.ts");
});
