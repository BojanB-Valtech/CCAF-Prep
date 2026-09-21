/**
 * Domain 1 — Agentic Architecture & Orchestration.
 * Re-exports every task statement so consumers can `import { ... } from
 * "./Domain1_Agentic_Architecture_Orchestration/index.js"`. Each file is
 * also runnable on its own (see the `d1:*` scripts in package.json).
 */
export * from "../shared/config.js";
export * from "./tools.js";
export * from "./01-agentic-loop.js";   // 1.1 agentic loop lifecycle
export * from "./02-coordinator.js";    // 1.2 hub-and-spoke orchestration
export * from "./03-subagents.js";      // 1.3 subagents, context passing, forking
export * from "./04-workflows.js";      // 1.4 workflow enforcement + handoff
export * from "./05-hooks.js";          // 1.5 hooks: interception + normalization
export * from "./06-decomposition.js";  // 1.6 chaining vs. dynamic decomposition
export * from "./07-sessions.js";       // 1.7 session state, resume, fork
