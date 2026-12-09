import type { FileAnalysis, FixPlan, FunctionInfo, MergeCandidate, SafeDelete } from "./types.js";
import { detectDeadExports } from "./dead-exports.js";
import type { AnalyzerConfig } from "./types.js";

/**
 * The safe fix plan — a proposal, never an edit.
 *  - Merges: for each clone group, pick a canonical home. The file that
 *    already imports the most, or is imported by the most files, wins;
 *    ties break to the shortest path, then alphabetically (deterministic).
 *    The plan lists what to deduplicate and roughly how many lines it saves.
 *  - Safe deletes: only DRIFT-06 dead exports, with confidence + evidence.
 *    "high" = JS/TS, 0 cross-file refs, 0 imports, 0 internal calls, not an
 *    entrypoint. "medium" = same, but Python (more dynamic) — review first.
 * Nothing here touches the filesystem; --fix applies only high-confidence
 * deletes, on a fresh git branch, and leaves the diff uncommitted for review.
 */
export function buildFixPlan(
  groups: FunctionInfo[][],
  files: FileAnalysis[],
  cfg: AnalyzerConfig,
): FixPlan {
  const merges: MergeCandidate[] = [];
  const importerCount = new Map<string, number>();
  // Second layer of defence (the real fix is in the parsers, which must
  // never emit an import with a non-string module): an import entry with
  // no module is skipped here, so one malformed entry can never crash
  // the whole run again — the TypeScript whole-repo run died exactly
  // this way, on `i.module.includes(...)` below, before this guard.
  for (const f of files) for (const imp of f.imports) {
    if (typeof imp.module !== "string") continue;
    importerCount.set(imp.module, (importerCount.get(imp.module) ?? 0) + 1);
  }

  const seenGroups = new Set<string>();
  for (const group of groups) {
    const key = group.map((g) => `${g.file}:${g.name}`).sort().join("|");
    if (seenGroups.has(key) || group.length < 2) continue;
    seenGroups.add(key);
    const distinctFiles = [...new Set(group.map((g) => g.file))];
    if (distinctFiles.length < 2) continue;
    // Canonical = the file most referenced by others, then shortest path, then alpha.
    const ranked = [...distinctFiles].sort((a, b) => {
      const ia = files.filter((f) => f.imports.some((i) => typeof i.module === "string" && i.module.includes(a))).length;
      const ib = files.filter((f) => f.imports.some((i) => typeof i.module === "string" && i.module.includes(b))).length;
      if (ib !== ia) return ib - ia;
      if (a.length !== b.length) return a.length - b.length;
      return a.localeCompare(b);
    });
    const canonicalFile = ranked[0];
    const canonical = group.find((g) => g.file === canonicalFile) ?? group[0];
    const lines = group.reduce((sum, g) => sum + Math.max(1, Math.round((g.end - g.start) / 40)), 0);
    merges.push({
      cloneGroup: group.map((g) => `${g.name} (${g.file})`),
      canonicalFile,
      canonicalName: canonical.name,
      whyCanonical: `Most-imported / shortest canonical home among ${distinctFiles.length} files; import it from here instead of copying it.`,
      filesToDeduplicate: distinctFiles.filter((f) => f !== canonicalFile),
      estimatedLinesSaved: Math.max(0, lines - Math.max(1, Math.round((canonical.end - canonical.start) / 40))),
    });
  }

  const dead = detectDeadExports(files, cfg);
  // A clone-group member is handled by its merge, never by a delete:
  // the canonical copy must survive, and the other copies are removed
  // as part of the merge, not as independent deletes.
  const cloneMembers = new Set<string>();
  for (const group of groups) for (const g of group) cloneMembers.add(`${g.file}:${g.name}`);
  const safeDeletes: SafeDelete[] = dead.dead.filter((d) => !cloneMembers.has(`${d.file}:${d.symbol}`));

  return {
    merges,
    safeDeletes,
    reviewNotes: [
      "This is a plan, not an edit. Review every item before applying it.",
      "Merges are proposals: move the canonical copy once, import it everywhere else, then delete the copies and run your tests.",
      "Deletes are ordered high-confidence first. Re-check the caveats (dynamic access, public API) before deleting a medium-confidence item.",
      "Run your test suite after applying — DriftClean never runs it for you.",
    ],
  };
}
