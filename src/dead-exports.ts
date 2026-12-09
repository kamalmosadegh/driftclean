import type { AnalyzerConfig, FileAnalysis, Finding, SafeDelete } from "./types.js";
import { RULE_META } from "./config.js";
import * as path from "node:path";

export interface DeadExportResult {
  findings: Finding[];
  metrics: Record<string, number>;
  /** Every dead export, with the evidence a human needs to delete it safely. */
  dead: SafeDelete[];
  internalOnlyCount: number;
  typeExportsFiltered: number;
}

/**
 * Dead-code detection from a real reference / call graph — equal weight to
 * clone detection, same AST quality.
 *
 * For each exported symbol we ask, from AST data only:
 *  - is it imported (named / default / namespace / re-export / dynamic import) by another file?
 *  - is it referenced (called, JSX tag, `ns.name`, attribute) in another file?
 *  - is it called inside its own file (other than its own declaration)?
 *
 * Comments and string literals are never references: the parsers only yield
 * identifiers that appear as AST nodes. A name that appears only in a
 * comment or a string is therefore still dead — and a name that appears
 * only in a string that is *executed* (dynamic access `obj[name]`) is
 * honestly reported as a caveat, not silently counted as alive.
 *
 * Known false negatives (documented in the report limitations, not hidden):
 *  - dynamic / reflective access: `obj[name]()`, `getattr(mod, name)`, plugin loaders
 *  - exports consumed only by external packages / a public API surface
 *  - string-configured entry points outside the entrypoint guard list
 */
export function detectDeadExports(files: FileAnalysis[], cfg: AnalyzerConfig): DeadExportResult {
  const findings: Finding[] = [];
  const dead: SafeDelete[] = [];
  let entryFiltered = 0, barrelFiltered = 0, trulyDead = 0, internalOnly = 0, typeFiltered = 0;

  // Index: file -> referenced names in that file; file -> imports
  const refsByFile = new Map<string, Set<string>>();
  const importsByFile = new Map<string, FileAnalysis["imports"]>();
  for (const f of files) {
    refsByFile.set(f.file, new Set(f.referencedNames));
    importsByFile.set(f.file, f.imports);
  }
  // How many *other* files import a given symbol (by imported name)?
  const importerCount = new Map<string, number>();
  for (const f of files) {
    for (const imp of f.imports) {
      if (imp.kind === "namespace") continue;
      importerCount.set(imp.importedName, (importerCount.get(imp.importedName) ?? 0) + 1);
    }
  }

  const isEntrypointFile = (file: string): boolean => {
    const base = path.basename(file).replace(/\.[^.]+$/, "");
    return cfg.entrypointBasenames.includes(base) || /(?:^|\/)(?:sst|next|vite|vitest|jest|playwright|tailwind|postcss|eslint)\.config\./.test(file);
  };

  for (const f of files) {
    if (f.isTest) continue;
    const selfRefs = refsByFile.get(f.file) ?? new Set();
    for (const exp of f.exports) {
      if (exp.name === "*") { barrelFiltered++; continue; }
      // Type-only exports (interface / type alias) are erased at runtime.
      // They cannot be "dead code" in the runtime sense: a type is live
      // if any live type references it, and the call graph cannot see
      // that — it sees only values. Deleting one breaks every type that
      // mentions it, including types in its own file. So types are
      // guarded, like entrypoints, not flagged. This is why Severity,
      // Plane, CloneResult, CacheStore and friends are not dead exports:
      // they are the public type surface, used in type positions.
      if (exp.kind === "type") { typeFiltered++; continue; }
      if (isEntrypointFile(f.file) || cfg.conventionExports.includes(exp.name)) { entryFiltered++; continue; }

      // Cross-file references: another file's AST references, or imports it.
      let crossFileRefs = 0;
      let crossFileImporters = 0;
      for (const other of files) {
        if (other.file === f.file) continue;
        if ((refsByFile.get(other.file) ?? new Set()).has(exp.name)) crossFileRefs++;
        if ((importsByFile.get(other.file) ?? []).some((i) => i.importedName === exp.name)) crossFileImporters++;
      }
      const internalCalls = selfRefs.has(exp.name) ? 1 : 0;

      if (crossFileRefs === 0 && crossFileImporters === 0 && internalCalls === 0) {
        trulyDead++;
        const whySafe = [
          "0 cross-file AST references (calls, JSX tags, namespace members)",
          "0 files import it by name",
          "0 calls inside its own file",
          "not an entrypoint / framework-convention export",
        ];
        const caveats = [
          "Dynamic access (obj[name], getattr, plugin loaders) is invisible to a static graph — grep for the name as a string before deleting.",
          "If this is a public API surface consumed outside this repo, it is dead *here* but alive for consumers.",
        ];
        const confidence: SafeDelete["confidence"] =
          f.language === "py" ? "medium" : "high"; // Python is more dynamic; be honest about it
        dead.push({ symbol: exp.name, file: f.file, confidence, whySafe, caveats });
        findings.push({
          ruleId: "DRIFT-06", plane: "dead-code", severity: RULE_META["DRIFT-06"].severity, file: f.file,
          detail: `Exported symbol "${exp.name}" in ${f.file} has 0 cross-file references and 0 internal calls`,
          evidence: `export ${exp.name} (0 callers)`,
        });
      } else if (crossFileRefs === 0 && crossFileImporters === 0 && internalCalls > 0) {
        internalOnly++;
        findings.push({
          ruleId: "DRIFT-07", plane: "dead-code", severity: RULE_META["DRIFT-07"].severity, file: f.file,
          detail: `Symbol "${exp.name}" in ${f.file} is exported but only called internally`,
          evidence: `export ${exp.name} (internal-only)`,
        });
      }
    }
    barrelFiltered += f.exports.filter((e) => e.kind === "reexport").length;
  }

  if (entryFiltered > 0 || barrelFiltered > 0 || typeFiltered > 0) {
    findings.push({
      ruleId: "DRIFT-10", plane: "guard", severity: "INFO", file: "codebase-guard",
      detail: `${entryFiltered} entrypoint/framework convention exports, ${barrelFiltered} barrel re-exports and ${typeFiltered} type-only exports excluded from dead-export checks`,
      evidence: `${entryFiltered} entry exports + ${barrelFiltered} barrels + ${typeFiltered} types filtered`,
    });
  }

  return {
    findings,
    metrics: { trulyDeadExportsCount: trulyDead, internalOnlyExportsCount: internalOnly, entryAndConventionExportsFiltered: entryFiltered, barrelReexportsFiltered: barrelFiltered, typeExportsFiltered: typeFiltered },
    dead,
    internalOnlyCount: internalOnly,
    typeExportsFiltered: typeFiltered,
  };
}
