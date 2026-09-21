/**
 * Example tools. Swap the executor bodies for real implementations
 * (fetch to a search API, a DB query, etc.) — the loop code is unchanged.
 */
import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import type { ToolExecutor } from "./agentic-loop.js";

export const exampleTools: Tool[] = [
  {
    name: "web_search",
    description: "Search the web for information on a topic.",
    input_schema: {
      type: "object",
      properties: { query: { type: "string", description: "The search query." } },
      required: ["query"],
    },
  },
  {
    name: "calculator",
    description: "Evaluate a basic arithmetic expression, e.g. '1200 * 0.07'.",
    input_schema: {
      type: "object",
      properties: { expression: { type: "string" } },
      required: ["expression"],
    },
  },
];

export const exampleToolExecutor: ToolExecutor = async (name, input) => {
  const args = input as Record<string, string>;
  console.log(`  [tool] ${name}(${JSON.stringify(input)})`);

  switch (name) {
    case "web_search":
      // Replace with a real search implementation.
      return `Mock search results for "${args.query}": [1] Example source A (2026). [2] Example source B (2025).`;

    case "calculator": {
      if (!/^[\d\s+\-*/().]+$/.test(args.expression)) {
        throw new Error("Expression contains unsupported characters");
      }
      return String(Function(`"use strict"; return (${args.expression});`)());
    }

    default:
      throw new Error(`Unknown tool: ${name}`);
  }
};
