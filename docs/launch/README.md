# Launch pack — how to record and publish

This pack has two parts, and they go out together: the video and the
benchmark post. Both use only measured numbers. Nothing here is invented.

## Files

- `video-script.md` — 30-second English script + shot-by-shot storyboard.
- `post.md` — LinkedIn post, X post, and an optional X thread, all in English.

## Before you record: check the numbers

1. Re-run the demo and the benchmark. Do not trust the numbers from memory.
   ```bash
   npm test
   node dist/src/cli.js --demo --json
   ```
   Then re-run the five repos in `docs/benchmark.md` with the exact
   commands listed there.
2. If any number changed, update `docs/benchmark.md`, `post.md`, and
   `video-script.md` together. All three must match.
3. The projected score (demo: 5 → 69) is a projection. Always label it
   as projected, on screen and in the post.

## How to record the video

Use a real screen recording of the real CLI and the real HTML report.
Do not use slides or mockups for the demo part.

1. Open a clean terminal. Dark background, font size 16 or larger.
   The Drift Score must be readable on a phone screen.
2. Run the demo once before recording, so it is warm and fast:
   ```bash
   npx driftclean --demo
   ```
3. Generate the HTML report you will show on screen:
   ```bash
   node dist/src/cli.js --demo --html /tmp/driftclean-demo.html --badge /tmp/driftclean-badge.svg --fix-plan
   ```
4. Record in this order, following `video-script.md`:
   - Hook (0:00–0:03): the three near-identical helper files side by side.
   - One command (0:03–0:09): type `npx driftclean .`, run it.
   - Score reveal (0:09–0:17): the 5/100 score, then the top findings.
   - Safe-fix moment (0:17–0:25): the fix plan, then the HTML report
     with before → after (5 → 69, labelled projected).
   - CTA (0:25–0:30): `npx driftclean .` and the privacy line.
5. Record the voiceover in English, casual and friendly. Short sentences.
   Plain, warm, developer-to-developer. No jokes, no puns, no sarcasm.
6. Export captions. The video must work with the sound off.
7. Keep the privacy line visible throughout, in small text at the bottom:
   "Local-only · No code leaves your machine · No API key".

## How to publish the post with the video

1. Attach the video to the LinkedIn post first. LinkedIn plays native
   video in the feed. Do not link out to the video as the first line.
2. Paste the LinkedIn draft from `post.md` as the post text. Keep the
   benchmark table as it is. Do not shorten it to a single number.
3. Post the X version separately, with the same video attached. If you
   use the thread, post part 1 with the video and the rest as replies.
4. Reply to the first comment on each post with the reproduce commands,
   so people can check the numbers themselves.
5. If someone questions a number, point them to `docs/benchmark.md`.
   It lists the repo, the commit, the date, and the exact command.

## Publishing checklist

- [ ] Numbers in the video, the post, and `docs/benchmark.md` all match.
- [ ] "Projected" is labelled wherever 5 → 69 appears.
- [ ] Captions are exported and checked.
- [ ] The chalk note is in the post (27 semantic pairs, mostly intentional).
- [ ] No number appears that is not in `docs/benchmark.md` or the demo JSON.
