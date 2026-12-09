# DriftClean — launch post (LinkedIn + X)

Tone: casual and friendly. Plain, warm, developer-to-developer English.
Short sentences. Confident and helpful. No jokes, no puns, no sarcasm.

Every number below is measured: small repos on 2026-11-29, large repos on
2026-12-09. Sources: `docs/benchmark.md`, `docs/benchmark-hard.md`
and the demo run (`npx driftclean --demo`). If you re-run the benchmark,
update the numbers first. Do not round the numbers up.

Scored 2026-12-09 with the linkedin-viral-post skill
(`scripts/check_post.py`): **32/33** — mechanical 13/13, manual 19/20
(rule 30, trending-flywheel fit, deliberately left open: it is genuinely
uncertain whether strangers will share it). Honest, strict virality
**8/10 — passes the gate** (not 9: the flywheel case is plausible but
unproven, unlike the 33/33 TokenSlim post). The original report-style
draft scored 7/33 mechanical 7/13 and was rewritten to the skill's shape.
Visual: the 30s motion video `docs/launch/driftclean-launch-30s.mp4`
(three copies → 5/100 → fix plan → 5 → 69; chaos → order, red → green).
Publish window: 17:00–20:00 Tehran. Kamal replies to comments in the
first hour. DO NOT publish without Kamal's approval of the exact text.

## LinkedIn post

How much of your codebase did your AI agent write twice?

I ran a small local tool over a demo repo my agent built.
Three files. One helper, copied three times under three different names.
No reviewer flagged it — the copies don't look alike at first glance.

It scores 5 out of 100.

That number is not a guess. The tool counts real clones and real dead exports: 1 clone across 3 files, 8 exports nobody calls, and half the agent's writes happened before it searched anything.

It doesn't count lines. It doesn't grep for TODOs.

One score for everything your agent left behind.

Left: the demo at 5. Right: the same repo after the fix plan — 5 → 69, projected, not measured yet. In the video, red is the drift and green is after the fix. The plan is one merge and six safe deletes, and nothing is applied until you review it.

Then I ran the same command on repos you know.

lodash: 26. express: 0 — 37 exact clone groups across files. axios: 0 — 303 similar-function pairs. fastapi: 0 — 279 dead exports. requests: 4. TypeScript: 0, on the first 10,000 files.

My own source scores 100. That is a 74-point lead over lodash, the next-best large repo.

These are real runs on real repos, not illustrations — same version, same command, commits recorded in the repo. The small clean ones all tie at 100, so that score can't separate the top; the big ones separate clearly.

The honest limit: 100 means no pair passed the sequence gate, not zero similar functions. And the first run had chalk at 62 — that was my parser naming every inline lambda "callback". I fixed the rule instead of hiding the result, and re-measured everything on the same commits.

Once you see agent work as drift you can measure, you stop arguing about whether the agent helps and start asking where it drifted. The tool is local-only. One command: npx driftclean . No API key. Nothing leaves your machine.

Run it on your repo — what score did you get?

## First comment (post this right after publishing)

Repo + full benchmark — every number above, with commits and the exact commands: https://github.com/kamalmosadegh/driftclean

The 30s video is attached to this post: three copies of one helper, a 5/100 score, one merge + six safe deletes, 5 → 69 (projected).

#DriftClean #CodeQuality #AIAgents #TypeScript #Python

## X post (short version)

Your AI agent wrote the same helper three times — under three different names. Demo repo: 5/100. lodash: 26. express: 0. axios: 0. TypeScript: 0. My source: 100. One command: npx driftclean . Local-only, no API key. What does your repo score?

## X thread (optional, if you want more room)

1/ Your AI agent wrote the same helper three times — under three different names. One demo repo scores 5/100.

2/ `npx driftclean .` — local-only, no API key. One score for everything your agent left behind.

3/ The demo: 1 clone across 3 files, 8 dead exports, 50% blind writes. Fix plan projects 5 → 69.

4/ On bigger repos it separates clearly: lodash 26, express 0, axios 0, fastapi 0, requests 4, TypeScript 0 (first 10,000 files). My source: 100.

5/ `--fix` applies only high-confidence deletes, on a fresh git branch. You review it first. What does your repo score?

## Honest limits (kept in the post, not hidden)

- The five small repos all tie at 100 — that score cannot tell you who is best.
- TypeScript was measured on the first 10,000 files under the default limit (69,666 on disk); every rule was already at its cap.
- The first TypeScript run crashed the tool — an import with no module specifier in a test fixture — and that bug is fixed in this version; the 0 above is measured with the fixed version.
- 100 means no pair passed the sequence gate (Jaccard-4 ≥ 0.30), not zero similar functions.
- 5 → 69 is a projection, not a measurement.
