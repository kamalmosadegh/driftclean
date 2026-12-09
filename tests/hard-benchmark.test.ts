import test from "node:test";
import assert from "node:assert/strict";
import * as path from "node:path";
import { analyze } from "../src/analyze.js";
import { detectClones } from "../src/clones.js";
import { DEFAULT_CONFIG } from "../src/config.js";
import { mkFn as fn } from "./helpers.js";

const hard = (...parts: string[]) => path.join(process.cwd(), "fixtures", "hard", ...parts);
const count = (r: Awaited<ReturnType<typeof analyze>>, rule: string) => r.ruleCounts[rule] ?? 0;

// H1 — renamed clone: exact structural clone, found by DRIFT-02.
test("hard H1: renamed clone is an exact pairwise clone (DRIFT-02)", async () => {
  const r = await analyze([hard("h1-renamed-clone-ts")]);
  assert.equal(count(r, "DRIFT-02"), 1);
  assert.equal(r.driftScore, 88, `H1 should be 100-12, got ${r.driftScore}`);
});

// H2 — restructured clone: same job, reordered statements, for->while.
// This is the case LSH used to miss in the wild; the candidate union must find it.
test("hard H2: restructured clone is a semantic pair (DRIFT-04, DRIFT-03 also counts)", async () => {
  const r = await analyze([hard("h2-restructured-clone-ts")]);
  const hit = count(r, "DRIFT-04") + count(r, "DRIFT-03");
  assert.equal(hit, 1, `expected one semantic/near-duplicate hit, got DRIFT-03=${count(r, "DRIFT-03")} DRIFT-04=${count(r, "DRIFT-04")}`);
});

// H3 — duplicate helper name, same real name + signature, different bodies.
test("hard H3: duplicate helper name (DRIFT-05), and no false semantic pair", async () => {
  const r = await analyze([hard("h3-duplicate-helper-name-ts")]);
  assert.equal(count(r, "DRIFT-05"), 1);
  // The two formatPrice bodies share a token bag (semantic 0.97) but
  // only 0.17 of their 4-grams: different job, so the sequence gate
  // must keep DRIFT-04 out.
  assert.equal(count(r, "DRIFT-04"), 0, "formatPrice pair must not be a semantic clone (jaccard 0.17 < 0.30)");
});

// H4 — dead exports that look live (string / comment mention only).
test("hard H4: string/comment mentions do not rescue dead exports (DRIFT-06 x2)", async () => {
  const r = await analyze([hard("h4-dead-looks-live-ts")]);
  assert.equal(count(r, "DRIFT-06"), 2);
  assert.ok(!r.findings.some((f) => f.ruleId === "DRIFT-06" && f.detail.includes("DeadType")), "type-only export must not be flagged");
});

// H5 — Python: renamed clone (DRIFT-02) + restructured clone (DRIFT-04/03).
test("hard H5: Python renamed + restructured clones both found", async () => {
  const r = await analyze([hard("h5-python-clones")]);
  assert.equal(count(r, "DRIFT-02"), 1);
  const hit = count(r, "DRIFT-04") + count(r, "DRIFT-03");
  assert.equal(hit, 1, `restructured Python clone missed: DRIFT-03=${count(r, "DRIFT-03")} DRIFT-04=${count(r, "DRIFT-04")}`);
});

// H6 — clean control: three distinct jobs must score 100.
test("hard H6: clean control scores 100, no penalty findings", async () => {
  const r = await analyze([hard("h6-clean-control-ts")]);
  assert.equal(r.driftScore, 100, `clean control must be 100, got ${r.driftScore} (${JSON.stringify(r.ruleCounts)})`);
});

// H7 — transcript: one blind write defining a new function, before any search.
test("hard H7: blind write before search (DRIFT-11)", async () => {
  const r = await analyze([hard("h7-transcript-blind-write")], {
    includeTranscripts: true,
    transcriptFiles: [hard("h7-transcript-blind-write", "session.jsonl")],
  });
  assert.equal(count(r, "DRIFT-11"), 1);
  assert.equal(r.metrics.writeBeforeRepoSearch, 1);
  assert.equal(r.metrics.newHelperDefsWithoutSearch, 1);
});

// Unit: the sequence gate itself — same bag, low Jaccard = no DRIFT-04;
// same bag, high Jaccard = DRIFT-04.
test("hard gate: semantic pair needs shared 4-grams, not just a shared bag", () => {
  const base = ["IF", "VAR", "CALL", "NUM", "RETURN", "VAR", "CALL", "NUM", "IF", "VAR", "RETURN", "VAR", "CALL", "NUM", "RETURN", "VAR", "CALL", "NUM", "IF", "VAR", "RETURN", "VAR", "CALL", "NUM", "RETURN"];
  // Same multiset, shuffled order: bag cosine 1.0, Jaccard-4 near 0.
  const shuffled = [...base].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const r1 = detectClones([fn("alpha", "a.ts", base), fn("beta", "b.ts", shuffled)], DEFAULT_CONFIG);
  assert.equal(r1.metrics.semanticNearDuplicatePairs, 0, "shuffled-token pair must not be a semantic clone");
  // Same tokens, one block moved: high Jaccard, high semantic.
  const moved = [...base.slice(10), ...base.slice(0, 10)];
  const r2 = detectClones([fn("alpha", "a.ts", base), fn("beta", "b.ts", moved)], DEFAULT_CONFIG);
  assert.equal(r2.metrics.semanticNearDuplicatePairs, 1, "reordered-block pair must be a semantic clone");
});
