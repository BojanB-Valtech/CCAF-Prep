/* ============================================================================
 * TASK 1.6 — TASK DECOMPOSITION STRATEGIES
 * ----------------------------------------------------------------------------
 * Knowledge tested: fixed sequential pipelines (prompt chaining) vs. dynamic
 * adaptive decomposition; chaining pattern of per-file analysis + separate
 * cross-file integration pass; value of adaptive plans that generate
 * subtasks based on discoveries.
 *
 * Skills tested: choosing chaining for predictable multi-aspect reviews vs.
 * dynamic decomposition for open-ended investigation; splitting large code
 * reviews to avoid attention dilution; mapping structure -> prioritizing ->
 * adapting for open-ended tasks (e.g., "add tests to a legacy codebase").
 *
 * DECISION HEURISTIC: "If run twice on different inputs, would the sequence
 * of steps be structurally the same?" Yes -> chaining. No -> dynamic.
 *
 * Run: npm run d1:decomposition
 * ==========================================================================*/

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { exampleTools, exampleToolExecutor, type ToolExecutor } from "./tools.js";
import { runAgenticLoopFromString } from "./01-agentic-loop.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

export interface FileAnalysis {
  filePath: string;
  issues: string[];
  publicInterfaceChanges: string[];
}

/** Per-file pass — isolated, avoids attention dilution from cramming many files into one context. */
export async function analyzeFileIndividually(
  filePath: string,
  content: string,
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<FileAnalysis> {
  const prompt = `
Review this single file in isolation. Do not assume context about other files.

File: ${filePath}
\`\`\`
${content}
\`\`\`

Identify local issues, AND flag any public-interface changes (exported
functions/types) separately — they'll be cross-checked in a later pass.
Return JSON: {issues: string[], publicInterfaceChanges: string[]}
`;
  const result = await runAgenticLoopFromString(prompt, tools, toolExecutor);
  return { filePath, ...JSON.parse(result) };
}

/** Cross-file pass — runs AFTER all individual analyses, only over flagged interface changes. */
export async function runCrossFileIntegrationPass(
  analyses: FileAnalysis[],
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<string> {
  const interfaceChanges = analyses
    .filter((a) => a.publicInterfaceChanges.length > 0)
    .map((a) => `${a.filePath}: ${a.publicInterfaceChanges.join("; ")}`)
    .join("\n");

  const prompt = `
Public interface changes found across files:
${interfaceChanges}

Cross-check: does any consuming file fail to account for these changes?
`;
  return runAgenticLoopFromString(prompt, tools, toolExecutor);
}

/** Fixed pipeline: the SEQUENCE never changes based on findings — this is prompt chaining. */
export async function runCodeReviewPipeline(
  files: { path: string; content: string }[],
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<{ analyses: FileAnalysis[]; crossFileFindings: string }> {
  const analyses = await Promise.all(
    files.map((f) => analyzeFileIndividually(f.path, f.content, tools, toolExecutor))
  );
  const crossFileFindings = await runCrossFileIntegrationPass(analyses, tools, toolExecutor);
  return { analyses, crossFileFindings };
}

export interface CodebaseMap {
  modules: { path: string; hasTests: boolean; dependents: string[] }[];
}
export interface PrioritizedTarget {
  modulePath: string;
  priority: "high" | "medium" | "low";
  reason: string;
}

/** Dynamic decomposition stage 1: exploratory mapping — no fixed step count. */
export async function mapCodebaseStructure(tools: Tool[], toolExecutor: ToolExecutor): Promise<CodebaseMap> {
  const prompt = `
Explore this codebase's structure. For each module, determine test coverage
and dependents. Use Glob/Grep/Read as needed — no fixed step count.
Return JSON: {modules: [{path, hasTests, dependents}]}
`;
  const result = await runAgenticLoopFromString(prompt, tools, toolExecutor);
  return JSON.parse(result);
}

/** Dynamic decomposition stage 2: plan generated from what stage 1 actually found. */
export async function prioritizeTargets(map: CodebaseMap): Promise<PrioritizedTarget[]> {
  const untested = map.modules.filter((m) => !m.hasTests);
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: [
      {
        role: "user",
        content: `Untested modules:\n${untested
          .map((m) => `${m.path} (dependents: ${m.dependents.join(", ") || "none"})`)
          .join("\n")}\n\nPrioritize for test coverage. Return JSON array: [{modulePath, priority, reason}]`,
      },
    ],
  });
  const text = response.content.find((b) => b.type === "text");
  return JSON.parse(text?.type === "text" ? text.text : "[]");
}

function priorityRank(t: PrioritizedTarget): number {
  return { high: 0, medium: 1, low: 2 }[t.priority];
}

/**
 * Dynamic decomposition stage 3: adapts mid-execution when a target reveals
 * a NEW dependency not seen in the original map — the plan's shape is not
 * fixed at design time.
 */
export async function executeAdaptiveTestPlan(
  targets: PrioritizedTarget[],
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<void> {
  const queue = [...targets].sort((a, b) => priorityRank(a) - priorityRank(b));

  while (queue.length > 0) {
    const target = queue.shift()!;
    const prompt = `
Write comprehensive tests for: ${target.modulePath}
Reason prioritized: ${target.reason}

If you discover a dependency on another untested module not in the current
plan, report it. Return JSON: {testsWritten: boolean, newDependencyFound?: string}
`;
    const result = await runAgenticLoopFromString(prompt, tools, toolExecutor);
    const parsed = JSON.parse(result);

    if (parsed.newDependencyFound) {
      // Plan grows based on a mid-execution discovery — the defining
      // feature of dynamic decomposition vs. a fixed pipeline.
      queue.push({
        modulePath: parsed.newDependencyFound,
        priority: "high",
        reason: `Discovered as an untested dependency of ${target.modulePath}`,
      });
    }
  }
}

async function main() {
  if (skipWithoutApiKey("1.6 decomposition")) return;

  // Chaining: two files in, per-file pass then one cross-file pass. The
  // shape of this run is identical regardless of what the files contain.
  const result = await runCodeReviewPipeline(
    [
      { path: "src/auth.ts", content: "export function login(user: string) { return user; }" },
      { path: "src/session.ts", content: "import { login } from './auth.js';\nlogin('a');" },
    ],
    exampleTools,
    exampleToolExecutor
  );
  console.log(JSON.stringify(result, null, 2));
}

runIfMain(import.meta.url, main);
