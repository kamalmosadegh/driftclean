import test from "node:test";
import assert from "node:assert/strict";
import { parsePyFile } from "../src/parser-py.js";
import { tmpFile } from "./helpers.js";

function tmpPy(content: string): string {
  return tmpFile("mod.py", content, "driftclean-py-");
}

test("parser-py: defs, class methods, async, __all__", async () => {
  const p = tmpPy(`
__all__ = ["public_fn"]
def public_fn(x):
    if x:
        return x * 2
    return 0
async def fetch_it(url):
    result = await get(url)
    if result:
        return result
    return None
class Shop:
    def greet(self, name):
        msg = "hi " + name
        if msg:
            return msg
        return ""
def _private(v):
    return v + 1
`);
  const a = await parsePyFile(p);
  assert.equal(a.parseError, undefined);
  assert.ok(a.functions.some((f) => f.name === "public_fn" && f.kind === "python-def"));
  assert.ok(a.functions.some((f) => f.name === "fetch_it" && f.isAsync));
  assert.ok(a.functions.some((f) => f.name === "Shop.greet" && f.kind === "python-method"));
  assert.deepEqual(a.exports.map((e) => e.name), ["public_fn"]);
});

test("parser-py: syntax error is reported, not thrown", async () => {
  const p = tmpPy("def broken(:\n");
  const a = await parsePyFile(p);
  assert.ok(a.parseError?.includes("SyntaxError"));
  assert.equal(a.functions.length, 0);
});
