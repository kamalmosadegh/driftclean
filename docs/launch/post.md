# DriftClean — launch post (LinkedIn + X)

Tone: casual and friendly. Plain, warm, developer-to-developer English.
Short sentences. Confident and helpful. No jokes, no puns, no sarcasm.

Every number below is measured on 2026-11-29, and the large-repo numbers
on 2026-12-09. Sources: `docs/benchmark.md`, `docs/benchmark-hard.md`
and the demo run (`node dist/src/cli.js --demo --json`). If you re-run the
benchmark, update the table first. Do not round the numbers up.

## LinkedIn post

I built a small tool for a problem I kept running into.

Coding agents are fast. They also copy helpers instead of reusing them,
leave exports nobody calls, and sometimes write before they search.

DriftClean measures that drift in one score. It is local-only. No code
leaves your machine. No API key. One command:

```
npx driftclean .
```

I ran it on five well-known open-source repos. Here is what it found:

| Repo | Drift Score | Files | Functions | Clone groups | Dead exports | Time |
|---|---|---|---|---|---|---|
| sindresorhus/is | 100 (A) | 5 | 109 | 0 | 0 | 0.86s |
| sindresorhus/camelcase | 100 (A) | 3 | 47 | 0 | 0 | 0.54s |
| sindresorhus/escape-string-regexp | 100 (A) | 3 | 1 | 0 | 0 | 0.46s |
| sindresorhus/strip-ansi | 100 (A) | 3 | 1 | 0 | 0 | 0.47s |
| sindresorhus/chalk | 100 (A) | 13 | 59 | 0 | 0 | 0.56s |

A note on those numbers: the first run had chalk at 62 and the other
two at 92. That turned out to be the parser's own doing — every one of
chalk's 27 semantic pairs was `callback` vs `callback`, the label the
parser gives inline lambdas, not real helper names. I fixed the rule
instead of hiding the result, and re-measured everything on the same
commits. The full story, including the limits that remain, is in
`docs/benchmark.md`.

Then I ran it on bigger, messier repos — the same version, the same
command, commits recorded in `docs/benchmark-hard.md`:

| Repo | Drift Score | Files | Functions |
|---|---|---|---|
| DriftClean's own source | 100 (A) | 21 | 73 |
| lodash | 26 (F) | 27 | 2,966 |
| express | 0 (F) | 142 | 1,841 |
| axios | 0 (F) | 283 | 2,894 |
| fastapi | 0 (F) | 1,237 | 2,140 |
| requests | 4 (F) | 37 | 294 |
| microsoft/TypeScript | 0 (F) | 10,000* | 11,420 |

That is a 74-point lead over the next-best large repo. The reasons are
in the report: express has 37 exact clone groups across files, axios
has 303 similar-function pairs, fastapi has 279 dead exports.
\*TypeScript scanned the first 10,000 files under the default limit
(69,666 on disk); every rule was already at its cap. One honest note:
the first TypeScript run crashed the tool — an import with no module
specifier in a test fixture — and that bug is fixed in this version
(root cause and fix in `docs/benchmark-hard.md`); the 0 above is
measured with the fixed version.

The demo repo tells the other side of the story. It scores 5/100:
one clone across three files, eight dead exports, and half the agent's
writes happened before it searched. The fix plan projects 5 → 69.
That is a projection, not a measurement.

I also built a harder test for it, with ground truth written down
before measuring: renamed clones, restructured clones, dead exports
that only look live, and a clean control repo. It finds 7 out of 7
expected findings, with no false positives. The tool scores 100 on
its own source code. One honest limit: the five repos above are all
small and clean, so they all tie at 100 — that score cannot tell you
who is best. The full hard benchmark, including what was not measured,
is in `docs/benchmark-hard.md`.

What you get with it:

- A Drift Score you can recompute by hand. The breakdown is in the report.
- Clone detection and dead-code detection, both AST-based, both first-class.
- A safe fix plan. Merge candidates and safe deletes, with evidence.
- `--fix` applies only high-confidence deletes, on a fresh git branch.
  Nothing is committed for you. You review it first.

Try it on your repo. It takes under ten seconds.

Reproduce the benchmark:

```bash
git clone --depth 1 https://github.com/sindresorhus/is.git
git clone --depth 1 https://github.com/sindresorhus/camelcase.git
git clone --depth 1 https://github.com/sindresorhus/escape-string-regexp.git
git clone --depth 1 https://github.com/sindresorhus/strip-ansi.git
git clone --depth 1 https://github.com/sindresorhus/chalk.git
npx driftclean <repo> --json
```

#DriftClean #CodeQuality #AI #TypeScript #Python

## X post (short version)

DriftClean: one command shows how your coding agent drifts your codebase.

`npx driftclean .`

Measured on 5 open-source repos: is 100, camelcase 100, escape-string-regexp 100, strip-ansi 100, chalk 100. Local-only, no API key. Fix plan included.

Full table + reproduce commands in the LinkedIn post. #DriftClean

## X thread (optional, if you want more room)

1/ Coding agents are fast. They also copy helpers, leave dead exports, and write before they search. I built DriftClean to measure that in one score.

2/ `npx driftclean .` — local-only, no API key, under ten seconds.

3/ Measured on 5 repos: all five score 100. The first run had chalk at 62 — that was the parser naming every inline lambda `callback`. Fixed the rule, re-measured, same commits.

4/ The demo repo scores 5/100. One clone across three files, eight dead exports, 50% blind writes. Fix plan projects 5 → 69.

5/ `--fix` applies only high-confidence deletes, on a fresh git branch. You review it first. Try it on your repo.

6/ On bigger repos it separates clearly: DriftClean's own source scores 100; lodash 26, express 0, axios 0, fastapi 0, requests 4, TypeScript 0 (first 10,000 files). The first TypeScript run crashed the tool; that bug is fixed, and the 0 is measured with the fixed version. Full table in the LinkedIn post.
