import test from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { runCommand } from "../src/fix-apply.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const CLI = path.join(HERE, "..", "src", "cli.js");
const DEMO = path.join(HERE, "..", "..", "fixtures", "benchmark");

// Reuses the shared runCommand from src/fix-apply.ts (also used by
// --fix). A local copy here was a real DRIFT-04 semantic pair with it.
async function runCli(args: string[]): Promise<{ code: number; out: string }> {
  const { code, out } = await runCommand("node", [CLI, ...args], process.cwd());
  return { code, out };
}

test("cli: --demo runs in seconds and reports a Drift Score", async () => {
  const start = Date.now();
  const { code, out } = await runCli(["--demo", "--json"]);
  const elapsed = Date.now() - start;
  assert.ok(elapsed < 10000, `demo should take <10s, took ${elapsed}ms`);
  const report = JSON.parse(out) as { driftScore: number; tool: string; findings: unknown[] };
  assert.equal(report.tool, "driftclean");
  assert.ok(typeof report.driftScore === "number" && report.driftScore >= 0 && report.driftScore <= 100);
  assert.ok(report.findings.length > 0);
  void code;
});

test("cli: --fail-on and --threshold gate the exit code", async () => {
  const fail = await runCli(["--demo", "--fail-on", "high"]);
  assert.equal(fail.code, 1, "demo has HIGH findings, so --fail-on high must exit 1");
  const ok = await runCli(["--demo", "--threshold", "0"]);
  assert.equal(ok.code, 0, "threshold 0 must pass");
  const bad = await runCli(["--demo", "--threshold", "100"]);
  assert.equal(bad.code, 1, "threshold 100 must fail on a drifted demo");
});

test("cli: --share and --fix-plan output measured drafts, --rules lists DRIFT rules", async () => {
  const share = await runCli(["--demo", "--share"]);
  assert.ok(share.out.includes("LinkedIn"));
  assert.ok(share.out.includes("Drift Score"));
  const rules = await runCli(["--rules"]);
  assert.ok(rules.out.includes("DRIFT-01"));
  assert.ok(rules.out.includes("DRIFT-06"));
  const plan = await runCli(["--demo", "--fix-plan"]);
  assert.ok(plan.out.includes("Safe fix plan"));
});
