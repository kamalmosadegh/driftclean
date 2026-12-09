# DriftClean

An AI-agent drift auditor. It measures how coding agents drift a codebase over time — duplication, dead code, and blind writes — in one explainable Drift Score.

Short version: your agent writes fast. It also copies helpers instead of reusing them, leaves exports nobody calls, and sometimes writes before it searches. DriftClean shows you exactly where, and what to do about it.

## Privacy first

Local-only. No code leaves your machine. No API key. No account. Zero-config.

Run it, read the report, delete the report. Nothing is uploaded anywhere.

## One command

```bash
npx driftclean .
```

That is the whole setup. It finishes in under 10 seconds on a small repo. See it first on the built-in demo:

```bash
npx driftclean --demo
```

The demo is a small synthetic repo with a real 3-file clone, 8 dead exports, and a blind write in its transcript. It scores 5/100. The fix plan projects 5 → 69. That projection is labelled as a projection, not a measurement.

## What you get

- **Drift Score, 0–100, with a grade.** One number. The full per-rule breakdown is in the JSON report, so you can recompute it by hand.
- **Clone detection and dead-code detection, equal weight.** Both are AST-based, both are first-class. Clones use the TypeScript Compiler API for JS/TS and Python `ast` for `.py`. Dead exports use a real reference and call graph — imports, JSX, namespace access, re-exports, dynamic imports.
- **Semantic similarity, not just shingles.** Two functions can do the same job with different names and different literal values. DriftClean also compares structure, signature, and AST-kind profile.
- **A safe fix plan.** Merge candidates with a suggested canonical home. Safe deletes with confidence and the evidence behind it. The plan is a proposal. Nothing is applied unless you ask.
- **Safe auto-fix.** `driftclean --fix` creates a fresh git branch, applies only high-confidence safe deletes, and leaves the diff uncommitted for review. It refuses to run with a dirty tree. Clone merges are never auto-applied.
- **Agent-habit timeline.** From Claude Code, Codex, or generic JSONL transcripts: when the agent searched, when it wrote, and when it wrote before searching.
- **Incremental mode.** `driftclean --incremental` caches per-file analysis by content hash. Re-runs are fast.
- **Shareable output.** `--share` prints LinkedIn and X drafts with your measured numbers. `--html` writes a self-contained HTML report. `--badge` writes an SVG score badge for your README.

## CLI

```bash
driftclean . --json --html report.html --badge drift.svg --share
driftclean . --fix-plan            # proposal only, nothing changes
driftclean . --fix                 # high-confidence deletes, on a new git branch
driftclean . --with-transcripts    # include ~/.claude/projects and ~/.codex/sessions
driftclean . --incremental         # fast re-runs
driftclean . --threshold 70        # exit 1 below 70 (CI gate)
driftclean . --fail-on high        # exit 1 on HIGH or worse
driftclean --rules                 # all DRIFT rules
```

## GitHub Action

Add the workflow in `.github/workflows/driftclean.yml`. On every pull request it posts the Drift Score and the top findings as a comment, and fails the job below your threshold (default 70). See `action.yml`.

## Rules

| Rule | What it finds |
|---|---|
| DRIFT-01 / 02 | Exact structural clones, 3+ copies / 2 copies |
| DRIFT-03 | Near-duplicate shingle clones (Jaccard ≥ 0.80) |
| DRIFT-04 | Semantic near-duplicates (structure + signature) |
| DRIFT-05 | Same helper name, re-implemented in several files |
| DRIFT-06 | Dead export: 0 cross-file references, 0 internal calls |
| DRIFT-07 | Exported, but only called inside its own file |
| DRIFT-08 | Trivial pass-through wrapper |
| DRIFT-11 / 12 | New function / file write before any repo search |
| DRIFT-13 | Generic `utils` / `helpers` file created instead of reusing |

Scoring is configurable in a JSON config file (`--config`): weights, caps, and grade thresholds. Caps are shown in the report, never hidden.

## Benchmark

Measured, not invented. See [docs/benchmark.md](docs/benchmark.md) for the full table, the exact commands, and the repo versions. In short, on 2026-11-29:

| Repo | Score | Files | Functions | Clones | Dead | Time |
|---|---|---|---|---|---|---|
| sindresorhus/is | 100 (A) | 5 | 109 | 0 | 0 | 0.86s |
| sindresorhus/camelcase | 100 (A) | 3 | 47 | 0 | 0 | 0.54s |
| sindresorhus/escape-string-regexp | 100 (A) | 3 | 1 | 0 | 0 | 0.46s |
| sindresorhus/strip-ansi | 100 (A) | 3 | 1 | 0 | 0 | 0.47s |
| sindresorhus/chalk | 100 (A) | 13 | 59 | 0 | 0 | 0.56s |

Re-measured 2026-11-29 on the same commits as the first benchmark. The earlier chalk 62 and the 92s were placeholder noise: all 27 of chalk's semantic pairs were `callback` vs `callback` (the parser's own label for inline lambdas), and the two 92s were a single DRIFT-05 each for the same placeholder name. Those are fixed by a general rule — placeholder names are not real names — not by touching the scores.

The harder suite is in [docs/benchmark-hard.md](docs/benchmark-hard.md). It was built because all five repos above tie at 100 and that score cannot separate the top. On synthetic cases with ground truth (renamed clones, restructured clones, dead exports that look live, a clean control, a blind-write transcript) it finds 7/7 expected findings with 0 false positives, after a general fix to candidate generation (LSH ∪ inverted index, all-pairs below 250 functions) and a sequence gate for semantic pairs (Jaccard-4 ≥ 0.30). On the six pre-registered large repos, measured 2026-12-09: lodash 26, express 0, axios 0, fastapi 0, requests 4, TypeScript 0 (first 10,000 files under the default limit) — a 74-point lead over lodash, the next-best. The first TypeScript run crashed the tool (an import with no module specifier in a test fixture); that bug is fixed in this version and the 0 is measured with the fixed version — see `docs/benchmark-hard.md`. On one larger real codebase actually measured, the SGB gold system, DriftClean `src/` (100) leads it by 100 points (`src/` 0 on 2026-12-09, whole repo 0), driven by real exact test-helper clones and dead exports — but that is the author's own agent-built project, not a benchmark leader.

## Honest limits

- Static analysis only. Dynamic access (`obj[name]`, `getattr`, plugin loaders) is invisible. Dead-export findings carry that caveat.
- Semantic similarity is a structural heuristic, not a neural embedding. It is loose on small regular functions: a manual all-pairs check on chalk finds 797 pairs at ≥ 0.82 (for example a benchmark harness vs a style factory at 0.83). Since the hard-benchmark fix, a semantic pair also needs Jaccard-4 ≥ 0.30 — in clean repos those pairs share almost no token sequence — so a high score now means "no pair passed the sequence gate", not "no two functions share a shape". A clone that reorders *everything* is still missed.
- Transcript analysis only recognises the tools and formats it knows. A search in an unrecognised tool counts as no search.
- Large-repo runs are capped by the default `maxFiles: 10_000` limit: whole-repo TypeScript was measured on the first 10,000 files of 69,666 on disk (every rule already at its cap, so the 0 cannot rise by scanning more under these rules). The 600-function scale test is synthetic (see `tests/clones.test.ts`).

## Development

```bash
npm install
npm test        # 39 tests, build + node --test
npm run lint    # tsc --noEmit
```

Requires Node.js 20+ (tests verified on Node 20.19 and 24.22).
