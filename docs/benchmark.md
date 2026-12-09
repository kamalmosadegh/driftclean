# Benchmark — measured, reproducible

Run dates: **2026-11-29** (first run, self-score fixes, hard suite) and
**2026-12-09** (five original repos re-measured at the same commits;
six large repos measured after a clean re-clone). DriftClean v0.1.0,
Node v24.22.1, Python 3.12.3. All numbers below are measured by
running the tool. Nothing is invented.

The harder suite is in [docs/benchmark-hard.md](benchmark-hard.md):
pre-registered criteria, synthetic cases with ground truth (recall 7/7
after the fix), and the large repos. Its verdict, measured 2026-12-09:
DriftClean `src/` 100 leads the five measured large repos (lodash 26,
express 0, axios 0, fastapi 0, requests 4) by 74 points over the
next-best — but the five small repos below still all tie at 100. The
TypeScript crash found on 2026-12-09 (a real bug in `src/fixplan.ts`,
an import entry with `module === undefined`) was fixed the same day
(see the hard doc) and whole-repo TypeScript now measures 0 — on the
first 10,000 files under the default `maxFiles` limit, every rule
already at its cap.

## How to reproduce

```bash
git clone --depth 1 https://github.com/sindresorhus/is.git
git clone --depth 1 https://github.com/sindresorhus/camelcase.git
git clone --depth 1 https://github.com/sindresorhus/escape-string-regexp.git
git clone --depth 1 https://github.com/sindresorhus/strip-ansi.git
git clone --depth 1 https://github.com/sindresorhus/chalk.git
node /path/to/driftclean/dist/src/cli.js <repo> --json
# or, once installed: npx driftclean <repo> --json
```

## Results

| Repo (commit, date) | Drift Score | Files | Non-trivial functions | Exact clone groups | Semantic pairs | Dead exports | Duplicate helper names | Time |
|---|---|---|---|---|---|---|---|---|
| sindresorhus/is (`e9c026c611c1160eaad50da00be4e676b626018f`, 2026-09-19) | 100 (A) | 5 | 109 | 0 | 0 | 0 | 0 | 1.74s |
| sindresorhus/camelcase (`328428291b2f5c0e41dd4a2d0e5a942eb9de3b70`, 2026-10-12) | 100 (A) | 3 | 47 | 0 | 0 | 0 | 0 | 1.36s |
| sindresorhus/escape-string-regexp (`a7f7dabaf336bda98d2166848af15d9168b10bcf`, 2026-09-19) | 100 (A) | 3 | 1 | 0 | 0 | 0 | 0 | 0.94s |
| sindresorhus/strip-ansi (`622cca7b5dd4621cf85e5b517f396f94d8959d2e`, 2026-09-19) | 100 (A) | 3 | 1 | 0 | 0 | 0 | 0 | 0.98s |
| sindresorhus/chalk (`72110019e147683f60e13fa0ff5c14a0c27cd9fe`, 2026-10-23) | 100 (A) | 13 | 59 | 0 | 0 | 0 | 0 | 1.27s |

Re-measured 2026-11-29 and again 2026-12-09 on the same commits (first run: is 92, camelcase 92, chalk 62; both re-runs: all 100). The changes are all explained by the self-score fixes below — no weights, caps, or thresholds were changed, and the scoring formula is untouched. Full SHAs above were resolved 2026-12-09 (the short SHAs recorded earlier resolve to these). Note: `/tmp/bench-repos/` had been cleared since Nov 29, so the five were re-cloned into `~/workspace/bench-repos/` and re-measured with the same built version — same scores, same file/function counts; times are the Dec 9 runs.

## Large repos (measured 2026-12-09, full details in [docs/benchmark-hard.md](benchmark-hard.md))

| Repo | Drift Score | Files | Non-trivial functions | Time |
|---|---|---|---|---|
| DriftClean `src/` (for comparison) | **100 (A)** | 21 | 70 | 1.2s |
| lodash/lodash (`2b5e6f73…`, 2026-09-11) | 26 (F) | 27 | 2966 | 4.6s |
| expressjs/express (`43fca52d…`, 2026-11-02) | 0 (F) | 142 | 1841 | 2.2s |
| axios/axios (`a1383048…`, 2026-11-28) | 0 (F) | 283 | 2894 | 5.4s |
| tiangolo/fastapi (`05e6df7e…`, 2026-11-18) | 0 (F) | 1237 | 2140 | 91.8s |
| psf/requests (`3c7baaa0…`, 2026-10-26) | 4 (F) | 37 | 294 | 4.1s |
| microsoft/TypeScript (`6327ae16…`, 2026-11-26) | **0 (F)** | 10000* | 11420 | 2m49s |

Supplementary, same day: `TypeScript/packages/typescript` 0 (149 files, 3710 functions, re-measured after the crash fix with identical rule counts); `fastapi/fastapi` package only 0 (54 files, 209 functions). The 74-point lead over lodash is measured. \*TypeScript whole-repo scanned the first 10,000 files under the default `maxFiles` limit (69,666 on disk); every rule was already at its cap, so scanning more files cannot raise the score above 0 under these rules.

## What the numbers mean

- **The earlier 92s were placeholder noise.** `is` and `camelcase` each had a single DRIFT-05 for the name `callback` — 66 occurrences in `is`, 34 in `camelcase`. `callback` is the parser's own label for a lambda passed as a call argument, not a real helper name, so counting it as a duplicated helper was wrong. The fix (a documented generic-name list in `src/config.ts`) removes it for every repo, not just these two.
- **Chalk's 27 semantic pairs were placeholder noise too.** Re-running the pair check on chalk with the placeholder filter turned off reproduces exactly 27 semantic pairs — and every single one is `callback` vs `callback`, all in chalk's test files. None of them is a real style helper. With the filter on, chalk scores 100. That is a real fix, not a hidden one: the pairs were an artefact of the parser naming every inline lambda the same thing.
- **The semantic-similarity limitation was real, and it is now fixed by a general rule, not by hiding it.** A manual all-pairs check on chalk (bypassing LSH) finds 797 pairs at semantic ≥ 0.82, including real-named pairs such as the benchmark harness vs `chalkFactory` (0.83) and vs `stringReplaceAll` (0.89). Those are small regular functions with the same token shape, not the same job. The fix, in `docs/benchmark-hard.md` (Step 1): candidate generation is now LSH ∪ inverted index, plus exhaustive all-pairs below 250 functions, and DRIFT-04 now also requires Jaccard-4 ≥ 0.30 — in clean repos, semantic ≥ 0.82 pairs have Jaccard-4 < 0.30, while a true restructured clone keeps 0.73–0.85. The semantic threshold stays 0.82. What remains: a clone that reorders *everything* (Jaccard-4 < 0.30) is still missed, and above 250 functions the candidate set is LSH ∪ inverted index, not exhaustive. A score of 100 now means "no pair passed the sequence gate", which is a stronger claim than before, but it is still not "no two functions share a shape".
- **Times are wall-clock for a single run**, including Node startup, on this machine. All five repos finish in under 1 second.

## DriftClean on itself (self-score)

Measured 2026-11-29, same day, before and after the fixes in FIXES.md ("Self-score fixes"). No score was hardcoded, no repo was exempted, no weight or cap was changed, and the scoring formula (100 − penalty, with caps) is untouched.

| Scope | Before | After (self-score fixes) | After hard-benchmark fix (2026-11-29) | After TypeScript-crash fix (2026-12-09) |
|---|---|---|---|---|
| `src` (21 files) | 0/100 (F), 68 non-trivial functions | **100/100 (A), 67 non-trivial functions, penalty 0** | **100/100 (A), 70 non-trivial functions, penalty 0** | **100/100 (A), 73 non-trivial functions, penalty 0** |
| `src tests` | — (not measured before) | **100/100 (A), 102 non-trivial functions, penalty 0** | **100/100 (A), 111 non-trivial functions, penalty 0** (31 files) | **100/100 (A), 117 non-trivial functions, penalty 0** (32 files) |
| Whole repo | 0/100 (F) | **28/100 (F)** (34 files) | **0/100 (F)** (54 files, 133 functions) | **0/100 (F)** (55 files, 138 functions) |
| `--demo` fixture | 5/100 (F) | 5/100 (F) — unchanged, deliberately bad demo data | 5/100 (F) — unchanged | 5/100 (F) — unchanged |

Before, `src` penalty was 114 (capped at 100): DRIFT-06 dead exports 16 × 14, capped 42; DRIFT-05 duplicate helper names 4 × 8 = 32; DRIFT-04 semantic pairs 2 × 10 = 20; DRIFT-07 internal-only exports 6 × 4 = 20. After, `src` has zero penalty findings — only the two zero-weight guard findings (DRIFT-09 short functions, DRIFT-10 guarded exports).

The whole-repo number is no longer a self-score: after the hard-benchmark work it contains the deliberately drifted fixtures (`fixtures/benchmark/` demo + `fixtures/hard/` H1–H6, all built to be found), so 0/100 is the fixtures being detected, not the product being bad. `src/` and `tests/` contribute nothing to it. The fixtures stay as they are — deleting them to raise the number would be score gaming.

Counts moved for real reasons: non-trivial functions in `src` went 68 → 67 when `hashInput` was deduplicated to reuse `fnv1a`, then 67 → 70 when the hard-benchmark fix added `unionCandidatePairs` and the exported `runCommand` helper (and `src tests` 102 → 111 with the 8 new hard-benchmark tests), then 70 → 73 when the TypeScript-crash fix added the `moduleSpecifierText` helper in the parser plus the fix-plan guards (and `src tests` 111 → 117 with the 3 new crash-regression tests). Tests: 39/39 pass (`npm test`).

Re-measured 2026-12-09 with the fixed version: `src` 100 (21 files, 73 functions), `src tests` 100 (32 files, 117 functions), whole repo 0 (55 files, 138 functions), demo 5. Spot-checks with the same version: lodash still 26, requests still 4, `TypeScript/packages/typescript` still 0 with identical rule counts — the crash fix changed no other score.

## Demo fixture (synthetic, for the video)

`fixtures/benchmark/` — 4 files, 5 non-trivial functions, 1 transcript session.
Measured with `node dist/src/cli.js --demo --json`:

| Metric | Measured |
|---|---|
| Drift Score | 5/100 (F) |
| Files / functions | 4 / 5 |
| Exact clone groups | 1 (DRIFT-01: 3 copies across 3 files) |
| Dead exports | 8 |
| Internal-only exports | 2 |
| Blind writes | 1 of 2 (50%); 1 of 2 new functions blind (50%) |
| Generic util file created | 1 |
| Fix plan | 1 merge candidate, 6 safe deletes |
| Projected score after fix plan | 5 → 69 (projected, not measured) |
| Runtime | ~0.5s wall-clock |
