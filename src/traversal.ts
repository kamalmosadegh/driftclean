import { createReadStream } from "node:fs";
import * as fs from "node:fs/promises";
import * as path from "node:path";

export interface TraversalOptions {
  maxFileBytes: number;
  maxTotalBytes: number;
  maxFiles: number;
  extensions: Set<string>;
}

export interface CollectedFile {
  abs: string;
  rel: string;
  size: number;
}

export interface SkippedFile { file: string; reason: string; }

const DEFAULT_IGNORED_DIRS = new Set([
  "node_modules", ".git", ".next", "dist", "build", "coverage",
  ".turbo", "out", "vendor", "__pycache__", ".venv", ".idea", ".vscode",
]);

/** Minimal .gitignore support: `dir/`, `*.ext`, `name`, `!negation`, `# comment`. */
export function parseGitignore(text: string): { ignore: RegExp[]; negate: RegExp[] } {
  const ignore: RegExp[] = [];
  const negate: RegExp[] = [];
  for (const raw of text.split("\n")) {
    let line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    let neg = false;
    if (line.startsWith("!")) { neg = true; line = line.slice(1); }
    if (line.startsWith("/")) line = line.slice(1);
    const dirOnly = line.endsWith("/");
    if (dirOnly) line = line.slice(0, -1);
    const esc = line.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
    const re = dirOnly
      ? new RegExp(`(^|/)${esc}(/|$)`)
      : new RegExp(`(^|/)${esc}$`);
    (neg ? negate : ignore).push(re);
  }
  return { ignore, negate };
}

function isIgnored(rel: string, rules: { ignore: RegExp[]; negate: RegExp[] }): boolean {
  if (rules.negate.some((r) => r.test(rel))) return false;
  return rules.ignore.some((r) => r.test(rel));
}

/** Stream a file, enforcing the byte cap while reading (never load an unbounded file). */
export async function readFileCapped(abs: string, maxBytes: number): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  const stream = createReadStream(abs, { highWaterMark: 64 * 1024 });
  for await (const chunk of stream) {
    const buf = chunk as Buffer;
    total += buf.length;
    if (total > maxBytes) {
      stream.destroy();
      throw new Error(`file exceeds ${maxBytes} bytes`);
    }
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Async recursive traversal.
 * - respects .gitignore at the root (plus built-in ignored dirs)
 * - never follows a symlink that resolves outside the root; broken symlinks are skipped, not followed
 * - enforces per-file and total byte limits and a file-count limit
 */
export async function collectFiles(
  roots: string[],
  opts: TraversalOptions,
): Promise<{ files: CollectedFile[]; skipped: SkippedFile[] }> {
  const files: CollectedFile[] = [];
  const skipped: SkippedFile[] = [];
  let totalBytes = 0;

  for (const rootInput of roots) {
    const rootAbs = path.resolve(rootInput);
    let rootReal: string;
    try { rootReal = await fs.realpath(rootAbs); } catch { skipped.push({ file: rootInput, reason: "root does not exist" }); continue; }

    // .gitignore at root (best effort)
    let gitignore = { ignore: [] as RegExp[], negate: [] as RegExp[] };
    try {
      const gi = await fs.readFile(path.join(rootAbs, ".gitignore"), "utf8");
      gitignore = parseGitignore(gi);
    } catch { /* no .gitignore — fine */ }

    const stat = await fs.stat(rootAbs).catch(() => null);
    if (stat?.isFile()) {
      if (opts.extensions.has(path.extname(rootAbs)) && !rootAbs.endsWith(".d.ts")) {
        files.push({ abs: rootAbs, rel: path.basename(rootAbs), size: stat.size });
      }
      continue;
    }

    const walk = async (dir: string): Promise<void> => {
      let entries;
      try { entries = await fs.readdir(dir, { withFileTypes: true }); }
      catch { skipped.push({ file: path.relative(rootAbs, dir) || dir, reason: "unreadable directory" }); return; }
      for (const ent of entries) {
        if (files.length >= opts.maxFiles) { skipped.push({ file: "…", reason: `file-count limit ${opts.maxFiles} reached` }); return; }
        const abs = path.join(dir, ent.name);
        const rel = path.relative(rootAbs, abs).split(path.sep).join("/");
        if (DEFAULT_IGNORED_DIRS.has(ent.name)) continue;
        if (isIgnored(rel, gitignore)) continue;

        let st;
        try { st = await fs.lstat(abs); } catch { continue; }
        if (st.isSymbolicLink()) {
          let target: string;
          try { target = await fs.realpath(abs); } catch { skipped.push({ file: rel, reason: "broken symlink" }); continue; }
          if (!target.startsWith(rootReal + path.sep) && target !== rootReal) {
            skipped.push({ file: rel, reason: "symlink outside root" }); continue;
          }
          try { st = await fs.stat(abs); } catch { continue; }
        }
        if (st.isDirectory()) { await walk(abs); continue; }
        if (!st.isFile()) continue;
        if (!opts.extensions.has(path.extname(ent.name)) || ent.name.endsWith(".d.ts")) continue;
        if (st.size > opts.maxFileBytes) { skipped.push({ file: rel, reason: `over ${opts.maxFileBytes} bytes` }); continue; }
        if (totalBytes + st.size > opts.maxTotalBytes) { skipped.push({ file: rel, reason: "total byte limit reached" }); continue; }
        totalBytes += st.size;
        files.push({ abs, rel, size: st.size });
      }
    };
    await walk(rootAbs);
  }
  return { files, skipped };
}

export const SOURCE_EXTENSIONS = new Set([".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".py"]);
