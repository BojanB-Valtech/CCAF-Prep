/**
 * Mock tools shared by the examples. Swap the executor bodies for real
 * implementations — nothing else in the examples has to change, which is
 * itself the point: the loop does not care what a tool does.
 */
import type { Tool } from "@anthropic-ai/sdk/resources/messages";

export type ToolExecutor = (name: string, input: unknown) => Promise<string>;

export const exampleTools: Tool[] = [
  {
    name: "web_search",
    description: "Search the web for information on a topic.",
    input_schema: { type: "object", properties: { query: { type: "string" } }, required: ["query"] },
  },
];

export const exampleToolExecutor: ToolExecutor = async (name, input) => {
  if (name === "web_search") return `Mock search results for: ${JSON.stringify(input)}`;
  return `Unknown tool: ${name}`;
};
