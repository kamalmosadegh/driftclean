#!/usr/bin/env node
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import { analyze } from "./analyze.js";
import { RULE_META, loadConfig } from "./config.js";
import { VERSION } from "./index.js";
import { driftBadgeSvg } from "./badge.js";
import { shareDrafts } from "./share.js";
import { htmlReport } from "./html-report.js";
import { applyFix } from "./fix-apply.js";

const ANSI = { reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m", red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m", cyan: "\x1b[36m", magenta: "\x1b[35m" };
const PRIVACY = "Local-only · no code leaves this machine · no API key · zero-config";

function badge(sev: string): string {
  if (sev === "CRITICAL") return `${ANSI.red}${ANSI.bold}[CRIT]${ANSI.reset}`;
  if (sev === "HIGH") return `${ANSI.yellow}${ANSI.bold}[HIGH]${ANSI.reset}`;
  if (sev === "MEDIUM") return `${ANSI.cyan}[MED ]${ANSI.reset}`;
  if (sev === "LOW") return `${ANSI.magenta}[LOW ]${ANSI.reset}`;
  return `${ANSI.dim}[INFO]${ANSI.reset}`;
}

function help(): void {
  console.log(`${ANSI.bold}driftclean v${VERSION}${ANSI.reset} — AI-agent drift auditor
${ANSI.dim}${PRIVACY}${ANSI.reset}

USAGE
  driftclean [path...] [options]        one command: driftclean .
  driftclean --demo                     built-in demo on a small synthetic repo (before/after)

OPTIONS
  --json                 structured JSON report (stdout)
  --html <file>          write a beautiful shareable HTML report
  --badge <file>         write an SVG Drift Score badge for READMEs
  --share                print copy-paste LinkedIn + X post drafts (measured numbers only)
  --fix-plan             print the safe fix plan (merges + safe deletes, proposal only)
  --fix                  apply high-confidence safe deletes on a fresh git branch (uncommitted)
  --with-transcripts     also analyse Claude Code / Codex / generic JSONL transcripts
  --incremental          reuse the .driftclean-cache (fast re-runs)
  --timeline             print the agent-habit timeline
  --fail-on <severity>   exit 1 if findings >= severity (critical|high|medium|low)
  --threshold <0-100>    exit 1 if Drift Score is below this (CI gate)
  --config <file>        JSON config overriding weights / thresholds / caps
  --rules                list all DRIFT rules
  -h, --help             this help
  -v, --version          version
`);
}

function render(report: Awaited<ReturnType<typeof analyze>>): void {
  const m = report.metrics;
  console.log(`\n${ANSI.bold}DriftClean v${VERSION}${ANSI.reset}  ${ANSI.dim}AI-agent drift auditor${ANSI.reset}`);
  console.log(`${ANSI.dim}${PRIVACY}${ANSI.reset}`);
  console.log(`${ANSI.dim}${"─".repeat(72)}${ANSI.reset}`);
  const color = report.driftScore >= 85 ? ANSI.green : report.driftScore >= 70 ? ANSI.yellow : ANSI.red;
  console.log(`  Drift Score: ${color}${ANSI.bold}${report.driftScore}/100 (${report.grade})${ANSI.reset}   Files: ${report.filesScanned}   Functions: ${report.nonTrivialFunctions}   Sessions: ${report.sessionsScanned}`);
  console.log(`  Clones: ${ANSI.red}${ANSI.bold}${m.totalExactCloneGroups ?? 0}${ANSI.reset} groups (${m.multiFileExactCloneGroups ?? 0} ≥3×, ${m.pairwiseExactCloneGroups ?? 0} 2×) · Near: ${m.nearDuplicateShinglePairs ?? 0} · Semantic: ${m.semanticNearDuplicatePairs ?? 0}   Dead exports: ${ANSI.red}${ANSI.bold}${m.trulyDeadExportsCount ?? 0}${ANSI.reset} · Internal-only: ${m.internalOnlyExportsCount ?? 0}`);
  if (report.sessionsScanned > 0) {
    console.log(`  Agent habits: ${m.newHelperDefsWithoutSearch ?? 0}/${m.newHelperDefsInPatches ?? 0} (${m.newHelperDefsWithoutSearchPct ?? 0}%) new functions & ${m.writeBeforeRepoSearch ?? 0}/${m.totalWriteOrPatchCalls ?? 0} (${m.writeBeforeRepoSearchPct ?? 0}%) writes before any search`);
  }
  if (report.cache.hits > 0) console.log(`  Cache: ${report.cache.hits} hits, ${report.cache.misses} misses (incremental)`);
  console.log(`  Fix plan: ${report.fixPlan.merges.length} merge candidates · ${report.fixPlan.safeDeletes.length} safe deletes — see --fix-plan`);
  console.log(`${ANSI.dim}${"─".repeat(72)}${ANSI.reset}\n`);
  const top = report.findings.filter((f) => f.severity !== "INFO").slice(0, 10);
  if (!top.length) { console.log(`  ${ANSI.green}${ANSI.bold}✓ No drift detected.${ANSI.reset}\n`); return; }
  console.log(`${ANSI.bold}TOP FINDINGS${ANSI.reset}`);
  for (const f of top) {
    console.log(`  ${badge(f.severity)} ${ANSI.bold}${f.ruleId}${ANSI.reset}  ${ANSI.magenta}${f.file}${ANSI.reset}  ${ANSI.dim}[${f.evidence}]${ANSI.reset}`);
    console.log(`         ${f.detail}`);
  }
  console.log("");
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  if (args.includes("-h") || args.includes("--help")) { help(); return; }
  if (args.includes("-v") || args.includes("--version")) { console.log(VERSION); return; }
  if (args.includes("--rules")) {
    for (const [id, meta] of Object.entries(RULE_META)) console.log(`  ${badge(meta.severity)} ${ANSI.bold}${id}${ANSI.reset} (${meta.plane}) ${ANSI.dim}${meta.title}${ANSI.reset}`);
    return;
  }

  const has = (flag: string) => args.includes(flag);
  const val = (flag: string): string | undefined => {
    const i = args.indexOf(flag);
    return i !== -1 ? args[i + 1] : undefined;
  };
  const failOn = val("--fail-on");
  const threshold = val("--threshold") ? Number(val("--threshold")) : undefined;
  const configFile = val("--config");
  let overrides = {};
  if (configFile) {
    try { overrides = JSON.parse(await fs.readFile(path.resolve(configFile), "utf8")) as Record<string, unknown>; }
    catch { console.error(`Could not read config ${configFile}`); process.exit(2); }
  }

  const isDemo = has("--demo");
  const here = path.dirname(fileURLToPath(import.meta.url));
  const demoDir = path.resolve(here, "..", "..", "fixtures", "benchmark");
  const targets = args.filter((a) => !a.startsWith("-") && a !== failOn && a !== String(threshold) && a !== configFile && a !== val("--html") && a !== val("--badge"));
  const resolved = isDemo ? [demoDir] : targets.length ? targets.map((t) => path.resolve(t)) : [process.cwd()];

  const started = Date.now();
  const report = await analyze(resolved, {
    ...overrides,
    includeTranscripts: has("--with-transcripts") || isDemo,
    incremental: has("--incremental"),
    transcriptFiles: isDemo ? [path.join(demoDir, "transcripts", "session.jsonl")] : undefined,
  });
  const elapsed = ((Date.now() - started) / 1000).toFixed(1);

  if (has("--json")) { console.log(JSON.stringify(report, null, 2)); }
  else { render(report); console.log(`${ANSI.dim}Done in ${elapsed}s · ${PRIVACY}${ANSI.reset}`); }

  const htmlPath = val("--html");
  if (htmlPath) { await fs.writeFile(path.resolve(htmlPath), htmlReport(report), "utf8"); console.log(`HTML report → ${htmlPath}`); }
  const badgePath = val("--badge");
  if (badgePath) { await fs.writeFile(path.resolve(badgePath), driftBadgeSvg(report.driftScore, report.grade), "utf8"); console.log(`Badge → ${badgePath}`); }
  if (has("--share")) {
    const { linkedin, x } = shareDrafts(report, isDemo ? "the demo repo" : path.basename(resolved[0]));
    console.log(`\n${ANSI.bold}--- LinkedIn draft (copy-paste) ---${ANSI.reset}\n${linkedin}\n\n${ANSI.bold}--- X draft ---${ANSI.reset}\n${x}\n`);
  }
  if (has("--timeline")) {
    console.log(`\n${ANSI.bold}Agent-habit timeline${ANSI.reset}`);
    for (const ev of report.timeline) console.log(`  ${ev.at ?? ""} [${ev.session}] ${ev.kind}: ${ev.detail}`);
    if (!report.timeline.length) console.log("  (no transcript events — run with --with-transcripts)");
  }
  if (has("--fix-plan")) {
    console.log(`\n${ANSI.bold}Safe fix plan (proposal — nothing changed)${ANSI.reset}`);
    for (const mrg of report.fixPlan.merges) console.log(`  MERGE ${mrg.canonicalName} → keep in ${mrg.canonicalFile} (${mrg.whyCanonical}) — deduplicate ${mrg.filesToDeduplicate.join(", ") || "—"} (~${mrg.estimatedLinesSaved} lines)`);
    for (const d of report.fixPlan.safeDeletes) console.log(`  DELETE [${d.confidence}] ${d.symbol} in ${d.file} — ${d.whySafe[0]}`);
    for (const n of report.fixPlan.reviewNotes) console.log(`  · ${n}`);
  }
  if (has("--fix")) {
    const result = await applyFix(resolved[0], report);
    console.log(`\n${result.message}\nPlan → ${result.planPath}`);
    if (result.applied.length) console.log(`Applied:\n${result.applied.map((a) => `  - ${a}`).join("\n")}`);
    if (result.skipped.length) console.log(`Skipped:\n${result.skipped.map((s) => `  - ${s}`).join("\n")}`);
  }
  if (isDemo && !has("--json")) {
    const projected = Math.min(100, report.driftScore + report.scoring.filter((b) => ["DRIFT-01", "DRIFT-02", "DRIFT-03", "DRIFT-06"].includes(b.ruleId)).reduce((s, b) => s + b.contribution, 0));
    console.log(`\n${ANSI.bold}Before → after (demo):${ANSI.reset} Drift Score ${report.driftScore} → ${projected} if the fix plan is applied (projected, not measured). Run --fix-plan to see how.`);
  }

  const rank: Record<string, number> = { INFO: 0, LOW: 1, MEDIUM: 2, HIGH: 3, CRITICAL: 4 };
  let fail = false;
  if (failOn && report.findings.some((f) => (rank[f.severity] ?? 0) >= (rank[failOn.toUpperCase()] ?? 3))) fail = true;
  if (threshold !== undefined && !Number.isNaN(threshold) && report.driftScore < threshold) fail = true;
  if (fail) process.exit(1);
}

main().catch((e: unknown) => { console.error(e); process.exit(2); });
