/**
 * Task Statement 1.3 — AgentDefinition configuration.
 *
 * Each subagent type declares three things that matter for the exam:
 *   description — natural language telling the COORDINATOR when to pick this
 *                 agent. This is the routing signal; the coordinator model
 *                 reads it to decide delegation. Vague description => bad routing.
 *   prompt      — the subagent's system prompt (its standing role/constraints).
 *   tools       — tool restriction. OMITTING IT INHERITS ALL PARENT TOOLS,
 *                 which is rarely what you want for a subagent. Note that
 *                 none of these include "Task": subagents cannot spawn
 *                 subagents of their own, so the topology stays hub-and-spoke.
 */
import type { AgentDefinition } from "@anthropic-ai/claude-agent-sdk";

export const researchAgents: Record<string, AgentDefinition> = {
  "web-researcher": {
    description:
      "Gathers current information from the public web. Use for market data, " +
      "news, vendor claims, and anything published after the model's cutoff. " +
      "Do NOT use for reading local files.",
    tools: ["WebSearch", "WebFetch"],
    prompt: [
      "You are a web researcher. Gather primary sources, not summaries of summaries.",
      "For every claim you report, capture the source URL and publication date.",
      "If sources disagree, report the disagreement rather than resolving it yourself.",
    ].join("\n"),
    model: "sonnet",
  },

  "document-analyst": {
    description:
      "Reads and extracts findings from local files in the repository. Use for " +
      "contracts, specs, reports, and code already on disk. Does not access the network.",
    tools: ["Read", "Glob", "Grep"],
    prompt: [
      "You are a document analyst. Extract findings from local files only.",
      "For every finding, record the file path and the line or page it came from.",
      "Quote exactly. Do not paraphrase a figure or a contractual term.",
    ].join("\n"),
    model: "sonnet",
  },

  synthesizer: {
    description:
      "Combines findings that have ALREADY been gathered into one answer. " +
      "Use only after research agents have reported. Performs no research itself.",
    // No research tools at all — this agent must work from the prompt it is
    // given. That restriction is what forces explicit context passing.
    tools: [],
    prompt: [
      "You synthesize findings collected by other agents.",
      "You have no research tools: work only from what is in your prompt.",
      "Preserve attribution — every claim keeps the source it arrived with.",
      "Where the supplied findings conflict or leave a gap, say so explicitly.",
    ].join("\n"),
    model: "opus",
  },
};
