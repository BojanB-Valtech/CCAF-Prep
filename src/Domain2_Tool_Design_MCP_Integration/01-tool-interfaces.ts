/* ============================================================================
 * TASK 2.1 — TOOL INTERFACES: CLEAR DESCRIPTIONS AND BOUNDARIES
 * ----------------------------------------------------------------------------
 * Knowledge tested: the description is the PRIMARY mechanism the model uses to
 * select a tool; minimal descriptions make selection among similar tools
 * unreliable; descriptions should carry input formats, example queries, edge
 * cases and boundaries; ambiguous or overlapping descriptions cause misrouting;
 * system-prompt wording is keyword-sensitive and can create unintended tool
 * associations.
 *
 * Skills tested: differentiating each tool's purpose/inputs/outputs and when to
 * use it over a neighbour; renaming to remove functional overlap; splitting a
 * generic tool into purpose-specific tools with defined contracts; reviewing
 * system prompts for keyword-sensitive instructions.
 *
 * The underlying fact: at selection time the model sees name + description +
 * input_schema and nothing else. It cannot read your source, your intent, or
 * the team's tribal knowledge. A vague description is not a small risk of
 * confusion — it is a structural cause of misrouting.
 *
 * Run: npm run d2:tools
 * ==========================================================================*/

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

/* --- ANTI-PATTERN: near-identical descriptions -------------------------- */

/**
 * Two tools, one job description. Asked to "analyze this PDF", the model has
 * nothing to separate them: neither says what input it expects, and neither
 * says when the OTHER one is the right choice. This is a coin flip, not a
 * routing decision.
 */
export const overlappingTools: Tool[] = [
  {
    name: "analyze_content",
    description: "Analyzes content and returns insights.",
    input_schema: { type: "object", properties: { input: { type: "string" } } },
  },
  {
    name: "analyze_document",
    description: "Analyzes a document and returns insights.",
    input_schema: { type: "object", properties: { input: { type: "string" } } },
  },
];

/* --- FIX 1: rename + scope the description ------------------------------ */

/**
 * Three things changed, and all three matter:
 *  1. The NAME carries scope (extract_web_results) instead of a generic verb.
 *  2. Each description rules the other one OUT. Saying what a tool is for is
 *     not enough when a plausible neighbour exists — it has to say what it is
 *     NOT for, and name the alternative.
 *  3. The SCHEMA encodes the boundary (url vs. file_path), so the shape of the
 *     input reinforces the distinction the prose draws.
 */
export const disambiguatedTools: Tool[] = [
  {
    name: "extract_web_results",
    description:
      "Extracts structured data from live web pages (HTML content fetched via URL). " +
      "Use this for content that exists on the internet right now — news articles, " +
      "product pages, search result pages. Input must be a URL, not raw text or a " +
      "file path. Do NOT use for uploaded documents or PDFs — use extract_document_data instead.",
    input_schema: {
      type: "object",
      properties: {
        url: { type: "string", description: "Full URL of the web page to extract from" },
      },
      required: ["url"],
    },
  },
  {
    name: "extract_document_data",
    description:
      "Extracts structured data from an already-uploaded document file (PDF, DOCX, TXT). " +
      "Use this when the user has attached or referenced a file, NOT a live URL. " +
      "Do NOT use for web pages — use extract_web_results instead.",
    input_schema: {
      type: "object",
      properties: {
        file_path: { type: "string", description: "Path to the uploaded document" },
      },
      required: ["file_path"],
    },
  },
];

/* --- FIX 2: split a generic tool into purpose-specific tools ------------- */

/**
 * One tool, three unrelated jobs, separated only by an "instruction" string
 * the model has to infer a mode from. The disambiguation problem has not been
 * solved, only hidden inside the parameters of a single tool.
 */
export const genericTool: Tool = {
  name: "analyze_document",
  description: "Analyzes a document — can extract data, summarize, or verify claims.",
  input_schema: {
    type: "object",
    properties: { document: { type: "string" }, instruction: { type: "string" } },
  },
};

/**
 * Split into three narrow contracts. Each description now carries purpose,
 * when-to-use-it contrasted against the siblings, and an example query that
 * anchors the model to a concrete phrasing pattern.
 */
export const splitTools: Tool[] = [
  {
    name: "extract_data_points",
    description:
      "Extracts specific structured data points (numbers, dates, named entities) from " +
      "a document into a defined schema. Use when the user wants discrete facts pulled " +
      "out, not a narrative summary. Example: 'What was the Q3 revenue figure in this report?'",
    input_schema: {
      type: "object",
      properties: {
        document: { type: "string" },
        fields_to_extract: { type: "array", items: { type: "string" } },
      },
      required: ["document", "fields_to_extract"],
    },
  },
  {
    name: "summarize_content",
    description:
      "Produces a condensed narrative summary of a document's overall content. Use when " +
      "the user wants the gist, not specific data points. Example: 'What is this report about?'",
    input_schema: {
      type: "object",
      properties: { document: { type: "string" }, max_length_words: { type: "number" } },
      required: ["document"],
    },
  },
  {
    name: "verify_claim_against_source",
    description:
      "Checks whether a SPECIFIC claim or statement is supported by a given source document. " +
      "Use only when the user has stated a claim to fact-check against the document — not for " +
      "general extraction or summarization. Example: 'Does this report actually say revenue grew 20%?'",
    input_schema: {
      type: "object",
      properties: { document: { type: "string" }, claim: { type: "string" } },
      required: ["document", "claim"],
    },
  },
];

/* --- System-prompt keyword sensitivity ---------------------------------- */

/**
 * Even with good descriptions, a system prompt can tip selection by accident.
 * Repeating a word that also appears in a tool NAME gives that tool gravity it
 * was never meant to have — the system prompt ends up competing with the tool
 * descriptions for influence over routing.
 */
export const keywordLeakingSystemPrompt = `
You are a research assistant. When users ask you to "analyze" something,
always be thorough and detailed in your response.
`;

/** Defers tool selection to the descriptions instead of echoing tool-name keywords. */
export const neutralSystemPrompt = `
You are a research assistant. Use the available tools' descriptions to
select the correct one for each request — each tool's description
specifies exactly when it applies.
`;

/**
 * Review check for this failure mode: any token that appears both in the
 * system prompt and in a tool's name is a candidate for rewording the prompt
 * or renaming the tool.
 */
export function findKeywordCollisions(systemPrompt: string, tools: Tool[]): string[] {
  const promptWords = new Set(systemPrompt.toLowerCase().match(/[a-z]{4,}/g) ?? []);
  const collisions = new Set<string>();
  for (const tool of tools) {
    for (const part of tool.name.toLowerCase().split(/[^a-z]+/)) {
      if (part.length >= 4 && promptWords.has(part)) collisions.add(`${part} (in ${tool.name})`);
    }
  }
  return [...collisions];
}

/* --- Description quality checklist -------------------------------------- */

export interface DescriptionAudit {
  toolName: string;
  missing: string[];
}

/**
 * Heuristic audit of the five things a description should answer: purpose,
 * input format, when-to-use-vs-neighbours, an example query, and boundaries.
 *
 * Deliberately crude — it looks for surface signals, not meaning. Treat a
 * clean result as "nothing obviously absent", never as "this description is
 * good"; only reading it against its neighbours tells you that.
 */
export function auditDescription(tool: Tool): DescriptionAudit {
  const d = tool.description ?? "";
  const missing: string[] = [];

  if (d.length < 60) missing.push("purpose (description is too short to say much)");
  if (!/\b(url|file|path|text|json|id|schema|format|must be)\b/i.test(d))
    missing.push("input format (semantic expectations, not just the JSON type)");
  if (!/\b(do not use|don't use|not for|instead|rather than|use .* when)\b/i.test(d))
    missing.push("boundary vs. neighbouring tools ('do NOT use for X — use Y instead')");
  if (!/\bexample\b|\be\.g\./i.test(d)) missing.push("example query");
  if (!/\b(only|not|limit|max|requires|cannot|does not)\b/i.test(d))
    missing.push("edge cases / limits");

  return { toolName: tool.name, missing };
}

/* --- Live routing experiment -------------------------------------------- */

/**
 * Asks the model to route one request against a tool set and reports which
 * tool it picked. Run it against `overlappingTools` and then
 * `disambiguatedTools` to watch the description do the work.
 */
export async function observeRouting(userMessage: string, tools: Tool[], system?: string) {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    system,
    tools,
    tool_choice: { type: "any" }, // force a selection so we always see a routing decision
    messages: [{ role: "user", content: userMessage }],
  });
  const call = response.content.find((b) => b.type === "tool_use");
  return call?.type === "tool_use" ? { tool: call.name, input: call.input } : { tool: null, input: null };
}

async function main() {
  console.log("=== Description audit: overlapping pair ===");
  for (const tool of overlappingTools) console.log(auditDescription(tool));

  console.log("\n=== Description audit: disambiguated pair ===");
  for (const tool of disambiguatedTools) console.log(auditDescription(tool));

  console.log("\n=== System-prompt keyword collisions ===");
  console.log("leaking:", findKeywordCollisions(keywordLeakingSystemPrompt, overlappingTools));
  console.log("neutral:", findKeywordCollisions(neutralSystemPrompt, overlappingTools));

  if (skipWithoutApiKey("the live routing experiment")) return;

  // Same request, same model, two tool sets. Routing against the overlapping
  // pair is not reproducible by construction — that is the finding.
  const request = "Pull the pricing table out of https://example.com/pricing";
  console.log("\n=== Live routing: overlapping (run twice — answers may differ) ===");
  console.log(await observeRouting(request, overlappingTools));
  console.log(await observeRouting(request, overlappingTools));

  console.log("\n=== Live routing: disambiguated ===");
  console.log(await observeRouting(request, disambiguatedTools));
}

runIfMain(import.meta.url, main);
