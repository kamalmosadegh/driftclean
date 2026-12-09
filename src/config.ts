import type { AnalyzerConfig } from "./types.js";

export const DEFAULT_CONFIG: AnalyzerConfig = {
  minTokens: 25,
  shingleSize: 4,
  nearDuplicateThreshold: 0.8,
  semanticThreshold: 0.82,
  allPairsMaxFunctions: 250,
  semanticMinJaccard: 0.3,
  minHashPermutations: 64,
  numBands: 16,
  maxFileBytes: 1_000_000,
  maxTotalBytes: 200_000_000,
  maxFiles: 10_000,
  pythonTimeoutMs: 5_000,
  transcriptTimeoutMs: 30_000,
  includeTranscripts: false,
  incremental: false,
  cacheDir: ".driftclean-cache",
  weights: {
    "DRIFT-01": 22, "DRIFT-02": 12, "DRIFT-03": 12, "DRIFT-04": 10,
    "DRIFT-05": 8, "DRIFT-06": 14, "DRIFT-07": 4, "DRIFT-08": 6,
    "DRIFT-11": 15, "DRIFT-12": 8, "DRIFT-13": 8,
  },
  caps: {
    "DRIFT-01": 44, "DRIFT-02": 36, "DRIFT-03": 36, "DRIFT-04": 30,
    "DRIFT-05": 32, "DRIFT-06": 42, "DRIFT-07": 20, "DRIFT-08": 24,
    "DRIFT-11": 45, "DRIFT-12": 32, "DRIFT-13": 32,
  },
  gradeThresholds: { A: 90, B: 80, C: 65, D: 50 },
  entrypointBasenames: [
    "index", "main", "mod", "cli", "server", "app", "page", "layout",
    "loading", "error", "not-found", "template", "default", "route",
    "middleware", "instrumentation", "__init__", "__main__",
  ],
  conventionExports: [
    "default", "metadata", "viewport", "generateMetadata",
    "generateStaticParams", "generateViewport", "GET", "POST", "PUT",
    "PATCH", "DELETE", "HEAD", "OPTIONS", "config", "runtime", "dynamic",
  ],
  genericHelperNames: ["anonymous", "callback", "main", "walk"],
};

export function loadConfig(overrides: Partial<AnalyzerConfig> = {}): AnalyzerConfig {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
    weights: { ...DEFAULT_CONFIG.weights, ...(overrides.weights ?? {}) },
    caps: { ...DEFAULT_CONFIG.caps, ...(overrides.caps ?? {}) },
    gradeThresholds: { ...DEFAULT_CONFIG.gradeThresholds, ...(overrides.gradeThresholds ?? {}) },
  };
}

export const RULE_META: Record<string, { severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO"; plane: "duplication" | "dead-code" | "habits" | "guard"; title: string }> = {
  "DRIFT-01": { severity: "CRITICAL", plane: "duplication", title: "Multi-file exact structural clone (>=3 copies)" },
  "DRIFT-02": { severity: "HIGH", plane: "duplication", title: "Pairwise structural function clone (2 copies)" },
  "DRIFT-03": { severity: "HIGH", plane: "duplication", title: "Near-duplicate shingle clone (Jaccard >= threshold)" },
  "DRIFT-04": { severity: "HIGH", plane: "duplication", title: "Semantic near-duplicate (structure + signature similarity >= threshold)" },
  "DRIFT-05": { severity: "MEDIUM", plane: "duplication", title: "Cross-file duplicate helper name" },
  "DRIFT-06": { severity: "HIGH", plane: "dead-code", title: "Truly dead zero-caller orphan export" },
  "DRIFT-07": { severity: "LOW", plane: "dead-code", title: "Internal-only over-exported symbol" },
  "DRIFT-08": { severity: "MEDIUM", plane: "dead-code", title: "Trivial pass-through wrapper" },
  "DRIFT-09": { severity: "INFO", plane: "guard", title: "Short boilerplate / getter exclusion guard" },
  "DRIFT-10": { severity: "INFO", plane: "guard", title: "Entrypoint / convention / barrel guard" },
  "DRIFT-11": { severity: "HIGH", plane: "habits", title: "New function written before any repo search" },
  "DRIFT-12": { severity: "MEDIUM", plane: "habits", title: "File write/edit before any repo search" },
  "DRIFT-13": { severity: "MEDIUM", plane: "habits", title: "Generic utility file sprawl created" },
  "DRIFT-14": { severity: "INFO", plane: "guard", title: "Streaming tool-call rows deduplicated" },
  "DRIFT-15": { severity: "INFO", plane: "guard", title: "Canonical helper registry indexed" },
};
