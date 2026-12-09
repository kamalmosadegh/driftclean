import test from "node:test";
import assert from "node:assert/strict";
import { parseJsFile } from "../src/parser-js.js";
import { detectDeadExports } from "../src/dead-exports.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { buildFixPlan } from "../src/fixplan.js";

test("dead-code: dead export, internal-only, and live export are separated", () => {
  const a = parseJsFile("metrics.ts", `
export function usedAcross(v: number) { return v * 2; }
export function usedOnlyInternally(v: number) { return v + 10; }
export function trulyDead(v: number) { return v - 99; }
export function computeSummary(x: number) { return usedOnlyInternally(x); }
`);
  const b = parseJsFile("consumer.tsx", `
import * as metrics from "./metrics";
export function run() { return metrics.usedAcross(21) + metrics.computeSummary(5); }
`);
  const r = detectDeadExports([a, b], DEFAULT_CONFIG);
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes("trulyDead")));
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-07" && f.detail.includes("usedOnlyInternally")));
  assert.ok(!r.findings.some((f) => f.detail.includes("usedAcross") && f.ruleId === "DRIFT-06"));
  assert.equal(r.dead[0].confidence, "high");
  assert.ok(r.dead[0].whySafe.length >= 3);
});

test("dead-code: comment/string mentions do not rescue a dead export", () => {
  const a = parseJsFile("dead.ts", `
export function orphan(v: number) { return v - 1; }
// orphan is mentioned in this comment
export function other() { const s = "orphan"; return s.length; }
`);
  const r = detectDeadExports([a], DEFAULT_CONFIG);
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes("orphan")));
});

test("dead-code: entrypoint files are guarded (DRIFT-10)", () => {
  const idx = parseJsFile("index.ts", `export function publicSdk() { return 42; }`);
  const r = detectDeadExports([idx], DEFAULT_CONFIG);
  assert.ok(!r.findings.some((f) => f.ruleId === "DRIFT-06"));
  assert.ok(r.findings.some((f) => f.ruleId === "DRIFT-10"));
});

test("fixplan: merge candidate picks a canonical file and safe deletes are listed", () => {
  const a = parseJsFile("a.ts", `export function dup(x: any) { const y = x + 1; if (y) { return y; } return 0; }`);
  const b = parseJsFile("b.ts", `export function dup(x: any) { const y = x + 1; if (y) { return y; } return 0; }`);
  const plan = buildFixPlan([[a.functions[0], b.functions[0]]], [a, b], DEFAULT_CONFIG);
  assert.equal(plan.merges.length, 1);
  assert.ok(plan.merges[0].canonicalFile);
  assert.ok(plan.reviewNotes.length > 0);
  // Clone members are merged, never also listed as safe deletes.
  assert.ok(!plan.safeDeletes.some((d) => d.symbol === "dup"));
});
