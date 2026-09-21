/** 1.2 — run the hub-and-spoke coordinator: npm run coordinator */
import { runResearchCoordinator } from "../coordinator.js";
import { exampleTools, exampleToolExecutor } from "../tools.js";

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

console.log("\n=== FINAL ===\n" + answer);
