/* ============================================================================
 * TASK 1.1 — AGENTIC LOOP LIFECYCLE
 * ----------------------------------------------------------------------------
 * Knowledge tested: sending requests, inspecting stop_reason ("tool_use" vs
 * "end_turn"), executing tools, returning results for the next iteration.
 * Model-driven decision-making vs. pre-configured decision trees.
 *
 * Skills tested: loop continues on "tool_use", terminates on "end_turn";
 * tool results appended to conversation history between iterations.
 *
 * ANTI-PATTERNS (do not do these — common exam distractors):
 *   - Parsing assistant text ("I'm done") to decide termination
 *   - Using an iteration cap as the PRIMARY stopping mechanism
 *   - Treating the presence of a text block as a completion signal
 *     (Claude can emit text AND tool_use in the same turn)
 *
 * Run: npm run d1:loop
 * ==========================================================================*/

import type {
  MessageParam,
  Tool,
  ToolUseBlock,
  ContentBlockParam,
} from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL, MAX_ITERATIONS } from "../shared/config.js";
import { exampleTools, exampleToolExecutor, type ToolExecutor } from "./tools.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

export type { ToolExecutor };

/**
 * Core agentic loop. Control flow is driven ENTIRELY by stop_reason.
 * MAX_ITERATIONS is a safety net (secondary control), never the primary
 * stopping mechanism — a healthy loop exits via end_turn well before it.
 */
export async function runAgenticLoop(
  initialMessages: MessageParam[],
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<string> {
  const messages: MessageParam[] = [...initialMessages];

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      tools,
      messages,
    });

    // Append the assistant turn so Claude sees its own prior reasoning /
    // tool calls on the next iteration — this IS "adding results to
    // conversation history so the model can incorporate new information."
    messages.push({ role: "assistant", content: response.content });

    if (response.stop_reason === "end_turn") {
      const textBlock = response.content.find((b) => b.type === "text");
      return textBlock?.type === "text" ? textBlock.text : "";
    }

    if (response.stop_reason === "tool_use") {
      // Handles parallel tool_use blocks — a single response can request
      // more than one tool call (see also Task 1.3, parallel Task calls).
      const toolUseBlocks = response.content.filter(
        (b): b is ToolUseBlock => b.type === "tool_use"
      );

      const toolResults: ContentBlockParam[] = await Promise.all(
        toolUseBlocks.map(async (block) => ({
          type: "tool_result" as const,
          tool_use_id: block.id,
          content: await toolExecutor(block.name, block.input),
        }))
      );

      // Tool results are returned as a USER-role message, matched by
      // tool_use_id — this is the concrete mechanism behind "returning
      // results for the next iteration."
      messages.push({ role: "user", content: toolResults });
      continue;
    }

    if (response.stop_reason === "max_tokens") {
      throw new Error("Response truncated at max_tokens — increase max_tokens or handle continuation.");
    }

    throw new Error(`Unhandled stop_reason: ${response.stop_reason}`);
  }

  // Escape hatch — reaching this indicates abnormal behavior, not a
  // designed outcome. Log/alert on this in production.
  throw new Error(`Agentic loop hit MAX_ITERATIONS (${MAX_ITERATIONS}) without end_turn`);
}

/** Convenience wrapper for a single string user message. */
export async function runAgenticLoopFromString(
  userMessage: string,
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<string> {
  return runAgenticLoop([{ role: "user", content: userMessage }], tools, toolExecutor);
}

async function main() {
  if (skipWithoutApiKey("1.1 agentic loop")) return;

  const answer = await runAgenticLoopFromString(
    "Search for the current state of EU fintech licensing, then summarize it in two sentences.",
    exampleTools,
    exampleToolExecutor
  );
  console.log(answer);
}

runIfMain(import.meta.url, main);
