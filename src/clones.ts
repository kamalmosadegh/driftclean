import { computeShingles, invertedIndexCandidatePairs, jaccardSimilarity, lshCandidatePairs, minHashSignature, unionCandidatePairs } from "./normalize.js";
import { semanticSimilarity } from "./semantic.js";
import type { AnalyzerConfig, Finding, FunctionInfo } from "./types.js";
import { RULE_META } from "./config.js";

export interface CloneResult {
  findings: Finding[];
  metrics: Record<string, number>;
  /** Groups of functions that are clones of each other (for the fix plan). */
  groups: FunctionInfo[][];
  exactMatchedKeys: Set<string>;
}

function finding(ruleId: string, file: string, detail: string, evidence: string): Finding {
  const meta = RULE_META[ruleId];
  return { ruleId, plane: meta.plane, severity: meta.severity, file, detail, evidence };
}

function isPassThrough(rawTokens: string[], fnName: string): boolean {
  // A pass-through is a body with exactly one CALL and a RETURN and nothing else structural.
  // Token-based, AST-derived: no string splitting, no nested-call regex.
  const calls = rawTokens.filter((t) => t === "CALL").length;
  const structural = rawTokens.filter((t) => !["VAR", "CALL", "PROP", "STR", "NUM"].includes(t)).length;
  return calls === 1 && structural <= 3 && rawTokens.includes("RETURN");
}

/**
 * Clone detection, in three stages — all on AST tokens, both languages:
 *  1. exact structural clones: identical normalised-token string (DRIFT-01/02)
 *  2. near-duplicates: MinHash/LSH candidate generation + exact Jaccard verification (DRIFT-03)
 *  3. semantic near-duplicates: same job, different wording — histogram + bag + signature (DRIFT-04)
 * Stage 2/3 share one candidate set: LSH ∪ inverted index, exhaustive
 * all-pairs below cfg.allPairsMaxFunctions (250). Above that limit the
 * cost is O(n·bands) bucket lookups plus a check per candidate pair,
 * not O(n²). DRIFT-04 additionally requires Jaccard-4 ≥
 * cfg.semanticMinJaccard, so a shared token bag alone is not a clone.
 */
export function detectClones(allFunctions: FunctionInfo[], cfg: AnalyzerConfig): CloneResult {
  const findings: Finding[] = [];
  const groups: FunctionInfo[][] = [];
  const nonTrivial = allFunctions.filter((f) => f.tokenCount >= cfg.minTokens);
  const shortFiltered = allFunctions.length - nonTrivial.length;

  // Stage 1 — exact
  const byNorm = new Map<string, FunctionInfo[]>();
  for (const fn of nonTrivial) {
    const key = fn.normalizedTokens.join(" ");
    const list = byNorm.get(key);
    if (list) list.push(fn); else byNorm.set(key, [fn]);
  }
  const exactMatchedKeys = new Set<string>();
  let multi = 0, pairwise = 0;
  for (const [key, group] of byNorm) {
    const files = [...new Set(group.map((g) => g.file))];
    if (files.length >= 3) {
      multi++; exactMatchedKeys.add(key); groups.push(group);
      findings.push(finding("DRIFT-01", files[0],
        `Function "${group[0].name}" has ${group.length} identical structural copies across ${files.length} files`,
        `${group[0].name}: ${group.length}x (${group[0].tokenCount} tokens)`));
    } else if (files.length === 2) {
      pairwise++; exactMatchedKeys.add(key); groups.push(group);
      findings.push(finding("DRIFT-02", files[0],
        `Function "${group[0].name}" duplicated across ${files[0]} and ${files[1]}`,
        `${group[0].name} <-> ${group[1].name} (${group[0].tokenCount} tokens)`));
    }
  }

  // Stage 2+3 — candidates via LSH, verified exactly
  // Parser placeholders have no real name: an arrow passed as a call
  // argument is named "callback", an unnamed one "anonymous". Two
  // inline lambdas with the same placeholder name are not two helpers
  // doing the same job — they are two unrelated inline expressions
  // that happen to share a made-up label. Semantic comparison needs a
  // real name to compare, so placeholder-named functions are skipped
  // here. Real clones are still caught by DRIFT-01–03, which do not
  // look at names at all.
  const PLACEHOLDER_NAMES = new Set(["anonymous", "callback"]);
  // Exact-matched functions are not all excluded: one representative
  // per exact group stays a candidate. Otherwise a third, restructured
  // variant of the same job (H5: total_invoice vs the exact pair
  // compute_total / calculate_sum) could never be compared against
  // anything — the exact pair was removed, and the variant was left
  // alone. Comparing the representative once is enough; the other
  // copies are already reported by DRIFT-01/02.
  const exactRepresentatives = new Set<FunctionInfo>();
  for (const group of groups) exactRepresentatives.add(group[0]);
  const candidates = nonTrivial.filter((f) => (!exactMatchedKeys.has(f.normalizedTokens.join(" ")) || exactRepresentatives.has(f)) && !PLACEHOLDER_NAMES.has(f.name));
  const shingleSets = candidates.map((f) => computeShingles(f.normalizedTokens, cfg.shingleSize));
  const sigs = shingleSets.map((s) => minHashSignature(s, cfg.minHashPermutations));
  // Candidate generation is a union, not LSH-only: LSH alone misses
  // low-Jaccard pairs (restructured clones), and the old code ran the
  // inverted index only when LSH returned zero pairs overall — so a
  // repo where LSH found *anything* never got the fallback. Below
  // cfg.allPairsMaxFunctions the candidate set is exhaustive, which
  // is what guarantees recall on small repos (the documented chalk
  // case: LSH surfaced 3 pairs, all-pairs found the real ones).
  // Above that limit the tool uses LSH ∪ inverted index, never O(n²).
  let pairs: [number, number][] = [];
  if (sigs.length) {
    pairs = unionCandidatePairs(lshCandidatePairs(sigs, cfg.numBands), invertedIndexCandidatePairs(shingleSets));
  }
  if (candidates.length > 1 && candidates.length <= (cfg.allPairsMaxFunctions ?? 250)) {
    for (let i = 0; i < candidates.length; i++) {
      for (let j = i + 1; j < candidates.length; j++) pairs.push([i, j]);
    }
    pairs = unionCandidatePairs(pairs, []);
  }
  const seenPairs = new Set<string>();
  let near = 0, semantic = 0;
  for (const [i, j] of pairs) {
    const a = candidates[i], b = candidates[j];
    if (!a || !b || a.file === b.file) continue;
    const key = `${i},${j}`;
    if (seenPairs.has(key)) continue;
    seenPairs.add(key);
    if (Math.abs(a.tokenCount - b.tokenCount) > Math.max(a.tokenCount, b.tokenCount) * 0.35) continue;
    const jac = jaccardSimilarity(shingleSets[i], shingleSets[j]);
    if (jac >= cfg.nearDuplicateThreshold) {
      near++;
      findings.push(finding("DRIFT-03", a.file,
        `Near-duplicate "${a.name}" (${a.file}) and "${b.name}" (${b.file}) share ${Math.round(jac * 100)}% 4-gram token similarity`,
        `Jaccard=${jac.toFixed(2)} (${a.name} vs ${b.name})`));
      groups.push([a, b]);
      continue;
    }
    // Sequence-evidence gate: a high bag/histogram similarity alone is
    // not a clone. Two different jobs in the same codebase routinely
    // share the same token bag (IF/VAR/CALL/RETURN, …) — measured:
    // in clean repos, semantic ≥0.82 pairs have Jaccard-4 < 0.30.
    // A real restructured clone keeps most local 4-grams, so it must
    // also clear cfg.semanticMinJaccard (0.30). The gate is a property
    // of the pair, not of the repo, and the threshold (0.82) is unchanged.
    const sem = semanticSimilarity(a, b);
    if (sem >= cfg.semanticThreshold && jac >= (cfg.semanticMinJaccard ?? 0.3)) {
      semantic++;
      findings.push(finding("DRIFT-04", a.file,
        `Semantically similar "${a.name}" (${a.file}) and "${b.name}" (${b.file}) — same structure/signature, different wording (semantic=${sem.toFixed(2)})`,
        `semantic=${sem.toFixed(2)} jaccard=${jac.toFixed(2)} (${a.name} vs ${b.name})`));
      groups.push([a, b]);
    }
  }

  // Duplicate helper names (same name, different bodies, different files)
  // A shared name alone is weak evidence: "main" is the conventional
  // entrypoint, "walk" the conventional recursive directory walker,
  // and "anonymous"/"callback" are parser placeholders, not names at
  // all. Flagging those is noise, not drift — every repo with more
  // than one entrypoint or one inline lambda would fail. So names in
  // cfg.genericHelperNames are excluded here. A real re-implementation
  // under a generic name is still caught by DRIFT-01–04, which compare
  // structure, not names.
  const generic = new Set(cfg.genericHelperNames ?? []);
  const byName = new Map<string, FunctionInfo[]>();
  for (const fn of nonTrivial) {
    if (generic.has(fn.name)) continue;
    const list = byName.get(fn.name);
    if (list) list.push(fn); else byName.set(fn.name, [fn]);
  }
  let dupNames = 0;
  for (const [name, list] of byName) {
    const files = [...new Set(list.map((x) => x.file))];
    if (files.length >= 2) {
      dupNames++;
      findings.push(finding("DRIFT-05", files[0],
        `Helper "${name}" is defined in ${files.length} separate files`,
        `${name}: ${files.length} definitions`));
    }
  }

  // Pass-through wrappers (exported only, non-test)
  let wrappers = 0;
  for (const fn of allFunctions) {
    if (!fn.isExported || fn.file.includes("/tests/") || fn.file.includes(".test.")) continue;
    if (isPassThrough(fn.normalizedTokens, fn.name)) {
      wrappers++;
      findings.push(finding("DRIFT-08", fn.file,
        `Exported wrapper "${fn.name}" in ${fn.file} delegates directly to another call without transformation`,
        `${fn.name}(${fn.params.join(", ")})`));
    }
  }

  if (shortFiltered > 0) {
    findings.push(finding("DRIFT-09", "codebase-guard",
      `${shortFiltered} short (< ${cfg.minTokens} token) boilerplate functions/getters excluded from clone matching`,
      `${shortFiltered} short functions filtered`));
  }

  return {
    findings,
    metrics: {
      multiFileExactCloneGroups: multi,
      pairwiseExactCloneGroups: pairwise,
      totalExactCloneGroups: multi + pairwise,
      nearDuplicateShinglePairs: near,
      semanticNearDuplicatePairs: semantic,
      duplicateHelperNamesCount: dupNames,
      passThroughWrappersCount: wrappers,
      shortBoilerplateFiltered: shortFiltered,
      candidatePairsChecked: seenPairs.size,
    },
    groups,
    exactMatchedKeys,
  };
}
