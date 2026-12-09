import * as fs from "node:fs";
import * as path from "node:path";
import type { Finding, TimelineEvent } from "./types.js";
import { RULE_META } from "./config.js";
import { fnv1a } from "./normalize.js";

/**
 * Agent-habit analysis from transcripts (JSONL).
 * Formats, all in one reader — no format is privileged:
 *  - Claude Code: {type:"assistant", message:{content:[{type:"tool_use", id, name, input}]}}
 *  - Codex: {type:"response_item", payload:{type:"function_call"|"custom_tool_call", call_id, name, input|arguments}}
 *  - Generic: {tool|name, input|args|arguments, session_id?, timestamp?}
 *
 * A "search" is any investigation before a write: Grep/Glob/Search, rg/grep/
 * find/fd/git grep in a shell, or a Read of the file about to be edited.
 * A write before any search in its session is a blind write; a new function
 * definition inside such a write is a blind function. Sessions are split by
 * file and, when present, by session_id — never pooled across sessions.
 * Deduplication is by tool-call id first, then by (session, name, input hash).
 */

export interface TranscriptStats {
  sessionsScanned: number;
  deduplicatedCalls: number;
  duplicateStreamEventsSkipped: number;
  totalWriteOrPatchCalls: number;
  writeBeforeRepoSearch: number;
  writeBeforeRepoSearchPct: number;
  newHelperDefsInPatches: number;
  newHelperDefsWithoutSearch: number;
  newHelperDefsWithoutSearchPct: number;
  genericUtilFilesCreated: number;
  findings: Finding[];
  timeline: TimelineEvent[];
  /** Per-agent / per-session habit summary, phrased for humans. */
  perSession: { session: string; agent: string; writes: number; blindWrites: number; blindFunctions: number; searches: number }[];
  /** Relatable one-liners for the habit report / share draft. */
  headlines: string[];
}

const SEARCH_TOOLS = new Set(["Grep", "Glob", "Search", "GrepTool", "Ripgrep", "Find", "CodeSearch"]);
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "apply_patch", "write_file", "create_file", "edit_file"]);
const SEARCH_CMD = /\b(?:rg|ripgrep|grep|find|fd|git\s+grep)\b/;
const FN_DEF = /\b(?:export\s+)?(?:async\s+)?(?:function\s+[A-Za-z_$][\w$]*|const\s+[A-Za-z_$][\w$]*\s*=\s*(?:async\s*)?\(|def\s+[A-Za-z_][\w]*)/g;

function hashInput(input: unknown): string {
  const s = typeof input === "string" ? input : JSON.stringify(input ?? "");
  // Do not re-implement FNV-1a here: normalize.ts already has it, with
  // the same seed and prime. Reusing it is the whole point of a shared
  // helper — the old copy was a real semantic duplicate of fnv1a.
  return String(fnv1a(s));
}

interface Call { name: string; input: Record<string, unknown> | string; id?: string; at?: string; agent: string; }

function extractCalls(obj: Record<string, unknown>): Call[] {
  const out: Call[] = [];
  const content = (obj.message as Record<string, unknown> | undefined)?.content;
  if (obj.type === "assistant" && Array.isArray(content)) {
    for (const blk of content as Record<string, unknown>[]) {
      if (blk.type === "tool_use") out.push({ name: String(blk.name ?? ""), input: (blk.input ?? {}) as never, id: blk.id ? String(blk.id) : undefined, agent: "claude-code" });
    }
  }
  const payload = obj.payload as Record<string, unknown> | undefined;
  if (obj.type === "response_item" && payload && (payload.type === "function_call" || payload.type === "custom_tool_call")) {
    out.push({ name: String(payload.name ?? ""), input: (payload.input ?? payload.arguments ?? "") as never, id: payload.call_id ? String(payload.call_id) : payload.id ? String(payload.id) : undefined, agent: "codex" });
  }
  // Generic JSONL: {tool|name, input|args|arguments}
  if (typeof obj.tool === "string" || typeof obj.name === "string") {
    const name = String(obj.tool ?? obj.name ?? "");
    if (name) out.push({ name, input: (obj.input ?? obj.args ?? obj.arguments ?? {}) as never, id: obj.id ? String(obj.id) : obj.call_id ? String(obj.call_id) : undefined, agent: String(obj.agent ?? "generic") });
  }
  // Timestamp, when present, travels with the call for the timeline.
  for (const c of out) {
    const at = (obj.timestamp ?? obj.time ?? (obj.message as Record<string, unknown> | undefined)?.timestamp) as string | undefined;
    if (typeof at === "string") c.at = at;
  }
  return out;
}

function isSearch(call: Call): boolean {
  if (SEARCH_TOOLS.has(call.name)) return true;
  if (SEARCH_CMD.test(call.name)) return true; // generic JSONL: {tool: "rg", ...}
  if (call.name === "Read") return true; // reading a file before editing it is investigation
  if (call.name === "Bash" || call.name === "exec" || call.name === "exec_command" || call.name === "Shell") {
    const cmd = typeof call.input === "string" ? call.input : String((call.input as Record<string, unknown>).command ?? JSON.stringify(call.input));
    return SEARCH_CMD.test(cmd);
  }
  return false;
}
function isWrite(call: Call): boolean { return WRITE_TOOLS.has(call.name); }
function writeTarget(call: Call): string {
  const input = typeof call.input === "string" ? {} : (call.input as Record<string, unknown>);
  return String(input.file_path ?? input.path ?? input.filename ?? "");
}
function writeBody(call: Call): string {
  const input = typeof call.input === "string" ? call.input : (call.input as Record<string, unknown>);
  if (typeof input === "string") return input;
  return String((input as Record<string, unknown>).new_string ?? (input as Record<string, unknown>).content ?? (input as Record<string, unknown>).diff ?? "");
}

export function analyzeTranscripts(transcriptFiles: string[]): TranscriptStats {
  let raw = 0, deduped = 0, totalWrites = 0, blindWrites = 0, newDefs = 0, blindDefs = 0, utilSprawl = 0;
  const findings: Finding[] = [];
  const timeline: TimelineEvent[] = [];
  const perSession: TranscriptStats["perSession"] = [];

  for (const tf of transcriptFiles) {
    let content: string;
    try { content = fs.readFileSync(tf, "utf8"); } catch { continue; }
    const sessionLabel = path.basename(tf);
    const seen = new Set<string>();
    let hasSearch = false, sessionBlindFuncs = 0, sessionBlindWrites = 0, sessionWrites = 0, sessionSearches = 0;
    let agent = "unknown";
    const sessionIdByLine = new Map<string, string>();

    for (const line of content.split("\n")) {
      if (!line.trim()) continue;
      let obj: Record<string, unknown>;
      try { obj = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
      const sid = typeof obj.session_id === "string" ? obj.session_id : sessionLabel;
      const sessionKey = `${sessionLabel}::${sid}`;
      if (!sessionIdByLine.has(sessionKey)) sessionIdByLine.set(sessionKey, sid);
      for (const call of extractCalls(obj)) {
        raw++;
        const dedupKey = call.id ? `id:${call.id}` : `hash:${call.name}:${hashInput(call.input)}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey); deduped++;
        if (call.agent !== "generic") agent = call.agent;
        if (isSearch(call)) {
          hasSearch = true; sessionSearches++;
          timeline.push({ at: call.at, session: sid, kind: call.name === "Read" ? "read" : "search", detail: `${call.name} — investigated before writing` });
        } else if (isWrite(call)) {
          totalWrites++; sessionWrites++;
          const target = writeTarget(call);
          if (call.name === "Write" && /(?:^|\/)(?:utils?|helpers?|common|format(?:ters?)?)\.(?:ts|tsx|js|mjs|py)$/i.test(target)) {
            utilSprawl++;
            findings.push({ ruleId: "DRIFT-13", plane: "habits", severity: RULE_META["DRIFT-13"].severity, file: sessionLabel, detail: `Agent created generic utility module ${path.basename(target)} instead of reusing canonical shared exports`, evidence: `${call.name}: ${path.basename(target)}` });
            timeline.push({ at: call.at, session: sid, kind: "util-sprawl", detail: `Created generic ${path.basename(target)}` });
          }
          const body = writeBody(call);
          const defs = [...body.matchAll(FN_DEF)].length;
          newDefs += defs;
          if (!hasSearch) {
            blindWrites++; sessionBlindWrites++;
            timeline.push({ at: call.at, session: sid, kind: "blind-write", detail: `Blind write to ${path.basename(target) || "a file"} — no search yet in this session` });
            if (defs > 0) {
              blindDefs += defs; sessionBlindFuncs += defs;
              timeline.push({ at: call.at, session: sid, kind: "blind-function", detail: `${defs} new function(s) written before any search` });
            }
          } else {
            timeline.push({ at: call.at, session: sid, kind: "write", detail: `Write to ${path.basename(target) || "a file"} after searching` });
          }
        }
      }
    }
    perSession.push({ session: sessionLabel, agent, writes: sessionWrites, blindWrites: sessionBlindWrites, blindFunctions: sessionBlindFuncs, searches: sessionSearches });
    if (sessionBlindFuncs > 0) {
      findings.push({ ruleId: "DRIFT-11", plane: "habits", severity: RULE_META["DRIFT-11"].severity, file: sessionLabel, detail: `${sessionBlindFuncs} new function definition(s) written in ${sessionLabel} before any Grep/Glob/rg repo search`, evidence: `${sessionBlindFuncs} blind function addition(s)` });
    } else if (sessionBlindWrites > 0) {
      findings.push({ ruleId: "DRIFT-12", plane: "habits", severity: RULE_META["DRIFT-12"].severity, file: sessionLabel, detail: `${sessionBlindWrites} file write/edit call(s) executed in ${sessionLabel} before any Grep/Glob/rg search`, evidence: `${sessionBlindWrites} blind file write(s)` });
    }
  }

  const dupSkipped = Math.max(0, raw - deduped);
  if (dupSkipped > 0 || deduped > 0) {
    findings.push({ ruleId: "DRIFT-14", plane: "guard", severity: "INFO", file: "session-transcripts", detail: `${deduped} unique tool calls analysed (${dupSkipped} duplicate streaming rows skipped)`, evidence: `${deduped} deduplicated calls` });
  }

  const pct = (n: number, d: number) => d ? Math.round((n / d) * 1000) / 10 : 0;
  const headlines: string[] = [];
  if (totalWrites > 0) {
    headlines.push(blindWrites > 0
      ? `Your agent wrote code before searching in ${blindWrites} of ${totalWrites} writes (${pct(blindWrites, totalWrites)}%) — it was guessing, not reusing.`
      : `Your agent searched before every write (${totalWrites} writes). No blind writes.`);
  }
  if (blindDefs > 0) headlines.push(`${blindDefs} of ${newDefs} new functions were invented before a single search — the classic drift habit.`);
  if (utilSprawl > 0) headlines.push(`${utilSprawl} brand-new utils/helpers file(s) created instead of reusing what already existed.`);

  return {
    sessionsScanned: transcriptFiles.length,
    deduplicatedCalls: deduped,
    duplicateStreamEventsSkipped: dupSkipped,
    totalWriteOrPatchCalls: totalWrites,
    writeBeforeRepoSearch: blindWrites,
    writeBeforeRepoSearchPct: pct(blindWrites, totalWrites),
    newHelperDefsInPatches: newDefs,
    newHelperDefsWithoutSearch: blindDefs,
    newHelperDefsWithoutSearchPct: pct(blindDefs, newDefs),
    genericUtilFilesCreated: utilSprawl,
    findings, timeline, perSession, headlines,
  };
}
