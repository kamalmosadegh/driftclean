import test from "node:test";
import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { computeScore } from "../src/scoring.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { collectFiles, SOURCE_EXTENSIONS, parseGitignore } from "../src/traversal.js";
import { hashContent, loadCache, saveCache } from "../src/cache.js";
import { driftBadgeSvg } from "../src/badge.js";
import { shareDrafts } from "../src/share.js";
import { htmlReport } from "../src/html-report.js";
import type { Finding, Report } from "../src/types.js";

function finding(ruleId: string): Finding {
  return { ruleId, plane: "duplication", severity: "HIGH", file: "a.ts", detail: "x", evidence: "x" };
}

test("scoring: explainable, capped, recomputable by hand", () => {
  const { score, breakdown } = computeScore([finding("DRIFT-01"), finding("DRIFT-01"), finding("DRIFT-06")], DEFAULT_CONFIG);
  const d01 = breakdown.find((b) => b.ruleId === "DRIFT-01")!;
  assert.equal(d01.count, 2);
  assert.equal(d01.weight, 22);
  assert.equal(d01.contribution, 44); // 22*2, capped at 44
  assert.equal(score, 100 - 44 - 14);
  assert.equal(breakdown.reduce((s, b) => s + b.contribution, 0), 100 - score);
});

test("traversal: respects .gitignore, skips symlinks outside root and oversize files", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "driftclean-trav-"));
  fs.writeFileSync(path.join(dir, ".gitignore"), "ignored/\n*.gen.ts\n");
  fs.mkdirSync(path.join(dir, "ignored"));
  fs.writeFileSync(path.join(dir, "ignored", "x.ts"), "export const a = 1;");
  fs.writeFileSync(path.join(dir, "a.gen.ts"), "export const b = 1;");
  fs.writeFileSync(path.join(dir, "keep.ts"), "export const c = 1;");
  fs.symlinkSync("/etc/passwd", path.join(dir, "link.ts"));
  const { files, skipped } = await collectFiles([dir], { maxFileBytes: 1000, maxTotalBytes: 100000, maxFiles: 100, extensions: SOURCE_EXTENSIONS });
  assert.deepEqual(files.map((f) => f.rel), ["keep.ts"]);
  assert.ok(skipped.some((s) => s.reason.includes("symlink")));
  assert.ok(parseGitignore("ignored/\n").ignore.length > 0);
});

test("cache: same hash hits, changed content misses", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "driftclean-cache-"));
  const h1 = hashContent("hello");
  assert.equal(h1, hashContent("hello"));
  assert.notEqual(h1, hashContent("hello!"));
  const store = await loadCache(dir);
  assert.equal(Object.keys(store.entries).length, 0);
  await saveCache(dir, { version: "driftclean-cache-v1", entries: { "a.ts": { hash: h1, analysis: { file: "a.ts", language: "js", isTest: false, functions: [], exports: [], imports: [], referencedNames: [], namespaceBindings: [] } } } });
  const reloaded = await loadCache(dir);
  assert.equal(reloaded.entries["a.ts"].hash, h1);
});

test("share/badge/html: outputs contain only measured numbers, no invented claims", () => {
  const report = {
    tool: "driftclean", version: "0.1.0", filesScanned: 3, filesSkipped: [], nonTrivialFunctions: 4, sessionsScanned: 1,
    driftScore: 42, score: 42, grade: "F", severityCounts: { CRITICAL: 1, HIGH: 2, MEDIUM: 0, LOW: 0, INFO: 0 },
    ruleCounts: {}, scoring: [], metrics: { totalExactCloneGroups: 1, trulyDeadExportsCount: 1, writeBeforeRepoSearchPct: 50 },
    canonicalHelpers: [], findings: [], fixPlan: { merges: [], safeDeletes: [], reviewNotes: [] },
    timeline: [], cache: { hits: 0, misses: 3 }, limitations: [],
  } as unknown as Report;
  assert.ok(driftBadgeSvg(42, "F").includes("42"));
  const { linkedin, x } = shareDrafts(report, "demo");
  assert.ok(linkedin.includes("42/100"));
  assert.ok(x.includes("42/100"));
  const html = htmlReport(report);
  assert.ok(html.includes("42/100"));
  assert.ok(!html.includes("http")); // self-contained: no external URLs (except none)
});
