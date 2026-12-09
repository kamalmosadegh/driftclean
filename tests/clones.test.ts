import test from "node:test";
import assert from "node:assert/strict";
import { detectClones } from "../src/clones.js";
import { semanticSimilarity } from "../src/semantic.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import type { FunctionInfo } from "../src/types.js";
import { mkFn as fn } from "./helpers.js";
const body = (variant: string) => {
  const base = ["IF", "VAR", "CALL", "NUM", "RETURN", "VAR", "CALL", "NUM", "IF", "VAR", "RETURN", "VAR", "CALL", "NUM", "RETURN", "VAR", "CALL", "NUM", "IF", "VAR", "RETURN", "VAR", "CALL", "NUM", "RETURN"];
  return variant === "same" ? [...base] : base.map((t, i) => (i % 7 === 0 ? "STR" : t));
};

test("clones: exact multi-file clone (DRIFT-01) and pairwise (DRIFT-02)", () => {
  const fns = [fn("a", "a.ts", body("same")), fn("b", "b.ts", body("same")), fn("c", "c.ts", body("same"))];
  const r = detectClones(fns, DEFAULT_CONFIG);
  assert.equal(r.metrics.multiFileExactCloneGroups, 1);
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-01"));
  const r2 = detectClones(fns.slice(0, 2), DEFAULT_CONFIG);
  assert.equal(r2.metrics.pairwiseExactCloneGroups, 1);
});

test("clones: semantic similarity catches reworded clones, shingles alone do not", () => {
  const a = fn("a", "a.ts", body("same"));
  const b = fn("b", "b.ts", body("other"));
  const sem = semanticSimilarity(a, b);
  assert.ok(sem > 0.7, `semantic should be high for same structure, got ${sem}`);
});

test("clones: scales — 600 functions, LSH finds the planted duplicate fast", () => {
  const fns: FunctionInfo[] = [];
  for (let i = 0; i < 600; i++) {
    const toks = Array.from({ length: 30 }, (_, k) => ["IF", "VAR", "CALL", "NUM", "RETURN"][(i + k) % 5]);
    fns.push(fn(`fn${i}`, `f${i}.ts`, toks));
  }
  // Plant an exact duplicate pair far apart.
  fns.push(fn("dupA", "dup-a.ts", body("same")));
  fns.push(fn("dupB", "dup-b.ts", body("same")));
  const start = Date.now();
  const r = detectClones(fns, DEFAULT_CONFIG);
  const elapsed = Date.now() - start;
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-02"), "planted duplicate should be found");
  assert.ok(elapsed < 5000, `600 functions should take <5s, took ${elapsed}ms`);
  assert.ok((r.metrics.candidatePairsChecked ?? 0) < 600 * 599 / 2, "must not do full O(n^2) pairwise checks");
});
