/* ============================================================================
 * TASK 2.2 — STRUCTURED ERROR RESPONSES FOR MCP TOOLS
 * ----------------------------------------------------------------------------
 * Knowledge tested: the MCP isError flag; the distinction between transient,
 * validation, business and permission errors; why uniform "Operation failed"
 * responses prevent recovery decisions; retryable vs. non-retryable and how
 * structured metadata prevents wasted retries.
 *
 * Skills tested: returning errorCategory / isRetryable / human-readable
 * descriptions; retriable:false plus customer-friendly wording for business
 * rule violations; local recovery inside a subagent with propagation of only
 * what it cannot resolve (with partial results and what was attempted);
 * distinguishing access failures from valid empty results.
 *
 * VERIFIED AGAINST THE MCP SPEC (2025-06-18, server/tools):
 *   - The protocol defines exactly three result fields: `content`,
 *     `structuredContent`, `isError`. `isError` is OPTIONAL and defaults to
 *     false; `content` may hold text, image, audio, resource_link or embedded
 *     resource blocks, not only text.
 *   - errorCategory / isRetryable / customerMessage are NOT in the spec. They
 *     are an application-level convention you carry inside structuredContent.
 *     Know them by name for the exam; don't expect to find them in the spec.
 *   - The spec splits failures two ways: PROTOCOL errors (JSON-RPC: unknown
 *     tool, invalid arguments, server errors) vs. TOOL EXECUTION errors
 *     (isError: true — "API failures, invalid input data, business logic
 *     errors"). The four categories below all live on the isError side.
 *
 * Run: npm run d2:errors
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/** Minimal shape of the MCP result. `isError` optional, per spec. */
export interface CallToolResult {
  content: { type: "text"; text: string }[];
  structuredContent?: Record<string, unknown>;
  isError?: boolean;
}

/**
 * | Category   | Cause                          | Retryable?              |
 * | transient  | timeout, service unavailable   | usually yes             |
 * | validation | invalid input from the caller  | no, until input changes |
 * | business   | policy rule — allowed request, | no — not a bug          |
 * |            | disallowed outcome             |                         |
 * | permission | caller lacks authorization     | no, until perms change  |
 *
 * Each maps to a DIFFERENT next action: back off and retry / fix the input /
 * explain the rule to the human / escalate for access. Collapsing all four
 * into one message throws away exactly the signal needed to choose.
 */
export type ErrorCategory = "transient" | "validation" | "business" | "permission";

export interface StructuredErrorMetadata {
  errorCategory: ErrorCategory;
  isRetryable: boolean;
  description: string; // written for the AGENT to reason over
  customerMessage?: string; // written for the END CUSTOMER — different audience
}

export function buildErrorResult(meta: StructuredErrorMetadata): CallToolResult {
  return {
    isError: true,
    content: [{ type: "text", text: meta.description }],
    structuredContent: { ...meta }, // structured data belongs here, not only in prose
  };
}

export function timeoutError(): CallToolResult {
  return buildErrorResult({
    errorCategory: "transient",
    isRetryable: true,
    description: "The customer lookup service timed out after 5s. This is likely transient — retry may succeed.",
  });
}

export function invalidInputError(field: string): CallToolResult {
  return buildErrorResult({
    errorCategory: "validation",
    isRetryable: false,
    description: `Invalid value for field "${field}". Do not retry with the same input — correct the value first.`,
  });
}

export function refundPolicyViolation(amount: number, limit: number): CallToolResult {
  return buildErrorResult({
    errorCategory: "business",
    isRetryable: false,
    description:
      `Refund amount $${amount} exceeds policy limit of $${limit}. This is a policy rule, not a system ` +
      `error — do not retry. Escalate to human approval instead.`,
    // The agent needs to know it hit a rule; the customer needs to hear what
    // happens next. Same event, two audiences, two strings.
    customerMessage:
      "This refund exceeds what I'm able to process automatically — I'll route it to a specialist for approval.",
  });
}

export function permissionDeniedError(resource: string): CallToolResult {
  return buildErrorResult({
    errorCategory: "permission",
    isRetryable: false,
    description:
      `Access denied to resource "${resource}". Retrying will not succeed without a permission change — ` +
      `inform the user or request elevated access.`,
  });
}

/** ANTI-PATTERN: every failure mode collapsed into one undifferentiated dead end. */
export function uniformError(): CallToolResult {
  return { isError: true, content: [{ type: "text", text: "Operation failed." }] };
}

/* --- Valid empty results are NOT errors --------------------------------- */

/**
 * The query ran; the answer is "none". Marking this isError: true invites the
 * agent to "recover" from something that was never broken — retrying a query
 * that will keep returning nothing, or telling the user a system fault
 * occurred when the honest answer is that there is nothing there.
 */
export function noMatchesFound(): CallToolResult {
  return {
    isError: false,
    content: [{ type: "text", text: "No customers found matching the given criteria." }],
    structuredContent: { resultCount: 0, results: [] },
  };
}

/** ANTI-PATTERN: conflating "found nothing" with "the call failed". */
export function emptyResultAsError(): CallToolResult {
  return { isError: true, content: [{ type: "text", text: "No results." }] };
}

/* --- Local recovery vs. propagation ------------------------------------- */

export interface SubagentOutcome {
  success: boolean;
  content?: string;
  unresolvedError?: StructuredErrorMetadata;
  partialResults: string[];
  attemptLog: string[]; // what was tried — travels WITH the error when it propagates
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Reads the metadata the failing tool returned rather than re-deriving a
 * category from a caught exception — that metadata is the whole point of the
 * convention above.
 */
export function classifyResult(result: CallToolResult): StructuredErrorMetadata | null {
  if (!result.isError) return null;
  const sc = result.structuredContent as Partial<StructuredErrorMetadata> | undefined;
  return {
    errorCategory: sc?.errorCategory ?? "transient",
    isRetryable: sc?.isRetryable ?? false,
    description: sc?.description ?? result.content[0]?.text ?? "Unknown error",
    customerMessage: sc?.customerMessage,
  };
}

/**
 * Retries TRANSIENT failures locally and propagates everything else.
 *
 * The design principle: the coordinator should only ever see errors the
 * subagent could not resolve. A subagent that escalates every transient blip
 * forces the coordinator to re-implement retry logic for every subagent it
 * manages. Retrying a validation, business or permission error is pure waste —
 * the underlying condition has not changed.
 */
export async function runWithLocalRecovery(
  attemptCall: () => Promise<CallToolResult>,
  maxLocalRetries = 2
): Promise<SubagentOutcome> {
  const attemptLog: string[] = [];
  const partialResults: string[] = [];

  for (let attempt = 0; attempt <= maxLocalRetries; attempt++) {
    const result = await attemptCall();
    const meta = classifyResult(result);

    if (!meta) {
      attemptLog.push(`Attempt ${attempt + 1}: succeeded`);
      return { success: true, content: result.content[0]?.text, partialResults, attemptLog };
    }

    attemptLog.push(`Attempt ${attempt + 1} failed: ${meta.errorCategory} — ${meta.description}`);

    if (meta.errorCategory === "transient" && meta.isRetryable && attempt < maxLocalRetries) {
      await sleep(2 ** attempt * 50); // backoff, shortened for the demo
      continue;
    }

    // Propagate with the full attempt log, not a bare failure.
    return { success: false, unresolvedError: meta, partialResults, attemptLog };
  }

  return { success: false, partialResults, attemptLog };
}

async function main() {
  console.log("=== Four categories, four different next actions ===");
  for (const result of [
    timeoutError(),
    invalidInputError("customer_id"),
    refundPolicyViolation(900, 500),
    permissionDeniedError("customer_records/cus_1"),
  ]) {
    console.log(JSON.stringify(result.structuredContent));
  }

  console.log("\n=== The same failures, uniformly reported ===");
  console.log(JSON.stringify(uniformError()));
  console.log("An agent given only this cannot tell retry from fix-input from escalate.");

  console.log("\n=== Empty result is not an error ===");
  console.log("correct:", JSON.stringify(noMatchesFound()));
  console.log("wrong:  ", JSON.stringify(emptyResultAsError()));

  console.log("\n=== Local recovery: transient succeeds on retry ===");
  let calls = 0;
  console.log(
    await runWithLocalRecovery(async () => {
      calls++;
      return calls < 3 ? timeoutError() : { isError: false, content: [{ type: "text", text: "cus_1 found" }] };
    })
  );

  console.log("\n=== Local recovery: business error propagates immediately ===");
  let businessCalls = 0;
  const outcome = await runWithLocalRecovery(async () => {
    businessCalls++;
    return refundPolicyViolation(900, 500);
  });
  console.log(outcome);
  console.log(`tool called ${businessCalls}x — no retries burned on a policy rule`);
}

runIfMain(import.meta.url, main);
