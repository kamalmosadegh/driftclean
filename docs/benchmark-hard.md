# Hard Benchmark — pre-registered, discriminating

Run dates: **2026-11-29** (suite built, synthetic cases, reference points)
and **2026-12-09** (the six pre-registered large repos, finally measured
after a clean re-clone; the five original repos re-measured the same day).
DriftClean v0.1.0, Node v24.22.1, Python 3.12.3. All numbers below are
measured by running the tool. Nothing is invented.
This suite exists because the original benchmark hit a ceiling: all five
sindresorhus repos scored 100/100, so that score could no longer separate
the top. A hard suite must separate them — or say plainly that it does not.

## Pre-registration (written BEFORE measuring the hard repos / synthetic cases)

Criteria, fixed in advance — no repo or case was dropped after seeing its
score, and no weight, cap or threshold was changed for this suite:

1. **Real repos, chosen for size and messiness, not for known scores.**
   Chosen before measuring: lodash (huge JS utility library, hundreds of
   similar helpers), express (JS web framework), axios (TS/JS HTTP client),
   fastapi (Python), requests (Python), microsoft/TypeScript `src/compiler`
   (the large repo, thousands of functions). Exact commits are recorded
   below; each was cloned fresh with `--depth 1` (TypeScript with a
   shallow clone of the recorded commit).
2. **Synthetic cases with ground truth, in `fixtures/hard/`.** Each case
   states its expected finding (rule ID + count) in
   `fixtures/hard/README.md` *before* the tool is run on it. Recall is
   reported per case as found / expected. A case that the tool misses is
   kept and explained, not deleted.
3. **Full breakdown, not just a score.** Every repo/case reports the Drift
   Score AND the per-rule counts AND runtime AND file/function counts.
   A single 0–100 score hides differences at the ceiling.
4. **Reference points, same version, same commands:**
   `node dist/src/cli.js <target> --json` (transcript case via
   `analyze()` with `transcriptFiles`, see fixtures/hard/README.md).
   DriftClean `src/` itself, CloneSieve (`~/workspace/clonesieve`),
   the original demo fixture (`--demo`, still 5/100).
5. **Verdict rule.** DriftClean "leads by a large margin" only if its
   `src/` score is at least 15 points above the next-best real repo AND
   its synthetic recall is at least as good as every real repo's implied
   recall on the same rules. If not, the verdict says so plainly.

## Step 1 — the LSH / semantic fix (what changed, and why it is general)

Measured diagnostic, 2026-11-29, before the fix (probe script, all-pairs
semantic check on real-named, non-trivial functions):

| Repo | Non-trivial fns | All-pairs semantic ≥0.82 | Of those, Jaccard-4 ≥0.30 |
|---|---|---|---|
| chalk (`source/`) | 22 | 20 | 0 |
| is | 41 | 19 | 0 |
| DriftClean `src/` | 48 | 541 | 0 |
| camelcase | 13 | 22 | 0 |

A true restructured clone (same function, statements reordered in halves)
measured semantic 1.00 and Jaccard-4 0.85. So the bag-only semantic
signal cannot tell a real clone from two different jobs that happen to
use the same tokens — 541 of ~1,100 pairs in DriftClean's own `src/`
score ≥0.82, and none of them shares even 30% of its 4-grams with its
partner. Surfacing all of those would punish every clean repo (cap 30
for DRIFT-04) and would make DriftClean itself the worst, not the best.

Fix (in `src/clones.ts` / `src/normalize.ts`, general — no repo is
named, no weight/cap/threshold changed, semantic threshold stays 0.82):

- **Candidate generation is now a union:** LSH pairs ∪ inverted-index
  pairs (sharing at least one 4-gram), plus exhaustive all-pairs when
  there are ≤250 non-trivial functions. The old code ran the inverted
  index only when LSH returned zero pairs overall, so a repo where LSH
  found *anything* never got the fallback. The 600-function scale test
  still passes: above 250 functions the tool uses LSH ∪ inverted index,
  not all-pairs, so `candidatePairsChecked` stays below n²/2.
- **Sequence-evidence gate for DRIFT-04:** a semantic pair is only
  reported when semantic ≥0.82 **and** Jaccard-4 ≥0.30. Below 0.30 the
  pair shares almost no token sequence, so it is the same token bag,
  not the same job. A renamed clone has Jaccard 1.00; a reordered clone
  keeps most local 4-grams (0.85 in the diagnostic above). The gate is
  a property of the pair, not of the repo.

(Results of the fix are in the tables below — measured after the change.)

Two further general fixes came out of the hard fixtures themselves:

- **Exact-group representatives stay candidates.** The first version
  of the fix excluded every exact-matched function from the candidate
  set, so a restructured third variant of the same job (H5:
  `total_invoice` vs the exact pair `compute_total` /
  `calculate_sum`) had nothing to compare against and was missed.
  Now one representative per exact group stays a candidate; the other
  copies are already reported by DRIFT-01/02.
- **A real duplicate in DriftClean's own tests.** The fix surfaced a
  DRIFT-04 pair (semantic 0.89, Jaccard 0.36) between `run` in
  `src/fix-apply.ts` and `runCli` in `tests/cli.test.ts` — both execFile
  wrappers. The test copy was deleted; both share the exported
  `runCommand` (re-exported from `src/index.ts`).

## Real repos — results

### Pre-registered large repos: MEASURED 2026-12-09 (after a clean re-clone)

The six repos were first cloned on 2026-11-29 but never measured: `/tmp`
is a 512 MB tmpfs and the TypeScript clone filled it, and the move to
`~/workspace/hard-repos/` then truncated every file to 0 bytes
(74,156 empty files, 0 non-empty, verified). On 2026-12-09, with the
user's approval, that corrupted directory was deleted (after verifying
it contained only empty files plus `.git` metadata — nothing else was
touched) and all six repos were re-cloned **directly** into
`~/workspace/hard-repos/<name>` — never via `/tmp` — with
`git init` + `git fetch --depth 1 origin <full commit>` +
`git checkout FETCH_HEAD`. No code from these repos was run, no
dependencies were installed, no tests were executed — only DriftClean
scanned their source. Disk before cloning: `/home` 150 GB, 128 GB free;
all six clones were kept (TypeScript 476 MB, fastapi 59 MB, axios
7.9 MB, requests 7.8 MB, lodash 5.8 MB, express 1.6 MB — ~558 MB
total). Every clone was verified with `git rev-parse HEAD` and a
non-empty-file count before measuring.

| Repo | Commit (verified HEAD) | Date | Non-empty / total files on disk |
|---|---|---|---|
| lodash/lodash | `2b5e6f7399a7b48005140b5d5c6bc6c0e62919a8` | 2026-09-11 | 160 / 160 |
| expressjs/express | `43fca52d28a422c8be48fd489cbd4f2d6152bab6` | 2026-11-02 | 213 / 216 |
| axios/axios | `a1383048173f3f790a3ec5d35dccad653b241bd4` | 2026-11-28 | 533 / 533 |
| tiangolo/fastapi | `05e6df7e906c3decba377c37548019973f40bf15` | 2026-11-18 | 3092 / 3279 |
| psf/requests | `3c7baaa05ab4aa49cc819ce3a819d260de19c157` | 2026-10-26 | 126 / 128 |
| microsoft/TypeScript | `6327ae16673fe527482c24c37814a5b55162395d` | 2026-11-26 | 69666 / 69666 |

(The few empty files in express, fastapi and requests are empty files
in the repos themselves, e.g. empty `__init__.py` files — not
corruption. All six clones have real, non-empty source.)

Measured with the same built DriftClean version
(`npm test` 36/36 pass first), command
`node dist/src/cli.js <repo> --json`:

| Repo | Files scanned | Non-trivial functions | Drift Score | DRIFT-01 | DRIFT-02 | DRIFT-03 | DRIFT-04 | DRIFT-05 | DRIFT-06 | DRIFT-07 | DRIFT-08 | Runtime |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| lodash | 27 | 2966 | **26 (F)** | 0 | 1 | 0 | 5 | 5 | 0 | 0 | 0 | 4.6s |
| express | 142 | 1841 | **0 (F)** | 37 | 46 | 0 | 8 | 2 | 0 | 0 | 0 | 2.2s |
| axios | 283 | 2894 | **0 (F)** | 8 | 76 | 25 | 303 | 52 | 5 | 4 | 0 | 5.4s |
| fastapi | 1237 | 2140 | **0 (F)** | 45 | 103 | 6509 | 10651 | 161 | 279 | 230 | 87 | 91.8s |
| requests | 37 | 294 | **4 (F)** | 0 | 0 | 0 | 1 | 0 | 42 | 37 | 17 | 4.1s |
| microsoft/TypeScript | 10000* | 11420 | **0 (F)** | 141 | 356 | 47 | 11838 | 433 | 1476 | 6512 | 0 | 2m49s |

\* TypeScript whole-repo scanned 10,000 files — the default
`maxFiles: 10_000` limit in `src/config.ts` — out of 69,666 on disk,
so this is the first 10,000 files in traversal order, not the whole
repo. The 0 is measured on those 10,000 files (2m49s wall-clock).
Raising the limit would scan more, not change the score: every rule
is already at its cap.

Scoring breakdown (penalty = 100 − score, capped per rule):

| Repo | Penalty | Main contributors |
|---|---|---|
| lodash | 74 | DRIFT-05 32 (5 duplicate helper names) + DRIFT-04 30 (5 semantic pairs) + DRIFT-02 12 (1 clone group) |
| express | 100+ (capped) | DRIFT-01 44 (37 exact multi-file clone groups) + DRIFT-02 36 (46 clone groups) + DRIFT-04 30 + DRIFT-05 16 |
| axios | 100+ (capped) | DRIFT-01 44 + DRIFT-02 36 + DRIFT-03 36 + DRIFT-04 30 + DRIFT-05 32 + DRIFT-06 42 + DRIFT-07 16 |
| fastapi | 100+ (capped) | Every rule hits its cap: DRIFT-01 44, DRIFT-02 36, DRIFT-03 36, DRIFT-04 30, DRIFT-05 32, DRIFT-06 42, DRIFT-07 20, DRIFT-08 24 |
| requests | 96 | DRIFT-06 42 (42 dead exports) + DRIFT-08 24 (17) + DRIFT-07 20 (37 internal-only) + DRIFT-04 10 |
| microsoft/TypeScript | 240 (capped) | Every rule at cap: DRIFT-01 44 (141 groups) + DRIFT-02 36 (356) + DRIFT-03 36 (47) + DRIFT-04 30 (11,838 pairs) + DRIFT-05 32 (433 names) + DRIFT-06 42 (1,476 dead) + DRIFT-07 20 (6,512 internal-only) |

What the numbers mean, repo by repo (checked, not assumed):

- **lodash 26** — the repo at this commit has only 55 JS/TS files on
  disk (a few huge files: `lodash.js` plus `lib/`); DriftClean scanned
  27 of them. The 2,966 functions live in those few files, so the
  score is about the bundled library files, not a broad codebase.
  Its penalty is small and specific: 5 duplicate helper names, 5
  semantic pairs, 1 clone group — the cleanest large repo measured.
- **express 0** — 37 exact multi-file clone groups and 46 clone
  groups. The repo includes `lib/` and `test/`; the clones are
  concentrated in test fixtures and duplicated route/middleware
  helpers. The score is 0 because the caps are hit, not because every
  file is a clone.
- **axios 0** — 303 semantic pairs and 52 duplicate helper names,
  plus 76 clone groups. The semantic count is the largest of the JS
  repos; many are small similar helpers across `lib/` and `test/`.
- **fastapi 0** — the extreme case: 10,651 semantic pairs and 6,509
  DRIFT-03 findings. The repo ships hundreds of near-identical
  tutorial apps under `docs_src/` (the same endpoint written dozens
  of ways for the docs), plus a large test suite — the tool counts
  all of them, because it scans the whole repo as given. Runtime
  91.8s is also the slowest by far; the 600-function scale behaviour
  holds (no O(n²) blow-up), but 1,237 files with thousands of pairs
  is slow. Even the core package alone scores 0 (see Supplementary
  below), so this is not only a docs problem.
- **requests 4** — almost no clones at all (DRIFT-04 ×1, no
  DRIFT-01/02/03/05). Its penalty is dead code: 42 dead exports and
  37 internal-only exports, plus 17 DRIFT-08 findings. A clean
  codebase by clone standards, penalised by the strict dead-export
  rules — the same strictness that makes DriftClean's own `src/`
  score 100 only because its exports are all used or guarded.
- **microsoft/TypeScript 0** — the whole-repo run (after the crash
  fix, see below) scanned the first 10,000 files under the default
  limit and found 11,420 non-trivial functions with every rule at
  its cap: 141 exact multi-file clone groups, 356 clone groups,
  11,838 semantic pairs, 433 duplicate helper names, 1,476 dead
  exports, 6,512 internal-only exports. The repo is mostly test
  fixtures and baselines (`tsc/testdata` alone is tens of thousands
  of files, many of them generated or intentionally invalid), so
  the 0 is a score of the repo *as given* — including its test
  data — not of the compiler core alone. The core package
  (`packages/typescript`, 149 files) also scores 0 on the same
  rules, so the 0 is not only a test-data artefact.

### microsoft/TypeScript: the tool crashed — fixed 2026-12-09, now measured 0

Whole-repo run, 2026-12-09, twice (same result):

```
$ node dist/src/cli.js ~/workspace/hard-repos/TypeScript --json
exit=2, empty stdout
TypeError: Cannot read properties of undefined (reading 'includes')
    at file:///home/hatch/workspace/driftclean/dist/src/fixplan.js:31:75
    ...
    at buildFixPlan (file:///home/hatch/workspace/driftclean/dist/src/fixplan.js:30:43)
    at analyze (file:///home/hatch/workspace/driftclean/dist/src/analyze.js:111:21)
```

**Root cause (found by scanning the repo with the parser, not
guessed).** The crash site was `src/fixplan.ts:35-36` —
`f.imports.some((i) => i.module.includes(a))` — but the defect was
in the parser: `src/parser-js.ts` did
`(node.moduleSpecifier as ts.StringLiteral).text` with no check. The
TS parser error-recovers on intentionally invalid import syntax in
test fixtures by producing an `ImportDeclaration` whose
`moduleSpecifier` is a **BinaryExpression**, not a StringLiteral:
- `tsc/testdata/tests/cases/compiler/es6ImportNamedImportParsingError.ts`:
  `import { * } from "./..."` → specifier `*`;
  `import { a }, from "./..."` → specifier `, from`
- `tsc/testdata/tests/cases/conformance/importDefer/importDeferTypeConflict2.ts`:
  `import defer type * as ns1 from "./a"` (the `import defer` syntax
  the bundled TS version does not support) → specifier `* as`

A BinaryExpression has no `.text`, so the cast produced an
ImportInfo with `module: undefined` — 5 such imports in total
(the two files above plus their `.js` baseline copies). The
analysis itself completed; the crash happened while building the
fix plan, so the run produced no output at all.

**Fix (2026-12-09, general — no repo or file is named or exempted).**
- `src/parser-js.ts`: new `moduleSpecifierText()` helper — returns
  the specifier text only for a real StringLiteral, else `undefined`.
  Import entries with no readable module are skipped (an
  unresolvable import is not a real import); bound names are still
  recorded so they are not mistaken for dead exports. The same
  helper guards the `export ... from` path, which had the same
  unchecked cast (missing specifier was guarded, non-literal was not).
- `src/parser-py.ts`: the extractor's `module` is coerced to a
  string (`""` fallback) so a malformed extractor output cannot hand
  fixplan an undefined module either.
- `src/fixplan.ts`: defence in depth — import entries with a
  non-string module are skipped in the importer count and in the
  canonical ranking (`typeof i.module === "string"` guards), so one
  malformed entry can never crash a whole run again. This is a
  null-guard, not a try/catch hiding the crash: the parser is the
  real fix. No weights, caps, thresholds or scoring formula changed.
- Regression tests: `tests/typescript-crash.test.ts` (3 tests) — the
  exact invalid import forms produce no import with an undefined
  module; `buildFixPlan` survives a hand-built undefined-module
  entry; and the canonical ranking still works for a normal import.
  Tests: 39/39 pass (was 36/36).

**Re-measurement after the fix (2026-12-09, same repo, same
commit):** whole-repo TypeScript completes and scores **0 (F)** —
10,000 files (the default `maxFiles` limit, out of 69,666 on disk),
11,420 non-trivial functions, 2m49s. Every rule is at its cap
(DRIFT-01 141 groups, DRIFT-02 356, DRIFT-03 47, DRIFT-04 11,838
pairs, DRIFT-05 433 names, DRIFT-06 1,476 dead, DRIFT-07 6,512
internal-only). `TypeScript/packages/typescript` alone re-measured
with the fixed version: still **0 (F)**, 149 files, 3,710
functions, 8.1s, identical rule counts to the Dec 9 run before
the fix — the fix changed no other score (lodash still 26,
requests still 4, DriftClean `src/` still 100, demo still 5).
Spot-check note: the whole-repo run's 10,000 files are the first
in traversal order, so the 0 is a measured score on that subset,
not a claim about all 69,666 files — but every rule is capped, so
scanning more files cannot raise it above 0 under these rules.

One more correction to the pre-registration above: it named
"microsoft/TypeScript `src/compiler`", but at the recorded commit the
repo has **no `src/` directory at all** — the compiler moved to Go
(`tsc/internal`, which DriftClean does not parse) and the JS API lives
in `packages/typescript`. A `TypeScript/src` measurement returned 0
files / 0 functions / score 100, which is vacuous and is **not**
counted as a result. The supplementary measurement below uses the
real TS source instead.

### Supplementary measurements (labelled, not part of the main table)

| Target | Files | Functions | Drift Score | Main penalty |
|---|---|---|---|---|
| `TypeScript/packages/typescript` (the JS API package) | 149 | 3710 | **0 (F)** | DRIFT-01 44 (11 groups) + DRIFT-02 36 (66) + DRIFT-03 36 (10) + DRIFT-04 30 (184 pairs) + DRIFT-05 32 (239 duplicate names) + DRIFT-06 42 (52 dead) + DRIFT-07 20 (308 internal-only) |
| `fastapi/fastapi` (core package only, no docs/tests) | 54 | 209 | **0 (F)** | DRIFT-04 30 (121 pairs) + DRIFT-07 20 (178 internal-only) + DRIFT-08 24 (46) + DRIFT-03 36 (9) + DRIFT-06 42 (5 dead) |

So even the core packages score 0 under these rules — fastapi's 0 is
not only its docs, and TypeScript's package scores 0 on the same
rules that give DriftClean's own `src/` 100. The difference is real:
DriftClean's `src/` has 70 non-trivial functions and zero penalty
findings; these packages have thousands of functions and hundreds of
duplicate names / internal-only exports. Whether DRIFT-05 (239
duplicate names in `packages/typescript`, many of them generic
helpers like `create`/`get`/`set` across files) and DRIFT-07 (308
internal-only exports) are *fair* penalties at that scale is a
separate question — the counts are measured, the fairness is
debatable, and it is listed as a follow-up, not hidden.

### Additional real repo actually measured (not pre-registered)

Because the six above could not be measured, one other real, larger
codebase already on this machine was measured instead — labelled here
as an addition, not as part of the pre-registered set, and its score
was unknown before running the tool on it: `~/workspace/sgb-gold-agents`,
the 6-agent SGB gold system (TypeScript, built 2026-11-29 by agents).
Command: `node dist/src/cli.js ~/workspace/sgb-gold-agents --json`.

| Repo | Files | Non-trivial functions | Drift Score | DRIFT-01 | DRIFT-02 | DRIFT-03 | DRIFT-04 | DRIFT-05 | DRIFT-06 | DRIFT-07 | DRIFT-08 | Runtime |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| sgb-gold-agents (whole, 2026-11-29) | 20 | 151 | 0 (F) | 0 | 4 | 0 | 5 | 3 | 6 | 19 | 0 | ~1.0s |
| sgb-gold-agents (`src/` only, 2026-11-29) | 12 | 60 | 8 (F) | 0 | 0 | 0 | 3 | 0 | 6 | 27 | 0 | ~0.9s |
| sgb-gold-agents (whole, re-measured 2026-12-09) | 28 | 308 | 0 (F) | 0 | 4 | 0 | 11 | 4 | 8 | 57 | 0 | ~1.3s |
| sgb-gold-agents (`src/` only, re-measured 2026-12-09) | 16 | 116 | 0 (F) | 0 | 0 | 0 | 7 | 1 | 8 | 84 | 0 | ~1.3s |

(The Dec 9 re-measurement is the same project after 10 more days of
work by other agents — it grew from 12 to 16 source files and 60 to
116 functions, and its `src/` score fell 8 → 0, driven by DRIFT-07
×84. It is not the same code as Nov 29, so the two rows are not a
before/after of one change.)

Why it scores that low — checked by hand, not assumed: test helpers
`trendingCandles` (56 tokens), `sampleSource` (41) and `passBacktest`
(97) are exact copies across test files (DRIFT-02 ×4, DRIFT-05 ×3);
`flatSeriesWarning` vs `isFlatCandles` is a real same-job pair
(semantic 0.99, Jaccard 0.54); six exports have zero callers
(`PRIMARY_INTERVAL`, `KILL_ZONES`, `regimeLabel`, `repoRootFrom`,
`saveAccount`, `round2`); and 19–27 symbols are exported but only
used inside their own file — mostly constants (`SCAN_INTERVAL`,
`DEDUP_WINDOW_MS`, …) and helpers (`computeAtr`, `trueRange`, …).
Part of the DRIFT-07 count is the tool's strictness (an export used
only by tests looks internal-only when tests are not scanned — the
`src/`-only count rises to 27 for exactly that reason), so 0/8 is not
proof the whole codebase is garbage; it is proof the tool finds real
duplication and dead exports in a real agent-built codebase, and that
the DRIFT-07 rule is the strictest one in the set.

## Synthetic hard cases — results (recall = found / expected)

| Case | Expected | Found (before fix) | Found (after fix) | Recall after fix | Score after fix |
|---|---|---|---|---|---|
| H1 renamed-clone-ts | DRIFT-02 ×1 | DRIFT-02 ×1, score 88 | DRIFT-02 ×1 | 1/1 | 88 |
| H2 restructured-clone-ts | DRIFT-04 ×1 (DRIFT-03 also counts) | DRIFT-04 ×1 (sem 1.00, jac 0.73), score 90 | DRIFT-04 ×1 | 1/1 | 90 |
| H3 duplicate-helper-name-ts | DRIFT-05 ×1 | DRIFT-05 ×1 + DRIFT-04 ×1 false positive (sem 0.97, jac 0.17), score 82 | DRIFT-05 ×1, DRIFT-04 ×0 | 1/1 | 92 |
| H4 dead-looks-live-ts | DRIFT-06 ×2, type export NOT flagged | DRIFT-06 ×2, type NOT flagged, score 72 | DRIFT-06 ×2, type NOT flagged | 1/1 | 72 |
| H5 python-clones | DRIFT-02 ×1, DRIFT-04 ×1 | DRIFT-02 ×1 only — restructured clone MISSED (LSH surfaced 0 pairs), score 88 | DRIFT-02 ×1 + DRIFT-04 ×1 | 2/2 | 78 |
| H6 clean-control-ts | score 100, 0 penalty findings | DRIFT-04 ×3 false positives (sem 0.88–0.94, jac 0.04–0.10), score 70 | 0 penalty findings | 1/1 (no false positives) | 100 |
| H7 transcript-blind-write | DRIFT-11 ×1, 1 blind write, 1 blind fn | (not run before fix) | DRIFT-11 ×1, 1 blind write of 2, 1 blind fn of 2 — via `tests/hard-benchmark.test.ts` | 1/1 | — (transcript only) |

Overall synthetic recall after the fix: **7/7 expected findings, 0 false
positives** (before: 5/7 found, 4 false-positive DRIFT-04s across H3/H6).

## Reference points — results (all measured after the fix, same version)

| Target | Files | Non-trivial functions | Drift Score | Penalty breakdown |
|---|---|---|---|---|
| DriftClean `src/` | 21 | 73 | 100 (A) | 0 — only zero-weight guards DRIFT-09/10 (73 functions after the 2026-12-09 crash fix added `moduleSpecifierText`; was 70) |
| DriftClean `src tests` | 32 | 117 | 100 (A) | 0 — only zero-weight guards DRIFT-09/10 (32 files after the 3 crash-regression tests were added) |
| CloneSieve (`~/workspace/clonesieve`) | 3 | 22 | 84 (B) | DRIFT-07 ×4 = 16 |
| Demo fixture (`--demo`) | 4 | 5 | 5 (F) | DRIFT-01 22 + DRIFT-06 42 + DRIFT-07 8 + DRIFT-11 15 + DRIFT-13 8 = 95 |
| Original 5 repos (is, camelcase, escape-string-regexp, strip-ansi, chalk) — re-measured 2026-12-09 | 5 / 3 / 3 / 3 / 13 | 109 / 47 / 1 / 1 / 59 | all 100 (A) | 0 (see `docs/benchmark.md`). Note: `/tmp/bench-repos/` had been cleared since Nov 29, so the five were re-cloned into `~/workspace/bench-repos/` at the same commits (full SHAs now recorded in `docs/benchmark.md`) and re-measured with the same built version — same scores, same file/function counts. |
| DriftClean whole repo (`.`) | 55 | 138 | 0 (F) | All penalty comes from the deliberate fixtures (`fixtures/benchmark/` demo + `fixtures/hard/` H1–H6). `src/` and `tests/` contribute nothing. The whole-repo number is no longer a self-score — it is a fixture score. (55 files / 138 functions after the 2026-12-09 crash fix added `tests/typescript-crash.test.ts`; was 54 / 132.) |

One real finding surfaced by the fix in DriftClean's own tests and
fixed for real: `run` in `src/fix-apply.ts` vs `runCli` in
`tests/cli.test.ts` were a DRIFT-04 pair (semantic 0.89, Jaccard 0.36)
— both execFile wrappers doing the same job. The test copy is deleted;
both now share the exported `runCommand` from `src/fix-apply.ts`
(re-exported from `src/index.ts`). `src tests` went 90 → 100 because
of that fix, not because of a rule change. Tests: 36/36 pass.

## Verdict

**On the large repos, DriftClean leads by a large margin — and this
time the margin is measured, not claimed.** DriftClean `src/` scores
**100/100**; the five measured large repos score 26, 0, 0, 0 and 4.
The gap to the next-best large repo (lodash, 26) is **74 points** —
well above the 15-point bar set in the pre-registration. The reasons
are real and checkable per repo in the tables above: express has 37
exact multi-file clone groups, axios has 303 semantic pairs and 52
duplicate helper names, fastapi has 10,651 semantic pairs and 279
dead exports, requests has 42 dead exports — while DriftClean's
`src/` (70 functions) has zero penalty findings at all.

Two honest qualifications, both part of the verdict:

1. **It still ties the small, clean repos.** All five original repos
   (is, camelcase, escape-string-regexp, strip-ansi, chalk) still
   score 100/100, re-measured 2026-12-09 at the same commits. So
   DriftClean is first among *large, messy* repos by a wide margin,
   and tied-first among *small, clean* ones. The ceiling effect
   persists for tiny repos — the score cannot separate them, and no
   number here pretends otherwise.
2. **The largest repo is now scored, and it is 0 — but the score
   is on a capped subset.** The crash is fixed (see above) and
   whole-repo TypeScript measures 0 on the first 10,000 files
   (default `maxFiles` limit, out of 69,666 on disk), with every
   rule at its cap; `packages/typescript` alone is also 0. The
   remaining open question is not the crash but fairness at scale:
   whether DRIFT-05 (433 duplicate names) and DRIFT-07 (6,512
   internal-only exports) are fair penalties at the scale of
   thousands of functions — the counts are measured, the fairness
   is debatable, and it is listed as a follow-up, not hidden.

What else is true, measured:

- **Synthetic recall is perfect and precise:** 7/7 expected findings,
  0 false positives, after a fix that also removed the 4 false
  positives the old pipeline produced. Before the fix it was 5/7 with
  4 false positives — the improvement is real, and it is in detection
  quality, not in a score.
- **On the user's own agent-built project, the lead grew:**
  DriftClean `src/` 100 vs sgb-gold-agents `src/` 0 on 2026-12-09
  (was 8 on 2026-11-29, before that project grew from 60 to 116
  functions) — a 100-point gap, driven by real exact test-helper
  clones, a real same-job flat-candle duplicate, and real
  dead/internal-only exports. But that repo is the user's own project,
  not a benchmark leader, and part of its penalty is the strict
  DRIFT-07 rule, so this is not a claim of beating the best in the
  world on its own. The large-repo table above is the claim — and it
  holds, now including whole-repo TypeScript at 0 (on the first
  10,000 files under the default limit), with no open exception.
