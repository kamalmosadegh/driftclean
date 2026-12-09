/**
 * Normalisation + similarity primitives.
 * Tokens come from an AST walk (see parser-js / parser-py), never from
 * regex over raw source — so comments and string contents can never leak
 * into a token stream. Identifiers are normalised *by role*:
 *   VAR   — a local variable / parameter name
 *   CALL  — the callee of a call
 *   PROP  — a property / attribute name
 *   TYPE  — a type name (TS) / class name
 *   ID    — any other identifier
 * Literals collapse to STR / NUM / BOOL. Keywords and operators keep
 * their own token, so structure (if/for/return/await/…) is preserved.
 */

export function computeShingles(tokens: string[], k = 4): Set<string> {
  const out = new Set<string>();
  if (tokens.length < k) return out;
  for (let i = 0; i <= tokens.length - k; i++) out.add(tokens.slice(i, i + k).join(" "));
  return out;
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  const [small, large] = a.size <= b.size ? [a, b] : [b, a];
  for (const x of small) if (large.has(x)) inter++;
  const union = a.size + b.size - inter;
  return union === 0 ? 0 : inter / union;
}

/** FNV-1a 32-bit — deterministic across runs, no crypto dependency. */
export function fnv1a(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

const PRIME = 4_294_967_291; // largest 32-bit prime < 2^32

/**
 * MinHash signature: `numPerms` values, permutation i is
 *   min over shingles of ((a_i * hash(shingle) + b_i) mod PRIME)
 * with fixed, seeded (a_i, b_i) — deterministic, reproducible.
 */
export function minHashSignature(shingles: Set<string>, numPerms = 64): number[] {
  const sig = new Array<number>(numPerms).fill(Number.MAX_SAFE_INTEGER);
  if (!shingles.size) return sig;
  const hashes = [...shingles].map(fnv1a);
  for (let i = 0; i < numPerms; i++) {
    const a = 1 + ((i * 2654435761) % (PRIME - 1));
    const b = (i * 40503 + 12345) % PRIME;
    let m = Number.MAX_SAFE_INTEGER;
    for (const h of hashes) {
      const v = (a * h + b) % PRIME;
      if (v < m) m = v;
    }
    sig[i] = m;
  }
  return sig;
}

/**
 * LSH banding: split a signature into `numBands` bands; functions sharing
 * any band key are *candidates*. Only candidates get an exact Jaccard check,
 * so the cost is ~O(n * bands) bucket lookups, not O(n^2) pairwise Jaccards.
 * Returns candidate index-pairs (i < j).
 */
export function lshCandidatePairs(signatures: number[][], numBands: number): [number, number][] {
  const rows = Math.floor((signatures[0]?.length ?? 0) / numBands);
  if (!signatures.length || rows < 1) return [];
  const buckets = new Map<string, number[]>();
  signatures.forEach((sig, idx) => {
    for (let b = 0; b < numBands; b++) {
      const band = sig.slice(b * rows, (b + 1) * rows).join(",");
      const key = `${b}:${band}`;
      const list = buckets.get(key);
      if (list) list.push(idx); else buckets.set(key, [idx]);
    }
  });
  const pairs = new Set<string>();
  for (const list of buckets.values()) {
    if (list.length < 2 || list.length > 200) continue; // >200 in one band = degenerate (e.g. empty bodies); fall back below
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        pairs.add(`${list[i]},${list[j]}`);
      }
    }
  }
  return [...pairs].map((s) => {
    const [a, b] = s.split(",").map(Number);
    return [a, b] as [number, number];
  });
}

/**
 * Union of two candidate sources. Either one alone misses real clones:
 * LSH misses pairs whose MinHash signatures share no band (low-Jaccard
 * pairs — exactly the restructured clones DRIFT-04 is for), and the
 * inverted index misses pairs that share no 4-gram at all. A pair only
 * becomes a finding after exact Jaccard / semantic verification, so a
 * wider candidate set costs checks, never false positives by itself.
 */
export function unionCandidatePairs(a: [number, number][], b: [number, number][]): [number, number][] {
  const seen = new Set<string>();
  const out: [number, number][] = [];
  for (const [i, j] of [...a, ...b]) {
    const key = i < j ? `${i},${j}` : `${j},${i}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(i < j ? [i, j] : [j, i]);
  }
  return out;
}

/**
 * Fallback for degenerate bands: inverted shingle index.
 * Any pair sharing at least one shingle is a candidate. Used only when a
 * band is over-full, so the common case stays LSH-cheap.
 */
export function invertedIndexCandidatePairs(shingleSets: Set<string>[]): [number, number][] {
  const index = new Map<string, number[]>();
  shingleSets.forEach((set, idx) => {
    for (const s of set) {
      const list = index.get(s);
      if (list) list.push(idx); else index.set(s, [idx]);
    }
  });
  const pairs = new Set<string>();
  for (const list of index.values()) {
    if (list.length < 2 || list.length > 200) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) pairs.add(`${list[i]},${list[j]}`);
    }
  }
  return [...pairs].map((s) => {
    const [a, b] = s.split(",").map(Number);
    return [a, b] as [number, number];
  });
}
