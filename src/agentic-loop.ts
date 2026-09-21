/**
 * Task Statement 1.1 — Agentic loop lifecycle.
 */
import type {
  MessageParam,
  Tool,
  ToolUseBlock,
  ContentBlockParam,
  Message,
} from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL, MAX_ITERATIONS } from "./config.js";

export type ToolExecutor = (name: string, input: unknown) => Promise<string>;

/** Concatenate every text block, not just the first one. */
export function textOf(response: Message): string {
  return response.content
    .filter((b) => b.type === "text")
    .map((b) => (b.type === "text" ? b.text : ""))
    .join("\n")
    .trim();
}

/**
 * Core agentic loop.
 *
 * Loop control is driven ENTIRELY by stop_reason:
 *   - "tool_use"  -> execute requested tool(s), append results, continue
 *   - "end_turn"  -> terminal state, return final text
 *
 * MAX_ITERATIONS is a safety net (secondary control), never the primary
 * stopping mechanism. We never parse assistant text to decide termination,
 * and we never treat the presence of a text block as a completion signal
 * (Claude can emit text alongside a tool_use in the same turn).
 */
export async function runAgenticLoop(
  initialMessages: MessageParam[],
  tools: Tool[],
  toolExecutor: ToolExecutor,
  system?: string
): Promise<string> {
  const messages: MessageParam[] = [...initialMessages];

  for (let i = 0; i < MAX_ITERATIONS; i++) {
    const response = await client.messages.create({
      model: MODEL,
      max_tokens: 1024,
      ...(system ? { system } : {}),
      tools,
      messages,
    });

    // Always append the assistant turn so Claude sees its own prior
    // reasoning/tool calls on the next iteration.
    messages.push({ role: "assistant", content: response.content });

    switch (response.stop_reason) {
      case "end_turn":
      case "stop_sequence":
        return textOf(response);

      case "tool_use": {
        const toolUseBlocks = response.content.filter(
          (b): b is ToolUseBlock => b.type === "tool_use"
        );

        // Execute all requested tools (handles parallel tool_use blocks).
        const toolResults: ContentBlockParam[] = await Promise.all(
          toolUseBlocks.map(async (block) => {
            try {
              return {
                type: "tool_result" as const,
                tool_use_id: block.id,
                content: await toolExecutor(block.name, block.input),
              };
            } catch (err) {
              // Surface the failure to Claude rather than killing the loop —
              // it can retry with different input or route around the tool.
              return {
                type: "tool_result" as const,
                tool_use_id: block.id,
                is_error: true,
                content: err instanceof Error ? err.message : String(err),
              };
            }
          })
        );

        // Tool results go back in as a USER-role message.
        messages.push({ role: "user", content: toolResults });
        continue;
      }

      // Server-side tool (e.g. web_search) paused the turn; resend as-is.
      case "pause_turn":
        continue;

      case "max_tokens":
        throw new Error(
          "Response truncated at max_tokens. Increase max_tokens or handle continuation."
        );

      default:
        throw new Error(`Unhandled stop_reason: ${response.stop_reason}`);
    }
  }

  // Escape hatch, not expected behavior in normal operation.
  throw new Error(
    `Agentic loop hit MAX_ITERATIONS (${MAX_ITERATIONS}) without reaching end_turn`
  );
}

/** Convenience wrapper for a single string user message. */
export async function runAgenticLoopFromString(
  userMessage: string,
  tools: Tool[],
  toolExecutor: ToolExecutor,
  system?: string
): Promise<string> {
  return runAgenticLoop([{ role: "user", content: userMessage }], tools, toolExecutor, system);
}
