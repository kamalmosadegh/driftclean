/** SVG Drift Score badge for READMEs — pure string, no network, no tracking. */
export function driftBadgeSvg(score: number, grade: string): string {
  const color = score >= 90 ? "#22c55e" : score >= 80 ? "#84cc16" : score >= 65 ? "#eab308" : score >= 50 ? "#f97316" : "#ef4444";
  const label = `drift ${score}/100 · ${grade}`;
  const width = 20 + label.length * 7;
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="20" role="img" aria-label="DriftClean score ${score} grade ${grade}"><rect width="${width}" height="20" rx="3" fill="#111827"/><rect x="${width - 62}" width="62" height="20" rx="3" fill="${color}"/><text x="8" y="14" fill="#f9fafb" font-family="Verdana, sans-serif" font-size="11">driftclean</text><text x="${width - 54}" y="14" fill="#111827" font-family="Verdana, sans-serif" font-size="11" font-weight="bold">${esc(label)}</text></svg>`;
}

export function badgeMarkdown(score: number, grade: string): string {
  return `[![DriftClean](https://img.shields.io/badge/driftclean-${score}%2F100%20${grade}-blue)](https://github.com/)`;
}
