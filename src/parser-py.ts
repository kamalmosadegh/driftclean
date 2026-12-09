import { execFile } from "node:child_process";
import * as path from "node:path";
import { fileURLToPath } from "node:url";
import type { FileAnalysis } from "./types.js";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXTRACTOR = path.join(HERE, "extract.py");

interface PyFn {
  name: string; kind: string; is_async: boolean; params: string[];
  tokens: string[]; histogram: Record<string, number>; start: number; end: number;
}
interface PyOut {
  functions?: PyFn[];
  exports?: { name: string; kind: string }[];
  imports?: { imported_name: string; local_name: string; module: string; kind: string }[];
  references?: string[];
  namespaces?: string[];
  error?: string;
}

/** Run the stdlib-ast extractor in a subprocess, with a hard timeout. Never imports Python code into Node. */
export function parsePyFile(file: string, timeoutMs = 5000, displayName: string = file): Promise<FileAnalysis> {
  const label = displayName;
  return new Promise((resolve) => {
    execFile("python3", [EXTRACTOR, file], { timeout: timeoutMs, maxBuffer: 10 * 1024 * 1024 }, (err, stdout) => {
      const base: FileAnalysis = {
        file: label, language: "py",
        isTest: /(?:^|\/)(?:test_|.*_test\.py)|__tests__|\/tests?\//.test(label),
        functions: [], exports: [], imports: [], referencedNames: [], namespaceBindings: [],
      };
      if (err && !stdout?.trim()) {
        return resolve({ ...base, parseError: `python extractor failed: ${String(err.message).slice(0, 200)}` });
      }
      let out: PyOut;
      try { out = JSON.parse(stdout) as PyOut; } catch {
        return resolve({ ...base, parseError: "python extractor returned non-JSON output" });
      }
      if (out.error) return resolve({ ...base, parseError: out.error });
      return resolve({
        ...base,
        functions: (out.functions ?? []).map((f) => ({
          name: f.name, file: label, kind: f.kind, isExported: true, isAsync: f.is_async,
          params: f.params, normalizedTokens: f.tokens, tokenCount: f.tokens.length,
          start: f.start, end: f.end, kindHistogram: f.histogram,
        })),
        exports: (out.exports ?? []).map((e) => ({ name: e.name, file: label, kind: e.kind as never })),
        imports: (out.imports ?? []).map((i) => ({
          // The extractor always emits a string module, but a malformed
          // extractor output must not hand fixplan an undefined module
          // (same crash as the JS parser's BinaryExpression specifier).
          importedName: i.imported_name, localName: i.local_name, module: typeof i.module === "string" ? i.module : "", file: label, kind: i.kind as never,
        })),
        referencedNames: out.references ?? [],
        namespaceBindings: out.namespaces ?? [],
      });
    });
  });
}
