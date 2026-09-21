/** 1.3 — Task-tool spawning with parallel dispatch: npm run subagents */
import { runCoordinator } from "../agent-sdk/coordinator.js";

const answer = await runCoordinator(
  "What are the key regulatory risks for a US-based fintech entering the EU market in 2026? " +
    "Cover both published regulation and any analysis already in this repository."
);

console.log("\n=== FINAL ===\n" + answer);
