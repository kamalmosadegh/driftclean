# DriftClean — 30-second launch video

Tone: casual and friendly. Plain, warm, developer-to-developer English.
Short sentences. Confident and helpful. No jokes, no puns, no sarcasm.

All numbers below are measured, not invented.
Demo numbers: `node dist/src/cli.js --demo --json`, run 2026-11-29.
Benchmark numbers: `docs/benchmark.md`, run 2026-11-29 on shallow clones.
If you re-run the benchmark, update the numbers here first.

## Script (30 seconds, English voiceover)

**0:00–0:03 — Hook**
> Your coding agent is fast. It also copies code instead of reusing it.

**0:03–0:09 — One command**
> One command shows you where. `npx driftclean .`
> That is the whole setup. No API key. Nothing leaves your machine.

**0:09–0:17 — Drift Score reveal**
> This demo repo scores 5 out of 100.
> One clone copied across three files. Eight exports nobody calls.
> Half the agent's writes happened before it searched.

**0:17–0:25 — Safe-fix moment**
> Here is the fix plan. One merge. Six safe deletes.
> Nothing is applied yet. You review it first.
> The projected score goes from 5 to 69.

**0:25–0:30 — CTA**
> Try it on your repo. It takes under ten seconds.
> DriftClean. Local only.

## Shot-by-shot storyboard

| Time | On screen | Voiceover | Caption (on screen) |
|---|---|---|---|
| 0:00–0:03 | Terminal, cursor blinking. A repo with three near-identical helper files, side by side. | "Your coding agent is fast. It also copies code instead of reusing it." | Your agent is fast. It copies code too. |
| 0:03–0:09 | Type `npx driftclean .` in the terminal. Hit Enter. The command runs. | "One command shows you where. `npx driftclean .` That is the whole setup. No API key. Nothing leaves your machine." | `npx driftclean .` |
| 0:09–0:13 | Drift Score appears: **5/100 (F)**, large and clear. | "This demo repo scores 5 out of 100." | Drift Score: 5/100 |
| 0:13–0:17 | Top findings scroll: DRIFT-01, 3 copies across 3 files; 8 dead exports; 50% blind writes. | "One clone copied across three files. Eight exports nobody calls. Half the agent's writes happened before it searched." | 1 clone · 8 dead exports · 50% blind writes |
| 0:17–0:21 | `--fix-plan` output. Merge candidate highlighted, then the safe-delete list. | "Here is the fix plan. One merge. Six safe deletes." | Fix plan: 1 merge · 6 safe deletes |
| 0:21–0:25 | HTML report opens. Before → after: **5 → 69 (projected)**. | "Nothing is applied yet. You review it first. The projected score goes from 5 to 69." | Before → after: 5 → 69 (projected) |
| 0:25–0:30 | Terminal again. `npx driftclean .` plus the DriftClean name and the privacy line. | "Try it on your repo. It takes under ten seconds. DriftClean. Local only." | Try it: `npx driftclean .` · Local only |

## What to show, and what not to show

- Show the real terminal. Record the real CLI, not a mockup.
- Show the real HTML report from `--html`. Do not rebuild it in slides.
- Say "projected" when you show 5 → 69. It is a projection, not a measurement.
- Do not show any number that is not in `docs/benchmark.md` or the demo JSON.
- Keep the privacy line on screen for the full video, in small text at the bottom: "Local-only · No code leaves your machine · No API key".

## Recording checklist

- [ ] Terminal, dark background, font size 16 or larger, so the score is readable on a phone.
- [ ] Run `npx driftclean --demo` first, so the demo is warm and fast.
- [ ] Record in one take if you can. Cut only on silence.
- [ ] Export captions. The video must work with the sound off.
- [ ] Check every number on screen against `docs/benchmark.md` before you publish.
