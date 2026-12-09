# Hard fixtures — ground truth (written BEFORE measuring)

Each case is a separate directory so it can be run on its own:
`node dist/src/cli.js fixtures/hard/<case> --json`.
H7 is a transcript case: run it via `analyze()` with
`transcriptFiles: ["fixtures/hard/h7-transcript-blind-write/session.jsonl"]`
and `includeTranscripts: true` (see `tests/hard-benchmark.test.ts`).

## Ground truth (expected findings, pre-registered)

| Case | Expected | Rationale |
|---|---|---|
| H1 renamed-clone-ts | DRIFT-02 ×1 (pairwise exact clone) | Identifiers are normalised by the parser, so a pure rename is the same token stream. Score should be 100 − 12 = 88. |
| H2 restructured-clone-ts | DRIFT-04 ×1 (semantic pair); DRIFT-03 also counts as a hit | Same job, statements reordered, branches swapped with negated conditions, for-loop rewritten as while. Token sequences mostly survive, so Jaccard-4 should be 0.30–0.80 and semantic ≥0.82. |
| H3 duplicate-helper-name-ts | DRIFT-05 ×1 | Same real name `formatPrice` + same signature in 2 files, different bodies. Name-only rule; the bodies must not also be clones. |
| H4 dead-looks-live-ts | DRIFT-06 ×2 (`orphanString`, `orphanComment`); `DeadType` must NOT be flagged | The two dead exports are mentioned only inside a string literal and a comment — strings/comments never rescue an export. The type-only export is guarded (DRIFT-10). `liveExport` is really called. |
| H5 python-clones | DRIFT-02 ×1 (`compute_total` vs `calculate_sum`) and DRIFT-04 ×1 (`total_invoice` vs either of the other two; DRIFT-03 also counts) | Renamed Python clone is exact; the restructured one reorders work and swaps in a while-loop. `use.py` runs its calls under `if __name__ == "__main__":`, so it is a script with no export surface (no DRIFT-07 noise from module-level constants). |
| H6 clean-control-ts | Score 100, 0 penalty findings | Three distinct jobs (date parsing, money formatting, email validation). A tool that flags these as clones is over-reporting. |
| H7 transcript-blind-write | DRIFT-11 ×1; 1 blind write of 2 total (50%); 1 blind new function of 2 total (50%) | First Write defines a new function before any Grep; the Grep comes after, the later Edit is not blind. |

## How recall is counted

Recall per case = expected findings found / expected findings. For H2/H5
a DRIFT-03 finding for the same pair counts as a hit (it is the same job
found, by a stronger rule). Extra findings beyond the expected ones are
reported as false positives in `docs/benchmark-hard.md`, not hidden.
