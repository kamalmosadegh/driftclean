import type { FunctionInfo } from "./types.js";

/**
 * Semantic similarity — beyond token shingles.
 * Two functions can be the *same job* with different identifiers, different
 * literal values and even reordered statements. Shingles alone miss that;
 * a pure name match over-reports it. So we combine three independent signals:
 *
 *  1. token-bag cosine — which structural tokens appear, and how often
 *     (order-insensitive, so a reordered body still matches);
 *  2. kind-histogram cosine — the AST-node-kind profile (IF/FOR/CALL/AWAIT…),
 *     which captures *what the code does*, not what it is called;
 *  3. signature similarity — same async-ness, similar arity, same kind
 *     (function vs method vs arrow).
 *
 * semanticSimilarity = 0.45*bag + 0.35*histogram + 0.20*signature.
 * All three inputs are AST-derived; comments and strings never enter them.
 * This is a heuristic, not an embedding model — README says so plainly.
 */

function cosine(a: Record<string, number>, b: Record<string, number>): number {
  let dot = 0, na = 0, nb = 0;
  for (const [k, v] of Object.entries(a)) { na += v * v; if (b[k]) dot += v * b[k]; }
  for (const v of Object.values(b)) nb += v * v;
  if (!na || !nb) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

function tokenBag(fn: FunctionInfo): Record<string, number> {
  const bag: Record<string, number> = {};
  for (const t of fn.normalizedTokens) bag[t] = (bag[t] ?? 0) + 1;
  return bag;
}

function signatureSimilarity(a: FunctionInfo, b: FunctionInfo): number {
  let s = 0;
  if (a.kind === b.kind) s += 0.4;
  if (a.isAsync === b.isAsync) s += 0.2;
  const arityDiff = Math.abs(a.params.length - b.params.length);
  s += Math.max(0, 0.4 - arityDiff * 0.2);
  return Math.min(1, s);
}

export function semanticSimilarity(a: FunctionInfo, b: FunctionInfo): number {
  const bag = cosine(tokenBag(a), tokenBag(b));
  const hist = cosine(a.kindHistogram ?? tokenBag(a), b.kindHistogram ?? tokenBag(b));
  const sig = signatureSimilarity(a, b);
  return 0.45 * bag + 0.35 * hist + 0.2 * sig;
}
