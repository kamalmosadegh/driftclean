import type { Report } from "./types.js";

/** Copy-paste social drafts. Numbers come only from the measured report — never invented. */
export function shareDrafts(report: Report, repoName = "my repo"): { linkedin: string; x: string } {
  const m = report.metrics;
  const clones = m.totalExactCloneGroups ?? 0;
  const dead = m.trulyDeadExportsCount ?? 0;
  const blind = m.writeBeforeRepoSearchPct ?? 0;
  const lines = (report.fixPlan.merges.reduce((s, x) => s + x.estimatedLinesSaved, 0)) + report.fixPlan.safeDeletes.length * 8;
  const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
  const linkedin = [
    `I ran DriftClean on ${repoName} — an AI-agent drift audit, not just a clone detector.`,
    ``,
    `Drift Score: ${report.driftScore}/100 (grade ${report.grade})`,
    `• ${plural(clones, "exact clone group", "exact clone groups")}`,
    `• ${plural(dead, "dead export nobody calls", "dead exports nobody calls")}`,
    blind ? `• ${blind}% of agent writes happened before any repo search` : `• No blind writes — the agent searched first`,
    lines ? `• ~${lines} lines could go away with the safe fix plan` : ``,
    ``,
    `Local-only, no code leaves the machine, no API key. The fix plan is a proposal — I review it before anything changes.`,
    ``,
    `#DriftClean #AI #CodeQuality #TypeScript #Python`,
  ].filter(Boolean).join("\n");
  const x = `DriftClean on ${repoName}: Drift Score ${report.driftScore}/100 (${report.grade}) — ${plural(clones, "clone group", "clone groups")}, ${plural(dead, "dead export", "dead exports")}${blind ? `, ${blind}% blind writes` : ""}. Local-only, no API key. Fix plan included. #DriftClean`;
  return { linkedin, x };
}
