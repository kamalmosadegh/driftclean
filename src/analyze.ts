import * as fs from "node:fs/promises";
import * as path from "node:path";
import { loadConfig, RULE_META } from "./config.js";
import { collectFiles, readFileCapped, SOURCE_EXTENSIONS } from "./traversal.js";
import { parseJsFile } from "./parser-js.js";
import { parsePyFile } from "./parser-py.js";
import { detectClones } from "./clones.js";
import { detectDeadExports } from "./dead-exports.js";
import { analyzeTranscripts } from "./transcripts.js";
import { computeScore } from "./scoring.js";
import { buildFixPlan } from "./fixplan.js";
import { hashContent, loadCache, saveCache } from "./cache.js";
import type { AnalyzerConfig, FileAnalysis, Finding, Report } from "./types.js";
import { VERSION } from "./index.js";

const LIMITATIONS = [
  "Static analysis only: dynamic/reflective access (obj[name], getattr, plugin loaders) is invisible — see DRIFT-06 caveats.",
  "Semantic similarity (DRIFT-04) is a structural heuristic (token bag + AST-kind histogram + signature), not a neural embedding.",
  "Transcript analysis only sees the tools/formats it recognises; a search in an unrecognised tool is counted as no search.",
  "No code leaves the machine: parsing is local, no API key, no network.",
];

export async function analyze(targets: string[], overrides: Partial<AnalyzerConfig> = {}): Promise<Report> {
  const cfg = loadConfig(overrides);
  const { files, skipped } = await collectFiles(targets, {
    maxFileBytes: cfg.maxFileBytes, maxTotalBytes: cfg.maxTotalBytes, maxFiles: cfg.maxFiles, extensions: SOURCE_EXTENSIONS,
  });

  // Incremental cache (opt-in): hash -> stored analysis.
  let cacheHits = 0, cacheMisses = 0;
  const cacheDir = cfg.incremental ? path.join(path.resolve(targets[0] ?? "."), cfg.cacheDir) : "";
  const store = cfg.incremental ? await loadCache(cacheDir) : { version: "driftclean-cache-v1", entries: {} as Record<string, { hash: string; analysis: FileAnalysis }> };
  let cacheDirty = false;

  const analyses: FileAnalysis[] = [];
  for (const f of files) {
    const content = await readFileCapped(f.abs, cfg.maxFileBytes).catch((e: Error) => {
      skipped.push({ file: f.rel, reason: e.message }); return "";
    });
    if (!content) continue;
    const hash = hashContent(content);
    const cached = cfg.incremental ? store.entries[f.rel] : undefined;
    if (cached && cached.hash === hash) { cacheHits++; analyses.push(cached.analysis); continue; }
    cacheMisses++;
    let analysis: FileAnalysis;
    try {
      analysis = f.rel.endsWith(".py") ? await parsePyFile(f.abs, cfg.pythonTimeoutMs, f.rel) : parseJsFile(f.rel, content);
    } catch (e) {
      analysis = { file: f.rel, language: f.rel.endsWith(".py") ? "py" : "js", isTest: false, functions: [], exports: [], imports: [], referencedNames: [], namespaceBindings: [], parseError: String(e) };
    }
    analyses.push(analysis);
    if (cfg.incremental) { store.entries[f.rel] = { hash, analysis }; cacheDirty = true; }
  }
  if (cfg.incremental && cacheDirty) await saveCache(cacheDir, store);

  const allFunctions = analyses.flatMap((a) => a.functions);
  const cloneResult = detectClones(allFunctions, cfg);
  const deadResult = detectDeadExports(analyses, cfg);

  const findings: Finding[] = [...cloneResult.findings, ...deadResult.findings];
  const metrics: Record<string, number> = { ...cloneResult.metrics, ...deadResult.metrics, candidatePairsChecked: cloneResult.metrics.candidatePairsChecked ?? 0 };

  // Transcripts
  let transcriptStats = { sessionsScanned: 0, totalWriteOrPatchCalls: 0, writeBeforeRepoSearch: 0, writeBeforeRepoSearchPct: 0, newHelperDefsInPatches: 0, newHelperDefsWithoutSearch: 0, newHelperDefsWithoutSearchPct: 0, genericUtilFilesCreated: 0, findings: [] as Finding[], timeline: [] as Report["timeline"], headlines: [] as string[] };
  if (cfg.includeTranscripts) {
    const home = process.env.HOME ?? "";
    const defaultFiles: string[] = [];
    // Default transcript locations are only scanned when --with-transcripts is passed.
    for (const dir of [path.join(home, ".claude", "projects"), path.join(home, ".codex", "sessions")]) {
      try {
        const walk = async (d: string): Promise<void> => {
          for (const e of await fs.readdir(d, { withFileTypes: true })) {
            const p = path.join(d, e.name);
            if (e.isDirectory()) await walk(p); else if (e.name.endsWith(".jsonl")) defaultFiles.push(p);
          }
        };
        await walk(dir);
      } catch { /* absent — fine */ }
    }
    const tFiles = cfg.transcriptFiles ?? defaultFiles;
    transcriptStats = analyzeTranscripts(tFiles);
    findings.push(...transcriptStats.findings);
    Object.assign(metrics, {
      totalWriteOrPatchCalls: transcriptStats.totalWriteOrPatchCalls,
      writeBeforeRepoSearch: transcriptStats.writeBeforeRepoSearch,
      writeBeforeRepoSearchPct: transcriptStats.writeBeforeRepoSearchPct,
      newHelperDefsInPatches: transcriptStats.newHelperDefsInPatches,
      newHelperDefsWithoutSearch: transcriptStats.newHelperDefsWithoutSearch,
      newHelperDefsWithoutSearchPct: transcriptStats.newHelperDefsWithoutSearchPct,
      genericUtilFilesCreated: transcriptStats.genericUtilFilesCreated,
    });
  }

  const { score, grade, breakdown } = computeScore(findings, cfg);
  const severityCounts: Report["severityCounts"] = { CRITICAL: 0, HIGH: 0, MEDIUM: 0, LOW: 0, INFO: 0 };
  const ruleCounts: Record<string, number> = {};
  for (const f of findings) { ruleCounts[f.ruleId] = (ruleCounts[f.ruleId] ?? 0) + 1; severityCounts[f.severity]++; }

  const canonicalHelpers = analyses.flatMap((a) => a.functions.filter((fn) => fn.isExported && !a.isTest).map((fn) => ({ name: fn.name, params: fn.params.join(", "), file: fn.file }))).slice(0, 60);
  if (canonicalHelpers.length) {
    findings.push({ ruleId: "DRIFT-15", plane: "guard", severity: "INFO", file: "helper-registry", detail: `${canonicalHelpers.length} exported helper signatures indexed for reuse`, evidence: `${canonicalHelpers.length} canonical helpers` });
  }

  const fixPlan = buildFixPlan(cloneResult.groups, analyses, cfg);

  return {
    tool: "driftclean", version: VERSION,
    filesScanned: files.length, filesSkipped: skipped,
    nonTrivialFunctions: allFunctions.filter((f) => f.tokenCount >= cfg.minTokens).length,
    sessionsScanned: transcriptStats.sessionsScanned,
    driftScore: score, score, grade,
    severityCounts, ruleCounts, scoring: breakdown,
    metrics, canonicalHelpers, findings, fixPlan,
    timeline: transcriptStats.timeline,
    cache: { hits: cacheHits, misses: cacheMisses },
    limitations: [...LIMITATIONS, ...(transcriptStats.headlines.length ? [`Agent habits: ${transcriptStats.headlines[0]}`] : [])],
  };
}

export { RULE_META };
