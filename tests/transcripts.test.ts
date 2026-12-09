import test from "node:test";
import assert from "node:assert/strict";
import { analyzeTranscripts } from "../src/transcripts.js";
import { tmpFile } from "./helpers.js";

function tmpJsonl(lines: string[]): string {
  return tmpFile("session.jsonl", lines.join("\n"), "driftclean-tr-");
}
const blind = JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t1", name: "Write", input: { file_path: "/repo/src/utils.ts", content: "export function formatDuration(ms) { return ms; }\n" } }] } });
const search = JSON.stringify({ type: "assistant", message: { content: [{ type: "tool_use", id: "t2", name: "Grep", input: { pattern: "formatDuration" } }] } });
const codexBlind = JSON.stringify({ type: "response_item", payload: { type: "function_call", call_id: "c1", name: "apply_patch", input: "+export function parseHeader(raw) { return raw; }\n" } });
const generic = JSON.stringify({ tool: "rg", args: { pattern: "x" }, session_id: "s1" });

test("transcripts: blind write before search, dedup of streaming rows, util sprawl", () => {
  const p = tmpJsonl([blind, blind, search]);
  const s = analyzeTranscripts([p]);
  assert.equal(s.sessionsScanned, 1);
  assert.equal(s.totalWriteOrPatchCalls, 1);
  assert.equal(s.writeBeforeRepoSearch, 1);
  assert.equal(s.newHelperDefsWithoutSearch, 1);
  assert.equal(s.genericUtilFilesCreated, 1);
  assert.equal(s.duplicateStreamEventsSkipped, 1);
  assert.ok(s.findings.some((f) => f.ruleId === "DRIFT-11"));
  assert.ok(s.headlines.length > 0);
});

test("transcripts: Codex + generic formats recognised, search first = no blind write", () => {
  const p = tmpJsonl([generic, codexBlind]);
  const s = analyzeTranscripts([p]);
  assert.equal(s.writeBeforeRepoSearch, 0);
  assert.equal(s.totalWriteOrPatchCalls, 1);
});

test("transcripts: timeline is session-aware and ordered by file order", () => {
  const p = tmpJsonl([blind, search]);
  const s = analyzeTranscripts([p]);
  assert.ok(s.timeline.length >= 2);
  assert.ok(s.timeline.some((t) => t.kind === "blind-write"));
  assert.equal(s.timeline[0].kind, "util-sprawl"); // util-sprawl is logged before the blind-write on the same call
  assert.equal(s.perSession[0].blindWrites, 1);
});
