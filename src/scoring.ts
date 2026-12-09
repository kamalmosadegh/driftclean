import type { AnalyzerConfig, Finding, ScoringBreakdown } from "./types.js";

/**
 * Explainable scoring. Drift Score = 100 − Σ contributions.
 * Every contribution is `min(weight × count, cap)` with weight and cap
 * taken from the config — and the full breakdown is in the report, so
 * anyone can recompute the score by hand. No hidden caps, no magic.
 * Duplication rules (DRIFT-01–05, 08) and dead-code rules (DRIFT-06–07)
 * use the same weight scale, so neither plane can dominate silently.
 */
export function computeScore(findings: Finding[], cfg: AnalyzerConfig): { score: number; grade: string; breakdown: ScoringBreakdown[] } {
  const counts = new Map<string, number>();
  for (const f of findings) counts.set(f.ruleId, (counts.get(f.ruleId) ?? 0) + 1);
  const breakdown: ScoringBreakdown[] = [];
  let penalty = 0;
  for (const [ruleId, count] of [...counts.entries()].sort()) {
    const weight = cfg.weights[ruleId];
    if (weight === undefined || weight === 0) { breakdown.push({ ruleId, count, weight: 0, cap: null, contribution: 0 }); continue; }
    const cap = cfg.caps[ruleId] ?? null;
    const raw = weight * count;
    const contribution = cap === null ? raw : Math.min(raw, cap);
    penalty += contribution;
    breakdown.push({ ruleId, count, weight, cap, contribution });
  }
  const score = Math.max(0, Math.min(100, Math.round(100 - penalty)));
  const t = cfg.gradeThresholds;
  const grade = score >= t.A ? "A" : score >= t.B ? "B" : score >= t.C ? "C" : score >= t.D ? "D" : "F";
  return { score, grade, breakdown };
}
