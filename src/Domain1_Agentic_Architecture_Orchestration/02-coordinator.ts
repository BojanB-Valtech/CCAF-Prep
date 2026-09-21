/* ============================================================================
 * TASK 1.2 — COORDINATOR-SUBAGENT ORCHESTRATION (hub-and-spoke)
 * ----------------------------------------------------------------------------
 * Knowledge tested: hub-and-spoke architecture (coordinator manages ALL
 * inter-subagent communication, error handling, routing); subagents have
 * isolated context (no automatic inheritance); coordinator's role in
 * decomposition, delegation, aggregation, and dynamic subagent selection.
 * Risk of overly narrow decomposition causing incomplete coverage.
 *
 * Skills tested: dynamic subagent selection (not always the full pipeline);
 * partitioning scope to avoid duplication; iterative refinement loop
 * (evaluate coverage -> targeted re-delegation -> re-synthesize); routing
 * ALL subagent communication through the coordinator.
 *
 * Run: npm run d1:coordinator
 * ==========================================================================*/

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { exampleTools, exampleToolExecutor, type ToolExecutor } from "./tools.js";
import { runAgenticLoopFromString } from "./01-agentic-loop.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

export interface SubagentBrief {
  agentRole: string;
  taskDescription: string; // must be fully self-contained — see Task 1.3
  outputFormat: string;
  sourceScope?: string;
}

export interface SubagentResult {
  agentRole: string;
  content: string;
  success: boolean;
  error?: string;
}

export interface CoverageEvaluation {
  sufficient: boolean;
  followUpBriefs: SubagentBrief[];
}

/**
 * Invoke a single subagent. IMPORTANT (Task 1.2 + 1.3): subagents do NOT
 * inherit the coordinator's conversation history automatically. `messages`
 * starts fresh — a subagent is architecturally just another call to
 * runAgenticLoop, not a special construct.
 */
export async function invokeSubagent(
  brief: SubagentBrief,
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<SubagentResult> {
  const prompt = [
    `You are operating as: ${brief.agentRole}`,
    `Task: ${brief.taskDescription}`,
    brief.sourceScope ? `Scope: ${brief.sourceScope}` : "",
    `Return your result in this format: ${brief.outputFormat}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  try {
    const content = await runAgenticLoopFromString(prompt, tools, toolExecutor);
    return { agentRole: brief.agentRole, content, success: true };
  } catch (err) {
    // Failures are isolated to this subagent — the COORDINATOR decides
    // what happens next (retry, drop, degrade, surface to user). This is
    // "consistent error handling" routed through the hub, not scattered
    // across subagents.
    return {
      agentRole: brief.agentRole,
      content: "",
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Coordinator step: dynamically select which subagents are needed.
 * Model-driven decision, NOT a hardcoded pipeline that always invokes
 * every available subagent regardless of query complexity.
 */
export async function selectSubagents(
  query_: string,
  availableSubagents: readonly string[]
): Promise<string[]> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [
      {
        role: "user",
        content:
          `Query: "${query_}"\n\nAvailable specialist subagents: ${availableSubagents.join(", ")}.\n` +
          `Return ONLY a JSON array of subagent names actually needed. A simple query may ` +
          `need just one (or none, if answerable directly).`,
      },
    ],
  });
  const text = response.content.find((b) => b.type === "text");
  return JSON.parse(text?.type === "text" ? text.text : "[]");
}

/**
 * Coordinator step: partition scope across subagents so findings don't
 * duplicate (distinct subtopics / source types per agent).
 */
export async function partitionResearch(
  query_: string,
  subagentRoles: string[]
): Promise<SubagentBrief[]> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content:
          `Query: "${query_}"\nSubagents to use: ${subagentRoles.join(", ")}\n\n` +
          `Assign each subagent a distinct, non-overlapping subtopic or source type. ` +
          `Return JSON array of {agentRole, taskDescription, sourceScope}. Each ` +
          `taskDescription must be fully self-contained (the subagent sees nothing else).`,
      },
    ],
  });
  const text = response.content.find((b) => b.type === "text");
  const partitions = JSON.parse(text?.type === "text" ? text.text : "[]");
  return partitions.map((p: Omit<SubagentBrief, "outputFormat">) => ({
    ...p,
    outputFormat: "concise findings + sources",
  }));
}

/** Coordinator step: synthesize subagent findings into one coherent answer. */
export async function synthesize(query_: string, results: SubagentResult[]): Promise<string> {
  const findings = results
    .map((r) => `[${r.agentRole}]: ${r.success ? r.content : `FAILED: ${r.error}`}`)
    .join("\n\n");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    messages: [
      { role: "user", content: `Original query: "${query_}"\n\nSubagent findings:\n${findings}\n\nSynthesize a coherent answer.` },
    ],
  });
  const text = response.content.find((b) => b.type === "text");
  return text?.type === "text" ? text.text : "";
}

/**
 * Coordinator step: evaluate synthesis for coverage gaps. Guards against
 * "overly narrow task decomposition leading to incomplete coverage" by
 * generating TARGETED follow-up briefs rather than repeating the original
 * broad query blindly.
 */
export async function evaluateCoverage(query_: string, synthesis: string): Promise<CoverageEvaluation> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content:
          `Query: "${query_}"\nCurrent synthesis:\n${synthesis}\n\n` +
          `Identify coverage gaps relative to the query's full scope. Return JSON: ` +
          `{"sufficient": boolean, "followUpBriefs": [{"agentRole": string, "taskDescription": string, "sourceScope": string}]}. ` +
          `If sufficient, followUpBriefs must be empty.`,
      },
    ],
  });
  const text = response.content.find((b) => b.type === "text");
  const parsed = JSON.parse(text?.type === "text" ? text.text : '{"sufficient":true,"followUpBriefs":[]}');
  return {
    sufficient: parsed.sufficient,
    followUpBriefs: (parsed.followUpBriefs ?? []).map((b: Omit<SubagentBrief, "outputFormat">) => ({
      ...b,
      outputFormat: "concise findings + sources",
    })),
  };
}

const MAX_REFINEMENT_ROUNDS = 3;

/**
 * Full coordinator: decompose -> delegate -> aggregate -> evaluate ->
 * re-delegate -> respond. ALL subagent communication routes through this
 * function (the hub) — subagents never call each other directly. That's
 * what gives us a single point for observability and consistent error
 * handling, per Task 1.2.
 */
export async function runResearchCoordinator(
  query_: string,
  availableSubagents: readonly string[],
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<string> {
  const subagentRoles = await selectSubagents(query_, availableSubagents);

  if (subagentRoles.length === 0) {
    // No subagents needed — answer directly rather than forcing a pipeline.
    return runAgenticLoopFromString(query_, tools, toolExecutor);
  }

  let briefs = await partitionResearch(query_, subagentRoles);
  let allResults: SubagentResult[] = [];

  for (let round = 0; round < MAX_REFINEMENT_ROUNDS; round++) {
    // Parallel dispatch — independent subagents, no reason to serialize.
    const results = await Promise.all(briefs.map((b) => invokeSubagent(b, tools, toolExecutor)));
    allResults = allResults.concat(results);

    for (const r of results) {
      if (!r.success) {
        console.warn(`[coordinator] Subagent "${r.agentRole}" failed: ${r.error}`);
      }
    }

    const synthesis = await synthesize(query_, allResults);
    const gapCheck = await evaluateCoverage(query_, synthesis);

    if (gapCheck.sufficient || gapCheck.followUpBriefs.length === 0) {
      return synthesis;
    }
    briefs = gapCheck.followUpBriefs; // targeted re-delegation, not a repeat
  }

  return synthesize(query_, allResults); // best-effort exit, not an infinite loop
}

async function main() {
  if (skipWithoutApiKey("1.2 coordinator")) return;

  const availableSubagents = [
    "market-research",
    "competitor-analysis",
    "technical-feasibility",
    "regulatory-review",
  ] as const;

  const answer = await runResearchCoordinator(
    "What are the key risks of entering the EU market for a US-based fintech in 2026?",
    availableSubagents,
    exampleTools,
    exampleToolExecutor
  );
  console.log(answer);
}

runIfMain(import.meta.url, main);
