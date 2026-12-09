import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { FunctionInfo } from "../src/types.js";

/**
 * Write `content` to a temp file and return its path. Shared by the test
 * files so each one does not re-implement the same temp-dir + write +
 * return helper (that duplication was a real DRIFT-04 semantic pair).
 */
export function tmpFile(filename: string, content: string, prefix = "driftclean-"): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  const p = path.join(dir, filename);
  fs.writeFileSync(p, content);
  return p;
}

/**
 * Build a synthetic FunctionInfo from a token list, for clone tests.
 * One shared builder for all test files: each test file used to define
 * its own copy (`fn` in clones.test.ts, `mk` in
 * self-score-fixes.test.ts), and those copies were a real DRIFT-04
 * semantic pair.
 */
export function mkFn(name: string, file: string, tokens: string[]): FunctionInfo {
  const hist: Record<string, number> = {};
  for (const t of tokens) hist[t] = (hist[t] ?? 0) + 1;
  return { name, file, kind: "function", isExported: true, isAsync: false, params: ["x"], normalizedTokens: tokens, tokenCount: tokens.length, start: 0, end: 100, kindHistogram: hist };
}
