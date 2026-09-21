/* ============================================================================
 * TASK 1.7 — SESSION STATE, RESUMPTION, AND FORKING
 * ----------------------------------------------------------------------------
 * Knowledge tested: named session resumption (--resume); fork_session for
 * divergent branches from a shared baseline; informing a resumed session
 * about file changes for TARGETED re-analysis; why a fresh session + summary
 * beats resuming with stale tool results.
 *
 * Skills tested: named --resume across work sessions; fork_session for
 * parallel exploration (e.g., comparing strategies); choosing resume vs.
 * fresh-with-summary; informing a resumed session of specific file changes
 * rather than forcing full re-exploration.
 *
 * Agent SDK only — runs on your Claude Code login, no ANTHROPIC_API_KEY.
 *
 * Run: npm run d1:sessions
 * ==========================================================================*/

import { query } from "@anthropic-ai/claude-agent-sdk";
import { runIfMain } from "../shared/run.js";

// name -> sessionId. The CLI supports naming sessions directly
// ($ claude --name "..." / claude --resume "<name>"); the SDK doesn't have
// a first-class "name" option, so this registry mirrors that convenience.
const sessionRegistry = new Map<string, string>();

export async function startNamedInvestigation(name: string, prompt: string): Promise<string> {
  let sessionId: string | undefined;
  for await (const message of query({ prompt, options: { allowedTools: ["Read", "Grep", "Glob"] } })) {
    if (message.type === "system" && message.subtype === "init") sessionId = message.session_id;
  }
  sessionRegistry.set(name, sessionId!);
  return sessionId!;
}

export async function resumeNamedInvestigation(name: string, followUp: string) {
  const sessionId = sessionRegistry.get(name);
  if (!sessionId) throw new Error(`No session registered under name "${name}"`);
  return query({ prompt: followUp, options: { resume: sessionId, allowedTools: ["Read", "Grep", "Glob"] } });
}

/**
 * Inform a resumed session about specific file changes — enables TARGETED
 * re-analysis instead of forcing full re-exploration of everything.
 */
export async function resumeWithChangeNotice(
  sessionId: string,
  changedFiles: { path: string; changeSummary: string }[]
) {
  const notice = changedFiles.map((f) => `- ${f.path}: ${f.changeSummary}`).join("\n");
  return query({
    prompt: `
Before continuing: the following files changed since your last analysis of
them in this session. Re-read and re-analyze ONLY these files — treat
everything else in your prior analysis as still valid.

${notice}
`,
    options: { resume: sessionId, allowedTools: ["Read", "Grep", "Glob"] },
  });
}

export interface SessionHealthCheck {
  turnCount: number;
  ageMinutes: number;
  knownStaleFiles: string[];
}

/**
 * Decision heuristic: resume when prior context is mostly valid; start
 * fresh with a curated summary when the transcript is large/old/stale —
 * a hand-written summary is smaller, curated, and avoids the model
 * anchoring on outdated tool-result specifics buried in a long transcript.
 */
export function shouldResumeOrStartFresh(health: SessionHealthCheck): "resume" | "fresh" {
  const transcriptTooLarge = health.turnCount > 60;
  const tooOld = health.ageMinutes > 240;
  const heavilyStale = health.knownStaleFiles.length > 5;
  return transcriptTooLarge || tooOld || heavilyStale ? "fresh" : "resume";
}

export async function startFreshWithSummary(priorFindings: string, remainingTask: string) {
  return query({
    prompt: `
Prior investigation summary (verified still accurate):
${priorFindings}

Continue from here: ${remainingTask}
`,
    options: { allowedTools: ["Read", "Grep", "Glob"] },
  });
}

async function main() {
  // The heuristic is the examinable part and needs no live session.
  const cases: Array<[string, SessionHealthCheck]> = [
    ["short and recent", { turnCount: 12, ageMinutes: 20, knownStaleFiles: ["src/a.ts"] }],
    ["long transcript", { turnCount: 80, ageMinutes: 20, knownStaleFiles: [] }],
    ["stale on disk", { turnCount: 10, ageMinutes: 30, knownStaleFiles: "abcdef".split("") }],
    ["old session", { turnCount: 10, ageMinutes: 300, knownStaleFiles: [] }],
  ];
  for (const [label, health] of cases) {
    console.log(`${label.padEnd(18)} -> ${shouldResumeOrStartFresh(health)}`);
  }

  console.log(
    "\nstartNamedInvestigation / resumeWithChangeNotice / startFreshWithSummary spend real\n" +
      "tokens against your Claude Code session — import them from a scratch file to watch them run."
  );
}

runIfMain(import.meta.url, main);
