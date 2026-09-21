/**
 * Task Statement 1.3 — spawning subagents with the Task tool.
 */
import { query, type Options, type SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { researchAgents } from "./agents.js";

/**
 * A coordinator prompt that specifies GOALS and QUALITY CRITERIA rather than
 * a step-by-step procedure.
 *
 * Why this matters for the exam: procedural prompts ("first call web-researcher,
 * then call document-analyst, then...") make the coordinator a hardcoded
 * pipeline and strip the subagents of adaptability — they cannot widen a
 * search that comes back thin, or skip a step that turns out irrelevant.
 * Stating the goal and the bar for "good" lets the model decide the route.
 *
 * Note the explicit instruction to emit parallel Task calls in ONE response.
 * Independent subagents dispatched across separate turns serialize for no
 * reason, and each extra turn re-sends the whole coordinator context.
 */
export const COORDINATOR_PROMPT = `
You are a research coordinator. You delegate to specialist subagents using the
Task tool; you do not research directly.

GOAL
Answer the user's research question well enough that a decision-maker could act
on it without going back to the sources themselves.

QUALITY CRITERIA (what "done" means)
- Every material claim carries a source: a URL with a date, or a file path with
  a line or page reference.
- Where credible sources disagree, the disagreement is reported, not averaged away.
- Gaps are stated explicitly. An honest "no reliable source found for X" beats a
  confident guess.
- The answer distinguishes what is established from what is projected.

HOW TO DELEGATE
- Choose subagents by what the question actually needs. A narrow factual question
  may need one; a broad one may need several. Using every available subagent on
  every question is a failure mode, not thoroughness.
- Plan your FULL set of subagents before dispatching any of them, then emit every
  independent Task call in a SINGLE response so they run in parallel. Dispatching
  one, reading its result, then dispatching the next is a defect: it serializes
  work that had no dependency and re-sends your whole context on every turn.
  Sequential dispatch is correct ONLY when a later subagent genuinely needs an
  earlier one's output — synthesis is the usual case. Research fan-out is not.
- Each subagent starts with NO context beyond the prompt you give it. It cannot
  see this conversation, the user's question, or any sibling's findings. Write
  every Task prompt so it stands completely alone.
- Give each subagent a distinct, non-overlapping slice so findings do not duplicate.
- When you delegate synthesis, paste the prior agents' complete findings —
  claims, verbatim evidence, and sources — into that Task prompt. The synthesis
  agent has no research tools and cannot recover anything you leave out.
`.trim();

export const coordinatorOptions: Options = {
  systemPrompt: COORDINATOR_PROMPT,

  // Subagent spawning, and what actually controls it.
  //
  // The spawn tool is emitted as a tool_use block named "Agent" (SDK 0.3.278)
  // — verified against the live stream, not assumed. Older material calls it
  // "Task"; keep both in mind when matching block names.
  //
  // Two knobs that are easy to conflate:
  //   allowedTools    — AUTO-APPROVE list. It does NOT make a tool available.
  //                     Measured: a coordinator with allowedTools omitting
  //                     Task/Agent still spawned subagents fine.
  //   disallowedTools — AVAILABILITY. Measured: disallowedTools: ["Agent"]
  //                     removes the tool from context and the coordinator
  //                     cannot spawn at all. (AgentDefinition.tools is the
  //                     same kind of knob, scoped to one subagent.)
  //
  // So allowedTools earns its place here for a different reason: the tools the
  // SUBAGENTS reach for need auto-approval too. In a non-interactive run there
  // is nobody to answer a permission prompt, so anything unlisted gets denied
  // and the subagent reports back empty-handed.
  allowedTools: ["Task", "Agent", "WebSearch", "WebFetch", "Read", "Glob", "Grep"],

  agents: researchAgents,
  model: "opus",
  maxTurns: 30,
};

/**
 * Run the coordinator, logging subagent activity as it happens.
 *
 * `parent_tool_use_id` is the observability hook: frames from a subagent carry
 * the id of the Task tool_use that spawned them, while the coordinator's own
 * frames have it set to null. Counting distinct ids tells you how many
 * subagents actually ran — and whether they ran in parallel.
 */
export async function runCoordinator(researchQuestion: string): Promise<string> {
  const spawned = new Set<string>();
  let answer = "";

  for await (const msg of query({ prompt: researchQuestion, options: coordinatorOptions })) {
    logSubagentActivity(msg, spawned);

    if (msg.type === "result") {
      if (msg.subtype !== "success") {
        throw new Error(`Coordinator failed: ${msg.subtype}`);
      }
      answer = msg.result;
    }
  }

  console.log(`\n[coordinator] subagents spawned: ${spawned.size}`);
  return answer;
}

function logSubagentActivity(msg: SDKMessage, spawned: Set<string>): void {
  if (msg.type !== "assistant") return;

  if (msg.parent_tool_use_id) {
    spawned.add(msg.parent_tool_use_id);
    return;
  }

  // Coordinator turn — count Task blocks to see the parallel dispatch.
  const taskCalls = msg.message.content.filter(
    (b) => b.type === "tool_use" && (b.name === "Agent" || b.name === "Task")
  );
  if (taskCalls.length > 0) {
    console.log(`[coordinator] dispatching ${taskCalls.length} Task call(s) in one response`);
    for (const call of taskCalls) {
      if (call.type === "tool_use") {
        const input = call.input as { subagent_type?: string; description?: string };
        console.log(`  -> ${input.subagent_type ?? "?"}: ${input.description ?? ""}`);
      }
    }
  }
}
