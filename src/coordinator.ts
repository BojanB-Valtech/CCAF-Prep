/**
 * Task Statement 1.2 — Coordinator/subagent orchestration (hub-and-spoke).
 */
import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL, MAX_REFINEMENT_ROUNDS } from "./config.js";
import { runAgenticLoopFromString, textOf, type ToolExecutor } from "./agentic-loop.js";
import { askJson } from "./structured.js";

export interface SubagentBrief {
  agentRole: string;          // e.g. "market-sizing-researcher"
  taskDescription: string;    // self-contained — assume ZERO prior context
  outputFormat: string;       // shape the coordinator expects back
  sourceScope?: string;       // e.g. "primary sources only, last 12 months"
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

const DEFAULT_OUTPUT_FORMAT = "concise findings + sources";

const briefSchema = {
  type: "object" as const,
  properties: {
    agentRole: { type: "string" },
    taskDescription: { type: "string" },
    sourceScope: { type: "string" },
  },
  required: ["agentRole", "taskDescription"],
};

/**
 * Invoke a single subagent.
 *
 * Subagents do NOT inherit the coordinator's conversation history — `messages`
 * starts fresh, so whatever context the subagent needs must be explicitly
 * serialized into the brief. Each subagent is itself just a call to
 * runAgenticLoop: a subagent is not architecturally different from any
 * top-level agent.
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
    // Failures are isolated to this subagent. The coordinator decides what
    // to do next (retry, drop, degrade gracefully, or surface to the user).
    return {
      agentRole: brief.agentRole,
      content: "",
      success: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/**
 * Coordinator step: dynamically select which subagents are actually needed.
 * Model-driven decision, not a hardcoded pipeline — a narrow factual query
 * may need zero or one subagent; a broad research query may need several.
 */
export async function selectSubagents(
  query: string,
  availableSubagents: readonly string[]
): Promise<string[]> {
  const { subagents } = await askJson<{ subagents: string[] }>(
    `Query: "${query}"\n\n` +
      `Available specialist subagents: ${availableSubagents.join(", ")}.\n` +
      `Select only the subagents that add real value for this query. A simple ` +
      `factual query may need one, or none if it can be answered directly.`,
    {
      type: "object",
      properties: {
        subagents: { type: "array", items: { type: "string", enum: [...availableSubagents] } },
      },
      required: ["subagents"],
    },
    512
  );
  return subagents;
}

/**
 * Coordinator step: partition research scope across subagents so their
 * findings don't duplicate (distinct subtopics / source types per agent).
 */
export async function partitionResearch(
  query: string,
  subagentRoles: string[]
): Promise<SubagentBrief[]> {
  const { briefs } = await askJson<{ briefs: Omit<SubagentBrief, "outputFormat">[] }>(
    `Query: "${query}"\nSubagents to use: ${subagentRoles.join(", ")}\n\n` +
      `Assign each subagent a distinct, non-overlapping subtopic or source type so ` +
      `their findings don't duplicate. Each taskDescription must be fully ` +
      `self-contained — the subagent will see nothing else.`,
    {
      type: "object",
      properties: { briefs: { type: "array", items: briefSchema } },
      required: ["briefs"],
    },
    2048
  );

  return briefs.map((b) => ({ ...b, outputFormat: DEFAULT_OUTPUT_FORMAT }));
}

/** Coordinator step: synthesize subagent findings into one coherent answer. */
export async function synthesize(query: string, results: SubagentResult[]): Promise<string> {
  const findings = results
    .map((r) => `[${r.agentRole}]: ${r.success ? r.content : `FAILED: ${r.error}`}`)
    .join("\n\n");

  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    messages: [
      {
        role: "user",
        content:
          `Original query: "${query}"\n\nSubagent findings:\n${findings}\n\n` +
          `Synthesize a coherent answer. Note explicitly where a failed or ` +
          `missing subagent leaves the answer incomplete.`,
      },
    ],
  });

  return textOf(response);
}

/**
 * Coordinator step: evaluate synthesis for coverage gaps. If insufficient,
 * returns targeted follow-up briefs (not a blind repeat of the original
 * query) — the guard against overly narrow initial decomposition.
 */
export async function evaluateCoverage(
  query: string,
  synthesis: string
): Promise<CoverageEvaluation> {
  const parsed = await askJson<{
    sufficient: boolean;
    followUpBriefs?: Omit<SubagentBrief, "outputFormat">[];
  }>(
    `Query: "${query}"\nCurrent synthesis:\n${synthesis}\n\n` +
      `Identify gaps in coverage relative to the query's full scope. If coverage ` +
      `is sufficient, return an empty followUpBriefs array.`,
    {
      type: "object",
      properties: {
        sufficient: { type: "boolean" },
        followUpBriefs: { type: "array", items: briefSchema },
      },
      required: ["sufficient", "followUpBriefs"],
    },
    2048
  );

  return {
    sufficient: parsed.sufficient,
    followUpBriefs: (parsed.followUpBriefs ?? []).map((b) => ({
      ...b,
      outputFormat: DEFAULT_OUTPUT_FORMAT,
    })),
  };
}

/**
 * Full coordinator: decompose -> delegate -> aggregate -> evaluate -> re-delegate -> respond.
 *
 * All subagent communication is routed through this function (the hub).
 * Subagents never call each other directly — that is what gives a single
 * point for observability and consistent error handling.
 */
export async function runResearchCoordinator(
  query: string,
  availableSubagents: readonly string[],
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<string> {
  const subagentRoles = await selectSubagents(query, availableSubagents);
  console.log(`[coordinator] selected: ${subagentRoles.join(", ") || "(none)"}`);

  // No subagents needed — answer directly rather than forcing a pipeline.
  if (subagentRoles.length === 0) {
    return runAgenticLoopFromString(query, tools, toolExecutor);
  }

  let briefs = await partitionResearch(query, subagentRoles);
  const allResults: SubagentResult[] = [];

  for (let round = 0; round < MAX_REFINEMENT_ROUNDS; round++) {
    console.log(`[coordinator] round ${round + 1}: dispatching ${briefs.length} subagent(s)`);

    // Parallel dispatch — independent subagents, no need to serialize.
    const results = await Promise.all(briefs.map((b) => invokeSubagent(b, tools, toolExecutor)));
    allResults.push(...results);

    for (const r of results) {
      if (!r.success) {
        // Centralized error handling/logging lives at the coordinator.
        console.warn(`[coordinator] subagent "${r.agentRole}" failed: ${r.error}`);
      }
    }

    const synthesis = await synthesize(query, allResults);
    const gapCheck = await evaluateCoverage(query, synthesis);

    // Targeted re-delegation, not a repeat of the original broad query.
    // No new gaps identified => stop rather than loop forever.
    if (gapCheck.sufficient || gapCheck.followUpBriefs.length === 0) {
      return synthesis;
    }
    briefs = gapCheck.followUpBriefs;
  }

  // Exit with best-effort synthesis rather than looping forever.
  return synthesize(query, allResults);
}
