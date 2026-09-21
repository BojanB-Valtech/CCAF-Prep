/**
 * Forcing structured output.
 *
 * JSON.parse() on free-form assistant text is brittle — the model may wrap
 * it in prose or a ```json fence. Defining a tool and setting
 * tool_choice to that tool guarantees a schema-shaped object back.
 */
import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "./config.js";

export async function askJson<T>(
  prompt: string,
  schema: Tool["input_schema"],
  maxTokens = 1024
): Promise<T> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: maxTokens,
    tools: [
      {
        name: "respond",
        description: "Return the structured response.",
        input_schema: schema,
      },
    ],
    tool_choice: { type: "tool", name: "respond" },
    messages: [{ role: "user", content: prompt }],
  });

  const block = response.content.find((b) => b.type === "tool_use");
  if (!block || block.type !== "tool_use") {
    throw new Error("Model did not return the forced tool_use block");
  }
  return block.input as T;
}
