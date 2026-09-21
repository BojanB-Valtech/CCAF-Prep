/** 1.3 — fork a shared baseline into divergent branches: npm run fork */
import { establishBaseline, exploreBranches } from "../agent-sdk/fork.js";

const options = { allowedTools: ["Read", "Glob", "Grep"], model: "opus" as const };

// One expensive analysis...
const { sessionId, summary } = await establishBaseline(
  "Read the source files in src/ and summarize how the agentic loop and the " +
    "coordinator currently handle failure. Do not propose changes yet.",
  options
);
console.log(`[baseline] session ${sessionId}\n${summary}\n`);

// ...then three branches that all start from exactly that analysis.
const results = await exploreBranches(
  sessionId,
  [
    { label: "retry", prompt: "Propose a failure strategy based on retry with backoff. Trade-offs only, no code." },
    { label: "circuit-breaker", prompt: "Propose a failure strategy based on circuit breaking. Trade-offs only, no code." },
    { label: "degrade", prompt: "Propose a failure strategy based on graceful degradation. Trade-offs only, no code." },
  ],
  options
);

for (const r of results) {
  console.log(`\n=== ${r.label} (${r.sessionId}) ===\n${r.output}`);
}
