/* ============================================================================
 * TASK 5.3 — IMPLEMENT ERROR PROPAGATION STRATEGIES ACROSS MULTI-AGENT SYSTEMS
 * ----------------------------------------------------------------------------
 * Knowledge tested: structured error context (failure type, attempted query,
 * partial results, alternatives) enabling a coordinator to make an informed
 * recovery decision instead of guessing; access failures (timeouts — a retry
 * decision) vs. valid empty results (a successful query, no matches — not an
 * error at all); why a generic status like "search unavailable" throws away
 * exactly the signal recovery needs; why suppressing errors as if they were
 * empty results, and aborting the whole workflow on one subagent's failure,
 * are both wrong in opposite directions.
 *
 * Skills tested: returning failure type + attempted + partial results +
 * alternatives; distinguishing access failure from empty result at the report
 * level, not just in a comment; local recovery for transient failures inside
 * the subagent, propagating only what it couldn't resolve; coverage
 * annotations in a synthesis step marking which topics are well-supported vs.
 * gapped by an unavailable source.
 *
 * This extends the same isError/errorCategory shape from Domain 2 task 2.2
 * (see 02-structured-errors.ts) up one level — from a single tool call to a
 * subagent reporting back to a coordinator across several tool calls.
 *
 * Run: npm run d5:errors
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* ---------------------------------------------------------------------------
 * 1. THE REPORT SHAPE
 * -----------------------------------------------------------------------
 * "empty_result" is not a failure type — it's listed here so the union is
 * exhaustive and callers are forced to handle "zero matches, tool worked
 * fine" as a distinct, non-error case rather than reinventing it ad hoc.
 * ------------------------------------------------------------------------- */

export type FailureType =
  | "access_failure" // timeout, connection refused, 5xx — the QUERY may still be valid
  | "not_found" // the specific lookup key doesn't exist — usually a dead end, not a retry
  | "permission_denied" // caller lacks access — escalate, don't retry
  | "empty_result"; // NOT a failure. Included so it isn't confused with one.

export interface SubagentReport<T> {
  failureType: FailureType | null; // null = fully succeeded with a non-empty result
  attempted: string; // the query/action actually run, verbatim
  partialResults: T[]; // whatever was gathered before the failure, even if empty
  alternativesConsidered: string[]; // what else could be tried, for the coordinator to pick from
  retried: number; // how many local retries already happened
}

/* ---------------------------------------------------------------------------
 * 2. LOCAL RECOVERY INSIDE THE SUBAGENT
 * -----------------------------------------------------------------------
 * A subagent should absorb transient failures itself — a coordinator does
 * not need to see "timeout, retried, succeeded". It only needs to see a
 * failure the subagent could NOT resolve, together with what it tried.
 * ------------------------------------------------------------------------- */

export async function searchWithLocalRetry<T>(
  query: string,
  run: () => Promise<{ ok: true; results: T[] } | { ok: false; transient: boolean }>,
  maxRetries = 2,
): Promise<SubagentReport<T>> {
  let attempts = 0;
  while (true) {
    const outcome = await run();
    if (outcome.ok) {
      return {
        failureType: outcome.results.length === 0 ? "empty_result" : null,
        attempted: query,
        partialResults: outcome.results,
        alternativesConsidered: [],
        retried: attempts,
      };
    }
    if (!outcome.transient || attempts >= maxRetries) {
      return {
        failureType: "access_failure",
        attempted: query,
        partialResults: [],
        alternativesConsidered: ["retry with backoff (exhausted)", "try a secondary index", "widen the query"],
        retried: attempts,
      };
    }
    attempts++;
  }
}

/* ---------------------------------------------------------------------------
 * 3. THE COORDINATOR'S RECOVERY DECISION
 * -----------------------------------------------------------------------
 * The point of the structured report: the coordinator branches on
 * failureType, not on a boolean "did it work". Suppressing (treating a
 * failure as an empty result) and aborting (killing the whole workflow) are
 * both wrong — the report gives a third option, which is "route around it".
 * ------------------------------------------------------------------------- */

export type CoordinatorDecision =
  | { action: "use_results" }
  | { action: "report_no_matches" } // empty_result — a legitimate answer
  | { action: "retry_with_alternative"; next: string }
  | { action: "escalate"; reason: string }
  | { action: "continue_with_gap"; gapNote: string }; // partial workflow success

export function decideRecovery<T>(report: SubagentReport<T>): CoordinatorDecision {
  if (report.failureType === null) return { action: "use_results" };
  if (report.failureType === "empty_result") return { action: "report_no_matches" };
  if (report.failureType === "permission_denied") {
    return { action: "escalate", reason: `permission denied for: ${report.attempted}` };
  }
  if (report.failureType === "access_failure" && report.alternativesConsidered.length > 0) {
    return { action: "retry_with_alternative", next: report.alternativesConsidered[0] };
  }
  return { action: "continue_with_gap", gapNote: `${report.attempted} unavailable after ${report.retried} local retries` };
}

/* ---------------------------------------------------------------------------
 * 4. COVERAGE-ANNOTATED SYNTHESIS
 * -----------------------------------------------------------------------
 * When one of several subagents ends in continue_with_gap, the workflow
 * should still finish — but the synthesis output has to say which parts are
 * solid and which have a hole, instead of presenting a uniformly confident
 * report that quietly omits the failed area.
 * ------------------------------------------------------------------------- */

export interface SynthesisSection {
  topic: string;
  coverage: "supported" | "gap";
  note?: string;
}

export function annotateCoverage(
  decisions: { topic: string; decision: CoordinatorDecision }[],
): SynthesisSection[] {
  return decisions.map(({ topic, decision }) =>
    decision.action === "continue_with_gap"
      ? { topic, coverage: "gap", note: decision.gapNote }
      : { topic, coverage: "supported" },
  );
}

async function main() {
  console.log("=== 1/2. Transient failure recovered locally, never surfaced ===");
  let calls = 0;
  const transientThenOk = await searchWithLocalRetry("refund policy 2026", async () => {
    calls++;
    if (calls < 2) return { ok: false, transient: true };
    return { ok: true, results: ["Duplicate charges are auto-refundable within 30 days"] };
  });
  console.log(transientThenOk);

  console.log("\n=== 2. Permanent access failure — propagated with alternatives ===");
  const permanentFailure = await searchWithLocalRetry("warehouse-internal-db lookup", async () => ({
    ok: false,
    transient: false,
  }));
  console.log(permanentFailure);

  console.log("\n=== 2. Valid empty result — NOT an error ===");
  const emptyResult = await searchWithLocalRetry("orders for customer X-9999", async () => ({ ok: true, results: [] as string[] }));
  console.log(emptyResult);

  console.log("\n=== 3. Coordinator decisions per report ===");
  console.log("transient-then-ok  ->", decideRecovery(transientThenOk));
  console.log("permanent-failure  ->", decideRecovery(permanentFailure));
  console.log("empty-result       ->", decideRecovery(emptyResult));

  console.log("\n=== 4. Coverage-annotated synthesis ===");
  // Alternatives exhausted (unlike permanentFailure above, which still had
  // one left) — this is the case that actually reaches continue_with_gap.
  const exhausted = { ...permanentFailure, alternativesConsidered: [] };
  const coverage = annotateCoverage([
    { topic: "refund policy", decision: decideRecovery(transientThenOk) },
    { topic: "warehouse inventory", decision: decideRecovery(exhausted) },
    { topic: "order history", decision: decideRecovery(emptyResult) },
  ]);
  console.log(coverage);
}

runIfMain(import.meta.url, main);
