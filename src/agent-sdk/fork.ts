/**
 * Task Statement 1.3 — fork-based session management.
 *
 * The pattern: do the expensive shared analysis ONCE, then fork that session
 * into N branches that explore divergent approaches. Every branch starts from
 * the identical baseline, so differences between branches are attributable to
 * the approach rather than to one branch having read more than another.
 *
 * Two ways to fork, and they are not interchangeable:
 *   1. options.resume + options.forkSession — resume a session but branch to a
 *      NEW session id instead of continuing the original. The original stays
 *      clean and reusable as a baseline for the next fork.
 *   2. forkSession(id, { upToMessageId }) — create the branch up front, at a
 *      chosen point in the transcript.
 *
 * Without forkSession: true, a plain resume CONTINUES the session, so branch
 * two would inherit branch one's exploration. That contamination is exactly
 * what the pattern exists to prevent.
 */
import { query, type Options } from "@anthropic-ai/claude-agent-sdk";

export interface Branch {
  label: string;
  prompt: string;
}

export interface BranchResult {
  label: string;
  sessionId: string;
  output: string;
}

/** Phase 1 — build the shared baseline once. Returns its session id. */
export async function establishBaseline(
  analysisPrompt: string,
  options: Options = {}
): Promise<{ sessionId: string; summary: string }> {
  let sessionId = "";
  let summary = "";

  for await (const msg of query({ prompt: analysisPrompt, options })) {
    if (msg.type === "system" && msg.subtype === "init") {
      sessionId = msg.session_id;
    }
    if (msg.type === "result" && msg.subtype === "success") {
      summary = msg.result;
    }
  }

  if (!sessionId) throw new Error("No session id returned from baseline run");
  return { sessionId, summary };
}

/**
 * Phase 2 — fork the baseline once per approach.
 *
 * Each call resumes the SAME baselineSessionId with forkSession: true, so each
 * branch gets its own session id and none of them write back into the baseline.
 * They can therefore run concurrently.
 */
export async function exploreBranches(
  baselineSessionId: string,
  branches: Branch[],
  options: Options = {}
): Promise<BranchResult[]> {
  return Promise.all(
    branches.map(async (branch) => {
      let sessionId = "";
      let output = "";

      for await (const msg of query({
        prompt: branch.prompt,
        options: {
          ...options,
          resume: baselineSessionId,
          forkSession: true, // branch instead of continuing
        },
      })) {
        if (msg.type === "system" && msg.subtype === "init") {
          sessionId = msg.session_id;
        }
        if (msg.type === "result" && msg.subtype === "success") {
          output = msg.result;
        }
      }

      console.log(`[fork] "${branch.label}" ran in session ${sessionId}`);
      return { label: branch.label, sessionId, output };
    })
  );
}
