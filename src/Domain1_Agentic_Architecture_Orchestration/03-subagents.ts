/* ============================================================================
 * TASK 1.3 — SUBAGENT INVOCATION, CONTEXT PASSING, AgentDefinition, FORKING
 * ----------------------------------------------------------------------------
 * Knowledge tested: the Task/Agent tool as the spawn mechanism (must be in
 * allowedTools); subagents don't auto-inherit parent context; AgentDefinition
 * fields (description, prompt, tools); fork-based session management for
 * divergent exploration from a shared baseline.
 *
 * Skills tested: including complete prior findings in the subagent prompt;
 * structured data separating content from attribution metadata (source
 * URLs, doc names, page numbers); emitting multiple Task calls in ONE
 * response for parallel spawn; goal/quality-criteria prompts over rigid
 * step-by-step procedures.
 *
 * NOTE: exam guide uses "Task tool"; current SDK docs may show "Agent tool"
 * — same mechanism, naming has shifted across SDK versions.
 *
 * This file uses the Agent SDK (`query()`), which runs on your existing
 * Claude Code login — no ANTHROPIC_API_KEY needed.
 *
 * Run: npm run d1:subagents
 * ==========================================================================*/

import { query, type Options, type AgentDefinition } from "@anthropic-ai/claude-agent-sdk";
import { runIfMain } from "../shared/run.js";

/** AgentDefinition example: description drives WHEN the coordinator delegates. */
const codeReviewerAgent: AgentDefinition = {
  description: "Expert code review specialist. Use for quality, security, and maintainability reviews.",
  prompt: `You are a code review specialist focused on security, performance, and maintainability.
Identify concrete issues with file/line references. Do not rewrite the code yourself.`,
  tools: ["Read", "Grep", "Glob"], // read-only — least privilege
  model: "sonnet",
};

const testRunnerAgent: AgentDefinition = {
  description: "Runs the test suite and reports failures with stack traces.",
  prompt: `You run tests and report results. You do not fix failing tests — that's a different agent's job.`,
  tools: ["Bash", "Read"],
  model: "sonnet",
};

/**
 * NOTE (verified against SDK 0.3.278, see README): `allowedTools` is an
 * AUTO-APPROVE list, not an availability gate — a coordinator whose
 * allowedTools omitted Task/Agent still spawned subagents. To actually
 * prevent delegation, use `disallowedTools: ["Agent"]`, which removes the
 * tool from the model's context entirely.
 *
 * Availability has its own option: `tools` (sdk.d.ts:1568) is the positive
 * list — a `string[]`, `[]` to disable every built-in, or
 * `{ type: "preset", preset: "claude_code" }`. `allowedTools`' own doc comment
 * redirects there: "To restrict which tools are available, use the `tools`
 * option instead." So `tools` sets the base set, `disallowedTools` subtracts
 * from it, and `allowedTools` pre-approves whatever survives.
 */
export const subagentOrchestrationOptions: Options = {
  allowedTools: ["Read", "Grep", "Glob", "Task"],
  agents: {
    "code-reviewer": codeReviewerAgent,
    "test-runner": testRunnerAgent,
  },
};

/** Structured data separating content from attribution metadata. */
export interface AttributedSearchResult {
  content: string;
  sourceUrl: string;
  retrievedAt: string;
}
export interface AttributedDocFinding {
  content: string;
  documentName: string;
  pageNumber: number;
}

function formatSearchResult(r: AttributedSearchResult): string {
  // Metadata stays structured and separate from content, so a downstream
  // synthesis subagent can cite precisely instead of guessing or hallucinating.
  return `[SOURCE: ${r.sourceUrl} | retrieved: ${r.retrievedAt}]\n${r.content}`;
}
function formatDocFinding(d: AttributedDocFinding): string {
  return `[SOURCE: ${d.documentName}, p.${d.pageNumber}]\n${d.content}`;
}

/**
 * "Including complete findings from prior agents directly in the
 * subagent's prompt" — nothing is inherited automatically (Task 1.2 + 1.3).
 */
export function buildSynthesisPrompt(
  searchResults: AttributedSearchResult[],
  docFindings: AttributedDocFinding[]
): string {
  return `
Synthesize the following research into a coherent report, citing sources precisely.

## Web search findings
${searchResults.map(formatSearchResult).join("\n\n")}

## Document analysis findings
${docFindings.map(formatDocFinding).join("\n\n")}
`;
}

/**
 * Goal/quality-criteria prompt (adaptive) vs. rigid step-by-step procedure.
 * Step-by-step breaks the moment reality deviates from the script; a
 * subagent given goals + criteria can adapt.
 */
export function buildAdaptiveResearchPrompt(angle: string, goal: string, qualityCriteria: string[]): string {
  return `
Research angle: ${angle}

Goal: ${goal}

Quality criteria:
${qualityCriteria.map((c) => `- ${c}`).join("\n")}

You decide how many searches and what sources are needed to meet this bar.
`;
}

/**
 * Fork-based session management: divergent exploration from a SHARED
 * analysis baseline. Forking branches conversation history, NOT the
 * filesystem — file edits made by a fork are real and visible to any
 * other session in the same directory.
 *
 * Not called by main() — it spends real tokens against your Claude Code
 * session. Import it from a scratch file when you want to watch it run.
 */
export async function forkedExplorationExample() {
  let baselineSessionId: string | undefined;

  for await (const message of query({
    prompt: "Analyze the current auth module architecture in detail.",
    options: { allowedTools: ["Read", "Grep", "Glob"] },
  })) {
    if (message.type === "system" && message.subtype === "init") {
      baselineSessionId = message.session_id;
    }
  }

  // Two forks, same baseline, independent divergent proposals.
  const jwtApproach = query({
    prompt: "Propose a JWT-based refactor of this auth module.",
    options: { resume: baselineSessionId, forkSession: true },
  });
  const oauthApproach = query({
    prompt: "Propose an OAuth2-based refactor of this auth module instead.",
    options: { resume: baselineSessionId, forkSession: true },
  });

  return { baselineSessionId, jwtApproach, oauthApproach };
}

async function main() {
  // Prompt construction is the examinable part and costs nothing to show.
  console.log("=== Context passing: explicit, with attribution kept structured ===");
  console.log(
    buildSynthesisPrompt(
      [
        {
          content: "EU fintech licensing timelines average 9-14 months.",
          sourceUrl: "https://example.org/eu-fintech-2026",
          retrievedAt: "2026-01-14T09:00:00Z",
        },
      ],
      [{ content: "Passporting requires a local establishment.", documentName: "EU-Market-Entry.pdf", pageNumber: 42 }]
    )
  );

  console.log("=== Adaptive prompt: goal + quality criteria, not a script ===");
  console.log(
    buildAdaptiveResearchPrompt("Regulatory risk", "Identify blocking licensing requirements", [
      "Cite primary regulator sources, not summaries",
      "Flag anything that changed after 2025",
    ])
  );

  console.log("=== AgentDefinition routing signals ===");
  for (const [name, def] of Object.entries(subagentOrchestrationOptions.agents ?? {})) {
    console.log(`${name}: ${def.description} (tools: ${def.tools?.join(", ") ?? "inherited"})`);
  }
}

runIfMain(import.meta.url, main);
