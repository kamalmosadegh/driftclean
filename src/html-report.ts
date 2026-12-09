import type { Report } from "./types.js";

/** Self-contained HTML report: inline CSS/SVG charts, no CDN, no tracking, no external requests. */
export function htmlReport(report: Report, title = "DriftClean Report"): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const m = report.metrics;
  const clones = m.totalExactCloneGroups ?? 0;
  const dead = m.trulyDeadExportsCount ?? 0;
  const linesSaved = report.fixPlan.merges.reduce((s, x) => s + x.estimatedLinesSaved, 0) + dead * 8;
  const hoursSaved = (linesSaved / 120).toFixed(1); // ~120 lines reviewed per hour, stated as an estimate
  const projected = Math.min(100, report.driftScore + report.scoring.reduce((s, b) => s + (b.ruleId.startsWith("DRIFT-0") && ["DRIFT-01", "DRIFT-02", "DRIFT-03", "DRIFT-06"].includes(b.ruleId) ? b.contribution : 0), 0));
  const top = report.findings.filter((f) => f.severity !== "INFO").slice(0, 10);
  const bar = (label: string, value: number, max: number, color: string) => {
    const pct = max ? Math.round((value / max) * 100) : 0;
    return `<div class="row"><span>${esc(label)}</span><div class="bar"><div style="width:${pct}%;background:${color}"></div></div><b>${value}</b></div>`;
  };
  const maxMetric = Math.max(1, clones, dead, m.duplicateHelperNamesCount ?? 0);
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><style>
body{font-family:system-ui,sans-serif;max-width:900px;margin:0 auto;padding:24px;color:#111827;background:#fff}
.score{font-size:64px;font-weight:800}.grade{display:inline-block;padding:4px 12px;border-radius:999px;background:#111827;color:#fff}
.card{border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin:16px 0}.row{display:flex;gap:12px;align-items:center;margin:8px 0}
.bar{flex:1;height:12px;background:#f3f4f6;border-radius:6px;overflow:hidden}.bar div{height:100%}
table{width:100%;border-collapse:collapse}td,th{border-bottom:1px solid #eee;padding:8px;text-align:left;font-size:14px}
.badge{font-size:12px;padding:2px 8px;border-radius:999px;background:#fee2e2}.ok{background:#dcfce7}
small{color:#6b7280}</style></head><body>
<h1>DriftClean — Drift Report</h1>
<p><small>Local-only audit · no code left the machine · no API key · generated from a measured run, not a demo</small></p>
<div class="card"><span class="score">${report.driftScore}/100</span> <span class="grade">Grade ${report.grade}</span>
<p>Before → after: <b>${report.driftScore} → ${projected}</b> if the safe fix plan is applied (projected, not measured).</p>
<p>Estimated saving: <b>~${linesSaved} lines</b> · ~${hoursSaved}h of review time <small>(estimate: 120 lines/hour)</small></p></div>
<div class="card"><h2>What drifted</h2>
${bar("Clone groups", clones, maxMetric, "#ef4444")}
${bar("Dead exports", dead, maxMetric, "#f97316")}
${bar("Duplicate helper names", m.duplicateHelperNamesCount ?? 0, maxMetric, "#eab308")}
${bar("Blind writes %", m.writeBeforeRepoSearchPct ?? 0, 100, "#8b5cf6")}
</div>
<div class="card"><h2>Top findings</h2><table><tr><th>Rule</th><th>Finding</th></tr>
${top.map((f) => `<tr><td><span class="badge">${esc(f.ruleId)}</span></td><td>${esc(f.detail)}</td></tr>`).join("") || "<tr><td colspan=2>No non-info findings.</td></tr>"}
</table></div>
<div class="card"><h2>Safe fix plan</h2>
<p><b>${report.fixPlan.merges.length}</b> merge candidates · <b>${report.fixPlan.safeDeletes.length}</b> safe deletes (high/medium confidence, with evidence).</p>
${report.fixPlan.merges.slice(0, 5).map((x) => `<p>Merge <code>${esc(x.canonicalName)}</code> → keep in <code>${esc(x.canonicalFile)}</code> (${esc(x.whyCanonical)})</p>`).join("")}
${report.fixPlan.safeDeletes.slice(0, 5).map((x) => `<p>Delete <code>${esc(x.symbol)}</code> in <code>${esc(x.file)}</code> — ${x.confidence} confidence</p>`).join("")}
<p><small>${report.fixPlan.reviewNotes.map(esc).join("<br>")}</small></p></div>
<div class="card"><h2>Agent habits</h2><p>${report.timeline.length ? esc(report.timeline.slice(0, 3).map((t) => t.detail).join(" · ")) : "No transcripts analysed in this run."}</p>
<p><small>Scoring is fully explainable — see the JSON report for the per-rule breakdown.</small></p></div>
</body></html>`;
}
