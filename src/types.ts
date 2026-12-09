export type Severity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW" | "INFO";
export type Plane = "duplication" | "dead-code" | "habits" | "guard";

export interface FunctionInfo {
  name: string;
  file: string;
  kind: string;
  isExported: boolean;
  isAsync: boolean;
  params: string[];
  normalizedTokens: string[];
  tokenCount: number;
  start: number;
  end: number;
  kindHistogram?: Record<string, number>;
}

export interface ExportInfo {
  name: string;
  file: string;
  kind: "function" | "class" | "variable" | "reexport" | "default" | "type";
}

export interface ImportInfo {
  importedName: string;
  localName: string;
  module: string;
  file: string;
  kind: "named" | "default" | "namespace" | "reexport" | "dynamic";
}

export interface FileAnalysis {
  file: string;
  language: "js" | "py";
  isTest: boolean;
  functions: FunctionInfo[];
  exports: ExportInfo[];
  imports: ImportInfo[];
  referencedNames: string[];
  namespaceBindings: string[];
  parseError?: string;
}

export interface Finding {
  ruleId: string;
  plane: Plane;
  severity: Severity;
  file: string;
  detail: string;
  evidence: string;
}

export interface ScoringBreakdown {
  ruleId: string;
  count: number;
  weight: number;
  cap: number | null;
  contribution: number;
}

export interface MergeCandidate {
  cloneGroup: string[];
  canonicalFile: string;
  canonicalName: string;
  whyCanonical: string;
  filesToDeduplicate: string[];
  estimatedLinesSaved: number;
}

export interface SafeDelete {
  symbol: string;
  file: string;
  confidence: "high" | "medium" | "low";
  whySafe: string[];
  caveats: string[];
}

export interface FixPlan {
  merges: MergeCandidate[];
  safeDeletes: SafeDelete[];
  reviewNotes: string[];
}

export interface TimelineEvent {
  at?: string;
  session: string;
  kind: "search" | "read" | "write" | "blind-write" | "blind-function" | "util-sprawl";
  detail: string;
}

export interface Report {
  tool: "driftclean";
  version: string;
  filesScanned: number;
  filesSkipped: { file: string; reason: string }[];
  nonTrivialFunctions: number;
  sessionsScanned: number;
  driftScore: number;
  score: number;
  grade: string;
  severityCounts: Record<Severity, number>;
  ruleCounts: Record<string, number>;
  scoring: ScoringBreakdown[];
  metrics: Record<string, number>;
  canonicalHelpers: { name: string; params: string; file: string }[];
  findings: Finding[];
  fixPlan: FixPlan;
  timeline: TimelineEvent[];
  cache: { hits: number; misses: number };
  limitations: string[];
}

export interface AnalyzerConfig {
  minTokens: number;
  shingleSize: number;
  nearDuplicateThreshold: number;
  semanticThreshold: number;
  minHashPermutations: number;
  numBands: number;
  maxFileBytes: number;
  maxTotalBytes: number;
  maxFiles: number;
  pythonTimeoutMs: number;
  transcriptTimeoutMs: number;
  includeTranscripts: boolean;
  incremental: boolean;
  cacheDir: string;
  transcriptFiles?: string[];
  weights: Record<string, number>;
  caps: Record<string, number | null>;
  gradeThresholds: { A: number; B: number; C: number; D: number };
  entrypointBasenames: string[];
  conventionExports: string[];
  /**
   * Below this many non-trivial functions, candidate generation is
   * exhaustive (all pairs). Above it, LSH ∪ inverted index is used,
   * so a 5,000-function repo never pays O(n²). 250 keeps the
   * exhaustive case under ~31k pair checks, each a cheap bag/histogram
   * cosine — well under a second in practice.
   */
  allPairsMaxFunctions: number;
  /**
   * Sequence-evidence gate for DRIFT-04 (semantic near-duplicates).
   * A pair must share at least this fraction of its 4-gram shingles
   * (Jaccard) in addition to scoring ≥ semanticThreshold. Measured
   * reason (docs/benchmark-hard.md): in clean repos, pairs with
   * semantic ≥0.82 have Jaccard-4 < 0.30 (chalk 19/20 < 0.10,
   * DriftClean src 530/541 < 0.20, none ≥ 0.30) — same token bag,
   * different job. A true restructured clone keeps most local
   * 4-grams (0.73–0.85 in the hard fixtures). Below 0.30 the pair
   * shares almost no token sequence, so it is not the same job.
   */
  semanticMinJaccard: number;
  /**
   * Names that carry no distinctiveness on their own, so a shared name
   * alone is not drift evidence (DRIFT-05). Real clones with these names
   * are still caught by DRIFT-01–04, which compare structure, not names.
   * - "anonymous": the parser's placeholder for an unnamed function.
   * - "callback": the parser's placeholder for a lambda passed as a call argument.
   * - "main": the conventional entrypoint name, one per program.
   * - "walk": the conventional name for a recursive directory walker.
   */
  genericHelperNames: string[];
}
