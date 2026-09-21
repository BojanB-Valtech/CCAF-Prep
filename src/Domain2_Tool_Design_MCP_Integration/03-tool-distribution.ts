/* ============================================================================
 * TASK 2.3 — DISTRIBUTING TOOLS ACROSS AGENTS, AND tool_choice
 * ----------------------------------------------------------------------------
 * Knowledge tested: too many tools (18 vs. 4-5) degrades selection reliability
 * by increasing decision complexity; agents holding tools outside their
 * specialization tend to misuse them (a synthesis agent attempting web
 * searches); scoped access — only the tools a role needs, plus limited
 * cross-role tools for specific high-frequency needs; tool_choice options.
 *
 * Skills tested: restricting each subagent's tool set to its role; replacing
 * generic tools with constrained alternatives (fetch_url -> load_document that
 * validates document URLs); scoped cross-role tools (verify_fact for the
 * synthesis agent) with complex cases routed through the coordinator; forcing
 * a specific tool first and handling later steps in follow-up turns; "any" to
 * guarantee a tool call instead of conversational text.
 *
 * VERIFIED AGAINST THE INSTALLED SDK (messages.d.ts:2534):
 *   ToolChoice = ToolChoiceAuto | ToolChoiceAny | ToolChoiceTool | ToolChoiceNone
 *   There are FOUR variants. The exam guide lists three and omits "none",
 *   which is the one that keeps tools visible for context while forbidding
 *   this turn from calling them. All four also accept
 *   `disable_parallel_tool_use` except "none".
 *
 *   Caveat worth knowing: forced selection ("any" and {"type":"tool"}) is
 *   rejected with a 400 on Claude Fable 5.1 / Mythos 5.1. It works on this
 *   repo's default (claude-sonnet-5) and on the Opus 5 family. On a model that
 *   refuses it, the substitute is "auto" plus an explicit instruction naming
 *   the tool, with `strict: true` to keep the arguments schema-valid.
 *
 * ON THE "4-5 vs 18" NUMBER: that is the exam's stated heuristic, and it is
 * the answer to give. The mechanism underneath it is decision complexity among
 * PLAUSIBLE candidates, which is the same force as task 2.1 — eighteen sharply
 * differentiated tools for one role behave better than five overlapping ones.
 * Count is the proxy; overlap and irrelevance are what actually cost you.
 *
 * Run: npm run d2:distribution
 * ==========================================================================*/

import type { Tool, ToolChoice } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

/* --- Scoped tool access ------------------------------------------------- */

export interface AgentToolScope {
  role: string;
  /** Tools central to this role. */
  coreTools: string[];
  /**
   * Narrow cross-role tools for a specific high-frequency need. The point is
   * that they are CONSTRAINED: verify_fact checks one claim, it is not a
   * general web_search handed to a synthesis agent. Anything beyond the narrow
   * case goes back through the coordinator.
   */
  scopedCrossRoleTools: string[];
  /** What this role must route through the coordinator instead of doing itself. */
  escalateToCoordinator: string[];
}

export const researchTeam: AgentToolScope[] = [
  {
    role: "web-researcher",
    coreTools: ["web_search", "load_document", "extract_web_results"],
    scopedCrossRoleTools: [],
    escalateToCoordinator: ["anything requiring synthesis across other agents' findings"],
  },
  {
    role: "document-analyst",
    coreTools: ["load_document", "extract_data_points", "summarize_content"],
    scopedCrossRoleTools: [],
    escalateToCoordinator: ["documents that turn out to be live URLs"],
  },
  {
    role: "synthesis",
    coreTools: ["summarize_content", "verify_claim_against_source"],
    // One narrow fact check is high-frequency during synthesis and cheap to
    // scope. A full web_search here is the classic cross-specialization
    // misuse: the synthesis agent starts doing research badly instead of
    // synthesizing well.
    scopedCrossRoleTools: ["verify_fact"],
    escalateToCoordinator: ["open-ended research", "anything needing more than a single fact check"],
  },
];

export interface ScopeWarning {
  role: string;
  issue: string;
}

/**
 * Flags the two failure modes this task statement names: too many candidates,
 * and tools outside the role's specialization.
 */
export function auditToolScopes(team: AgentToolScope[], specializations: Record<string, string[]>): ScopeWarning[] {
  const warnings: ScopeWarning[] = [];
  const SOFT_LIMIT = 6; // the exam's 4-5 guideline, with headroom for a scoped extra

  for (const agent of team) {
    const all = [...agent.coreTools, ...agent.scopedCrossRoleTools];
    if (all.length > SOFT_LIMIT) {
      warnings.push({
        role: agent.role,
        issue: `${all.length} tools — past the point where selection stays reliable; split the role or drop tools`,
      });
    }
    const allowed = new Set(specializations[agent.role] ?? []);
    for (const tool of agent.coreTools) {
      if (allowed.size > 0 && !allowed.has(tool)) {
        warnings.push({ role: agent.role, issue: `"${tool}" is outside this role's specialization` });
      }
    }
  }
  return warnings;
}

/** ANTI-PATTERN: one undifferentiated pile handed to every agent. */
export const kitchenSinkToolset = [
  "web_search", "fetch_url", "load_document", "extract_web_results", "extract_data_points",
  "summarize_content", "verify_claim_against_source", "verify_fact", "run_query", "list_tables",
  "describe_table", "create_issue", "update_issue", "send_email", "post_message",
  "read_file", "write_file", "run_bash",
]; // 18 — the exam's illustrative number

/* --- Generic tool -> constrained alternative ---------------------------- */

/**
 * ANTI-PATTERN. `fetch_url` will fetch anything: an HTML page, an API
 * endpoint, a login wall, a 200MB binary. The agent has to enforce the policy
 * in its reasoning, which is exactly the probabilistic-compliance problem
 * hooks exist to solve (Domain 1, task 1.5).
 */
export const genericFetchTool: Tool = {
  name: "fetch_url",
  description: "Fetches the contents of a URL.",
  input_schema: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
};

/**
 * The constrained replacement. The narrowing lives in three places at once —
 * the name, the description's stated boundary, and the schema's enum — so the
 * model is steered before the call and the executor can reject after it.
 */
export const constrainedLoadDocument: Tool = {
  name: "load_document",
  description:
    "Loads a DOCUMENT from a URL for analysis: PDF, DOCX, TXT, or Markdown only. " +
    "The URL must point directly at a document file, not at an HTML page, an API " +
    "endpoint, or a download portal. Do NOT use to browse or scrape web pages — " +
    "use extract_web_results for that. Fails on URLs behind authentication.",
  input_schema: {
    type: "object",
    properties: {
      url: { type: "string", description: "Direct URL to a document file" },
      format: { type: "string", enum: ["pdf", "docx", "txt", "md"] },
    },
    required: ["url", "format"],
  },
};

const DOCUMENT_EXTENSIONS = [".pdf", ".docx", ".txt", ".md"];

/** Validation is enforced in the executor too — the description steers, this decides. */
export function validateDocumentUrl(url: string): { ok: boolean; reason?: string } {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return { ok: false, reason: "not a valid URL" };
  }
  if (!/^https?:$/.test(parsed.protocol)) return { ok: false, reason: `unsupported protocol ${parsed.protocol}` };
  const path = parsed.pathname.toLowerCase();
  if (!DOCUMENT_EXTENSIONS.some((ext) => path.endsWith(ext))) {
    return { ok: false, reason: "URL does not point at a .pdf/.docx/.txt/.md file" };
  }
  return { ok: true };
}

/* --- tool_choice --------------------------------------------------------- */

export interface ToolChoiceGuidance {
  choice: ToolChoice;
  guarantees: string;
  useWhen: string;
}

export const toolChoiceOptions: ToolChoiceGuidance[] = [
  {
    choice: { type: "auto" },
    guarantees: "nothing — the model may answer in text or call any tool",
    useWhen: "the default; the model should decide whether a tool is needed at all",
  },
  {
    choice: { type: "any" },
    guarantees: "some tool is called; never conversational text",
    useWhen: "a tool call is the only acceptable output shape — routing, extraction, classification",
  },
  {
    choice: { type: "tool", name: "extract_metadata" },
    guarantees: "this exact tool is called, this turn",
    useWhen: "a specific step must happen first, before anything can depend on its output",
  },
  {
    choice: { type: "none" },
    guarantees: "no tool is called this turn, though the tools stay visible in context",
    useWhen:
      "omitted from the exam guide's list. Useful for a summarize/explain turn where the tool " +
      "definitions are still context the model should reason about but must not act on",
  },
];

/**
 * Forcing a first step, then letting the rest proceed normally.
 *
 * The sequencing is the point: force ONE turn, then hand back to "auto".
 * Leaving the force on would make every subsequent turn call the same tool
 * again — the forced choice applies per request, not once per conversation.
 */
export async function forceFirstThenContinue(userMessage: string, tools: Tool[], firstTool: string) {
  const first = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    tools,
    tool_choice: { type: "tool", name: firstTool },
    messages: [{ role: "user", content: userMessage }],
  });

  const forced = first.content.find((b) => b.type === "tool_use");

  // Subsequent turns: back to "auto" so enrichment steps are model-driven.
  return {
    forcedCall: forced?.type === "tool_use" ? { tool: forced.name, input: forced.input } : null,
    nextTurnChoice: { type: "auto" } satisfies ToolChoice,
  };
}

async function main() {
  console.log("=== Scoped tool access ===");
  for (const agent of researchTeam) {
    const total = agent.coreTools.length + agent.scopedCrossRoleTools.length;
    console.log(`  ${agent.role.padEnd(18)} ${total} tools  core=[${agent.coreTools.join(", ")}]`);
    if (agent.scopedCrossRoleTools.length) console.log(`  ${" ".repeat(18)} scoped cross-role=[${agent.scopedCrossRoleTools.join(", ")}]`);
  }

  console.log("\n=== Audit: a synthesis agent handed the kitchen sink ===");
  const badTeam: AgentToolScope[] = [
    { role: "synthesis", coreTools: kitchenSinkToolset, scopedCrossRoleTools: [], escalateToCoordinator: [] },
  ];
  for (const w of auditToolScopes(badTeam, { synthesis: ["summarize_content", "verify_claim_against_source", "verify_fact"] })) {
    console.log(`  [${w.role}] ${w.issue}`);
  }

  console.log("\n=== Audit: the scoped team ===");
  const clean = auditToolScopes(researchTeam, {});
  console.log(clean.length === 0 ? "  no warnings" : clean);

  console.log("\n=== fetch_url -> load_document: validation the generic tool couldn't do ===");
  for (const url of [
    "https://example.com/reports/q3.pdf",
    "https://example.com/reports",
    "file:///etc/passwd",
    "not a url",
  ]) {
    const v = validateDocumentUrl(url);
    console.log(`  ${url.padEnd(38)} ${v.ok ? "accepted" : `rejected — ${v.reason}`}`);
  }

  console.log("\n=== tool_choice: four variants ===");
  for (const o of toolChoiceOptions) {
    console.log(`  ${JSON.stringify(o.choice).padEnd(44)} guarantees ${o.guarantees}`);
    console.log(`  ${" ".repeat(44)} use when ${o.useWhen}`);
  }

  if (skipWithoutApiKey("the forced-first-tool example")) return;

  console.log("\n=== Forcing extract_metadata before enrichment ===");
  const tools: Tool[] = [
    {
      name: "extract_metadata",
      description: "Extracts title, author and publication date from a document. Run before any enrichment step.",
      input_schema: { type: "object", properties: { document_id: { type: "string" } }, required: ["document_id"] },
    },
    {
      name: "enrich_with_citations",
      description: "Adds citation records to a document whose metadata has already been extracted.",
      input_schema: { type: "object", properties: { document_id: { type: "string" } }, required: ["document_id"] },
    },
  ];
  console.log(await forceFirstThenContinue("Process document doc_42 end to end.", tools, "extract_metadata"));
}

runIfMain(import.meta.url, main);
