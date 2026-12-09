import test from "node:test";
import assert from "node:assert/strict";
import { parseJsFile } from "../src/parser-js.js";

const longBody = (n: number) => `export function longFn(x: any) {\n${"  const y = x + 1;\n".repeat(n)}  return y;\n}`;

test("parser-js: class methods, default export, arrow, object method, async", () => {
  const src = `
export default function main() { return 1; }
export const arrow = async (a: number) => { const b = a * 2; if (b > 1) { return b; } return 0; };
export class Shop { greet(name: string) { const msg = "hi " + name; if (msg) { return msg; } return ""; } }
export const obj = { calc(v: number) { const r = v * 3; if (r > 0) { return r; } return 0; } };
`;
  const a = parseJsFile("shop.ts", src);
  const kinds = new Map(a.functions.map((f) => [f.name, f.kind]));
  assert.equal(kinds.get("main"), "function");
  assert.equal(kinds.get("arrow"), "arrow");
  assert.equal(a.functions.some((f) => f.kind === "class-method" && f.name === "greet"), true);
  assert.equal(a.functions.some((f) => f.kind === "method" && f.name === "calc"), true);
  assert.ok(a.exports.some((e) => e.kind === "default" && e.name === "main"));
});

test("parser-js: structural tokens include keywords (IF / RETURN), not just identifiers", () => {
  const a = parseJsFile("kw.ts", `export function check(x: number) { if (x > 1) { return x; } return 0; }`);
  const fn = a.functions.find((f) => f.name === "check");
  assert.ok(fn);
  assert.ok(fn!.normalizedTokens.includes("IF"), `expected IF in ${fn!.normalizedTokens}`);
  assert.ok(fn!.normalizedTokens.includes("RETURN"), `expected RETURN in ${fn!.normalizedTokens}`);
});

test("parser-js: long function is not truncated (no 6000-char cap)", () => {
  const a = parseJsFile("long.ts", longBody(400));
  const fn = a.functions.find((f) => f.name === "longFn");
  assert.ok(fn);
  assert.ok(fn!.tokenCount > 400, `expected many tokens, got ${fn!.tokenCount}`);
});

test("parser-js: references come from AST, not comments or strings", () => {
  const src = `
export function helper(v: number) { return v + 1; }
// helper is mentioned here in a comment
export function other() { const s = "helper"; return s.length; }
`;
  const a = parseJsFile("refs.ts", src);
  assert.ok(!a.referencedNames.includes("helper"), `comment/string must not count, got ${a.referencedNames}`);
});
