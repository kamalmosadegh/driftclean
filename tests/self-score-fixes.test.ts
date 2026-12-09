import test from "node:test";
import assert from "node:assert/strict";
import { parseJsFile } from "../src/parser-js.js";
import { parsePyFile } from "../src/parser-py.js";
import { detectDeadExports } from "../src/dead-exports.js";
import { detectClones } from "../src/clones.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { tmpFile, mkFn } from "./helpers.js";

// Regression tests for the 2026-11-29 self-score fixes. Each test pins a
// general rule, not a DriftClean-specific name: the same rule must help
// any repo. See FIXES.md for the reasoning behind each one.

test("self-score: type-only exports are not dead exports (DRIFT-06)", () => {
  const a = parseJsFile("types.ts", `
export interface Severity { level: number; }
export type Plane = "clone" | "dead-code";
export function stillDead(v: number) { return v - 99; }
`);
  assert.ok(a.exports.some((e) => e.name === "Severity" && e.kind === "type"));
  assert.ok(a.exports.some((e) => e.name === "Plane" && e.kind === "type"));
  const r = detectDeadExports([a], DEFAULT_CONFIG);
  assert.ok(!r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes("Severity")),
    "an interface with no callers is not runtime dead code");
  assert.ok(!r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes("Plane")));
  assert.ok(r.typeExportsFiltered >= 2, "type exports should be counted as guarded");
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes("stillDead")),
    "a genuinely dead runtime export must still be flagged");
});

test("self-score: value and type references rescue an export from DRIFT-06", () => {
  const a = parseJsFile("a.ts", `
export const LIMITATIONS = ["a", "b"];
export function fnv1a(s: string) { let h = 0; for (const c of s) { h ^= c.charCodeAt(0); } return h; }
export interface AnalyzerConfig { limit: number; }
export function check(x: string) { return [...LIMITATIONS].includes(x) || [x].map(fnv1a).length > 0; }
export function run(cfg: Partial<AnalyzerConfig>) { return cfg.limit ?? 0; }
`);
  const r = detectDeadExports([a], DEFAULT_CONFIG);
  // All of these are *used* — as a value, as a call argument, and in a
  // type position. The old parser only saw call callees, so it called
  // them dead. They are at most internal-only, never dead.
  for (const name of ["LIMITATIONS", "fnv1a", "AnalyzerConfig"]) {
    assert.ok(!r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes(name)),
      `${name} is referenced and must not be DRIFT-06`);
  }
});

test("self-score: generic helper names are not duplicate helpers (DRIFT-05)", () => {
  const toks = (seed: number) => Array.from({ length: 30 }, (_, k) => ["IF", "VAR", "CALL", "NUM", "RETURN"][(seed + k) % 5]);
  const generic = detectClones([mkFn("walk", "a.ts", toks(0)), mkFn("walk", "b.ts", toks(3)), mkFn("main", "c.ts", toks(1)), mkFn("main", "d.ts", toks(4))], DEFAULT_CONFIG);
  assert.ok(!generic.findings.some((f) => f.ruleId === "DRIFT-05"),
    "walk/main in several files are conventional names, not drift");
  const real = detectClones([mkFn("formatBillingEntry", "a.ts", toks(0)), mkFn("formatBillingEntry", "b.ts", toks(3))], DEFAULT_CONFIG);
  assert.ok(real.findings.some((f) => f.ruleId === "DRIFT-05" && f.detail.includes("formatBillingEntry")),
    "a distinctive name duplicated across files must still be flagged");
});

test("self-score: placeholder-named functions are not semantic pairs (DRIFT-04)", () => {
  const base = ["IF", "VAR", "CALL", "NUM", "RETURN", "VAR", "CALL", "NUM", "IF", "VAR", "RETURN", "VAR", "CALL", "NUM", "RETURN", "VAR", "CALL", "NUM", "IF", "VAR", "RETURN", "VAR", "CALL", "NUM", "RETURN"];
  const variant = [...base]; variant[3] = "STR"; // one token differs: not exact, but same shape
  const placeholders = detectClones([mkFn("callback", "a.ts", base), mkFn("callback", "b.ts", variant)], DEFAULT_CONFIG);
  assert.ok(!placeholders.findings.some((f) => f.ruleId === "DRIFT-04"),
    "two inline lambdas sharing the parser's placeholder name are not a semantic pair");
  const real = detectClones([mkFn("alpha", "a.ts", base), mkFn("beta", "b.ts", variant)], DEFAULT_CONFIG);
  assert.ok(real.findings.some((f) => f.ruleId === "DRIFT-04"),
    "two real-named functions with the same shape must still be flagged");
});

test("self-score: Python __main__ script reports no exports, internal calls count", async () => {
  const p = tmpFile("extract.py", `
def tokens_for(body_nodes):
    out = []
    for node in body_nodes:
        if node:
            out.append(node)
    return out
def collect(node):
    toks = tokens_for(node)
    return toks
def main():
    result = collect([1, 2, 3])
    return result
if __name__ == "__main__":
    main()
`, "driftclean-py-");
  const a = await parsePyFile(p);
  assert.equal(a.parseError, undefined);
  assert.deepEqual(a.exports, [], "a script's top-level defs are not a public export surface");
  assert.ok(a.referencedNames.includes("tokens_for"), "an internal call must be recorded as a reference, not erased");
  const r = detectDeadExports([a], DEFAULT_CONFIG);
  assert.ok(!r.findings.some((f) => f.ruleId === "DRIFT-06"),
    "no exports means no dead exports in a script");
});
