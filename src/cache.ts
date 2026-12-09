import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import type { FileAnalysis } from "./types.js";

/**
 * Incremental cache. Key = sha256(file contents) + analyser version.
 * A hit reuses the stored FileAnalysis and skips parsing entirely;
 * a miss parses and stores. The cache lives in <root>/.driftclean-cache/
 * (configurable) and is plain JSON — inspectable, deletable, never
 * uploaded anywhere. No code leaves the machine.
 */
const CACHE_VERSION = "driftclean-cache-v1";

export interface CacheStore { version: string; entries: Record<string, { hash: string; analysis: FileAnalysis }>; }

export function hashContent(content: string): string {
  return createHash("sha256").update(content, "utf8").digest("hex");
}

export async function loadCache(cacheDir: string): Promise<CacheStore> {
  try {
    const raw = await fs.readFile(path.join(cacheDir, "cache.json"), "utf8");
    const parsed = JSON.parse(raw) as CacheStore;
    if (parsed.version !== CACHE_VERSION) return { version: CACHE_VERSION, entries: {} };
    return parsed;
  } catch { return { version: CACHE_VERSION, entries: {} }; }
}

export async function saveCache(cacheDir: string, store: CacheStore): Promise<void> {
  await fs.mkdir(cacheDir, { recursive: true });
  await fs.writeFile(path.join(cacheDir, "cache.json"), JSON.stringify(store), "utf8");
}
