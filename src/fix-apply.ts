import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { Report } from "./types.js";

/**
 * --fix: safe auto-fix, on a fresh git branch, uncommitted for review.
 * What it actually does (and only this):
 *  - refuses to run outside a git repo, or with a dirty tree (so nothing is lost)
 *  - creates branch `driftclean/fix-<yyyymmdd-hhmm>`
 *  - applies ONLY high-confidence DRIFT-06 safe deletes, by splicing the
 *    exact AST byte range of the exported function (JS/TS) — Python deletes
 *    are plan-only, because line-based splicing is riskier there
 *  - writes driftclean-fix-plan.md next to the report, leaves the diff uncommitted
 * Clone merges are NEVER auto-applied: the plan proposes a canonical home,
 * a human does the merge. That is the whole point of "safe".
 */

/**
 * Shared command runner: exec a command, capture combined output.
 * Exported (and re-exported from index.ts) because the CLI tests need
 * the same job — running the built CLI and reading its exit code and
 * output. The test file used to define its own copy (`runCli`), and
 * the two were a real DRIFT-04 semantic pair (0.89, Jaccard 0.36);
 * sharing one helper is the fix, not a rename.
 */
export function runCommand(cmd: string, args: string[], cwd: string, timeoutMs = 30000): Promise<{ ok: boolean; code: number; out: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { cwd, timeout: timeoutMs }, (err, stdout, stderr) => {
      const code = err ? (err as { code?: number }).code ?? 1 : 0;
      resolve({ ok: !err, code, out: String(stdout ?? stderr ?? "") });
    });
  });
}

const run = runCommand;

export async function applyFix(root: string, report: Report): Promise<{ branch?: string; applied: string[]; skipped: string[]; planPath: string; message: string }> {
  const planPath = path.join(root, "driftclean-fix-plan.md");
  const applied: string[] = [];
  const skipped: string[] = [];
  const git = await run("git", ["rev-parse", "--git-dir"], root);
  if (!git.ok) {
    await writePlan(planPath, report, applied, skipped, "Not a git repo — plan only, no files changed.");
    return { applied, skipped, planPath, message: "Not a git repository: wrote the fix plan only, changed no files. Run --fix inside a git repo to apply safe deletes on a branch." };
  }
  const status = await run("git", ["status", "--porcelain"], root);
  if (status.out.trim()) {
    await writePlan(planPath, report, applied, skipped, "Dirty tree — plan only, no files changed.");
    return { applied, skipped, planPath, message: "Working tree is dirty: wrote the fix plan only, changed no files. Commit or stash first, then re-run --fix." };
  }
  const branch = `driftclean/fix-${new Date().toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const checkout = await run("git", ["checkout", "-b", branch], root);
  if (!checkout.ok) {
    await writePlan(planPath, report, applied, skipped, "Could not create branch.");
    return { applied, skipped, planPath, message: `Could not create branch ${branch}: wrote the fix plan only.` };
  }

  // Group high-confidence deletes by file; splice by byte offset, descending.
  // We only have offsets for JS/TS functions in this run, so Python items are skipped with a reason.
  // Re-parse is out of scope here: the report's fix plan carries file+symbol; we
  // locate the exported function by re-reading the file and matching its AST range
  // via the analyser's own parser (imported lazily to keep this module small).
  const { parseJsFile } = await import("./parser-js.js");
  const byFile = new Map<string, string[]>();
  for (const d of report.fixPlan.safeDeletes) {
    if (d.confidence !== "high") { skipped.push(`${d.symbol} (${d.file}) — ${d.confidence} confidence, review first`); continue; }
    if (d.file.endsWith(".py")) { skipped.push(`${d.symbol} (${d.file}) — Python deletes are plan-only`); continue; }
    const list = byFile.get(d.file) ?? []; list.push(d.symbol); byFile.set(d.file, list);
  }
  for (const [file, symbols] of byFile) {
    const abs = path.join(root, file);
    let content: string;
    try { content = await fs.readFile(abs, "utf8"); } catch { skipped.push(`${symbols.join(", ")} (${file}) — unreadable`); continue; }
    const analysis = parseJsFile(file, content);
    const ranges = symbols.flatMap((s) => {
      const fn = analysis.functions.find((f) => f.name === s && f.isExported);
      return fn ? [{ s, start: fn.start, end: fn.end }] : [];
    });
    if (!ranges.length) { skipped.push(`${symbols.join(", ")} (${file}) — function range not found`); continue; }
    // Splice descending so earlier offsets stay valid; also trim one trailing newline.
    let next = content;
    for (const r of ranges.sort((a, b) => b.start - a.start)) {
      let end = r.end;
      if (next[end] === "\n") end++;
      next = next.slice(0, r.start) + next.slice(end);
      applied.push(`${r.s} (${file})`);
    }
    await fs.writeFile(abs, next, "utf8");
  }
  await writePlan(planPath, report, applied, skipped, `Branch ${branch}. Changes are uncommitted — review with git diff, run tests, then commit.`);
  return { branch, applied, skipped, planPath, message: `Branch ${branch} created. Applied ${applied.length} high-confidence safe delete(s); ${skipped.length} skipped. Changes are uncommitted — review, test, then commit.` };
}

async function writePlan(planPath: string, report: Report, applied: string[], skipped: string[], note: string): Promise<void> {
  const lines = [
    "# DriftClean fix plan", "", note, "",
    "## Merges (proposals — apply by hand)",
    ...report.fixPlan.merges.map((m) => `- Keep \`${m.canonicalName}\` in \`${m.canonicalFile}\` (${m.whyCanonical}); deduplicate: ${m.filesToDeduplicate.join(", ") || "—"}; ~${m.estimatedLinesSaved} lines saved`),
    "", "## Safe deletes",
    ...report.fixPlan.safeDeletes.map((d) => `- [${d.confidence}] \`${d.symbol}\` in \`${d.file}\` — ${d.whySafe.join("; ")}`),
    "", "## Applied by --fix", ...applied.map((a) => `- ${a}`),
    "", "## Skipped", ...skipped.map((s) => `- ${s}`),
    "", ...report.fixPlan.reviewNotes.map((n) => `- ${n}`),
  ];
  await fs.writeFile(planPath, lines.join("\n"), "utf8");
}
