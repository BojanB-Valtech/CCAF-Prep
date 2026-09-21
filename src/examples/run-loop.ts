/** 1.1 — run the agentic loop end to end: npm run loop */
import { runAgenticLoopFromString } from "../agentic-loop.js";
import { exampleTools, exampleToolExecutor } from "../tools.js";

const answer = await runAgenticLoopFromString(
  "Search for the 2026 EU fintech licensing landscape, then compute what 18% of a 2,400,000 EUR compliance budget is. Give me both in two sentences.",
  exampleTools,
  exampleToolExecutor
);

console.log("\n=== FINAL ===\n" + answer);
