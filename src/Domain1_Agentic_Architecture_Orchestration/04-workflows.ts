/* ============================================================================
 * TASK 1.4 — MULTI-STEP WORKFLOWS: ENFORCEMENT + HANDOFF PATTERNS
 * ----------------------------------------------------------------------------
 * Knowledge tested: programmatic enforcement (hooks/gates) vs. prompt-based
 * guidance; prompt instructions have a NON-ZERO failure rate for
 * deterministic-compliance needs (e.g., identity verification before
 * financial ops); structured handoff protocols for escalation.
 *
 * Skills tested: PreToolUse gate blocking a downstream call until a
 * prerequisite tool has returned a verified result; decomposing
 * multi-concern requests into shared-context parallel investigations;
 * compiling structured handoff summaries for humans with NO transcript access.
 *
 * Run: npm run d1:workflows
 * ==========================================================================*/

import type { Tool } from "@anthropic-ai/sdk/resources/messages";
import type {
  PreToolUseHookInput,
  PostToolUseHookInput,
  HookJSONOutput,
} from "@anthropic-ai/claude-agent-sdk";
import { client, MODEL } from "../shared/config.js";
import type { ToolExecutor } from "./tools.js";
import { runAgenticLoopFromString } from "./01-agentic-loop.js";
import { runIfMain } from "../shared/run.js";

// Verification state lives OUTSIDE the model's control — the model cannot
// talk its way past this hook because the hook never reads model reasoning.
const verifiedCustomers = new Set<string>();

/**
 * PreToolUse hook: blocks process_refund until get_customer verified the customer.
 *
 * Typed as the NARROW input (PreToolUseHookInput), not the `HookInput` union:
 * that union has 33 members and no common `tool_name`, so annotating with it
 * does not compile. `PostToolUseFailureHookInput` and `PostToolBatchHookInput`
 * are immediate neighbours of the one you usually want.
 */
export async function requireVerifiedCustomerHook(input: PreToolUseHookInput): Promise<HookJSONOutput> {
  if (input.tool_name !== "process_refund") return { continue: true };

  const customerId = (input.tool_input as { customer_id?: string }).customer_id;
  if (!customerId || !verifiedCustomers.has(customerId)) {
    return {
      continue: false,
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "process_refund requires a verified customer_id. Call get_customer first.",
      },
    };
  }
  return { continue: true };
}

/** PostToolUse hook: marks a customer verified only on an actual successful, verified response. */
export async function markCustomerVerifiedHook(input: PostToolUseHookInput): Promise<HookJSONOutput> {
  const response = input.tool_response as { verified?: boolean; customer_id?: string } | null;
  if (input.tool_name === "get_customer" && response?.verified === true && response.customer_id) {
    verifiedCustomers.add(response.customer_id);
  }
  return { continue: true };
}

export interface CustomerConcern {
  concernId: string;
  category: "billing" | "technical" | "account" | "other";
  description: string;
}
export interface ConcernFinding {
  concernId: string;
  rootCause: string;
  evidence: string;
  recommendedAction: string;
}

/** Decompose a multi-concern request into distinct, independently-investigable items. */
export async function decomposeRequest(customerMessage: string): Promise<CustomerConcern[]> {
  const response = await client.messages.create({
    model: MODEL,
    max_tokens: 512,
    messages: [
      {
        role: "user",
        content: `Customer message: "${customerMessage}"\n\nDecompose into distinct concerns. Return JSON array of {concernId, category, description}.`,
      },
    ],
  });
  const text = response.content.find((b) => b.type === "text");
  return JSON.parse(text?.type === "text" ? text.text : "[]");
}

/** Investigate concerns in parallel, sharing customer/account context to avoid redundant fetches. */
export async function investigateConcerns(
  concerns: CustomerConcern[],
  sharedContext: { customerId: string; accountHistory: string },
  tools: Tool[],
  toolExecutor: ToolExecutor
): Promise<ConcernFinding[]> {
  return Promise.all(
    concerns.map(async (concern) => {
      const prompt = `
Customer ID: ${sharedContext.customerId}
Account history: ${sharedContext.accountHistory}

Investigate this concern: [${concern.category}] ${concern.description}
Return findings as JSON: {rootCause, evidence, recommendedAction}.
`;
      const result = await runAgenticLoopFromString(prompt, tools, toolExecutor);
      return { concernId: concern.concernId, ...JSON.parse(result) };
    })
  );
}

/** Structured handoff — human has NO transcript access, so this must be self-contained. */
export interface HandoffSummary {
  customerId: string;
  customerName: string;
  escalationReason: string;
  concernsInvestigated: ConcernFinding[];
  rootCauseSummary: string;
  refundAmount?: number;
  recommendedAction: string;
  urgency: "low" | "medium" | "high";
  attemptedResolutionSteps: string[];
}

export function compileHandoffSummary(
  customer: { id: string; name: string },
  findings: ConcernFinding[],
  escalationReason: string,
  attemptedSteps: string[]
): HandoffSummary {
  const refundFindings = findings.filter((f) => f.recommendedAction.toLowerCase().includes("refund"));
  return {
    customerId: customer.id,
    customerName: customer.name,
    escalationReason,
    concernsInvestigated: findings,
    rootCauseSummary: findings.map((f) => f.rootCause).join("; "),
    refundAmount: refundFindings.length > 0 ? extractRefundAmount(refundFindings) : undefined,
    recommendedAction: findings.map((f) => f.recommendedAction).join(" AND "),
    urgency: findings.length > 2 ? "high" : "medium",
    attemptedResolutionSteps: attemptedSteps,
  };
}

function extractRefundAmount(findings: ConcernFinding[]): number {
  // Simplified for illustration — prefer a structured field from the
  // investigating subagent over regex-on-prose in production.
  const match = findings[0].recommendedAction.match(/\$([\d,.]+)/);
  return match ? parseFloat(match[1].replace(/,/g, "")) : 0;
}

/** Minimal synthetic hook inputs so the gate can be exercised without a live session. */
function preToolUse(tool_name: string, tool_input: unknown): PreToolUseHookInput {
  return {
    hook_event_name: "PreToolUse",
    tool_name,
    tool_input,
    tool_use_id: "toolu_demo",
    session_id: "demo",
    transcript_path: "",
    cwd: process.cwd(),
    permission_mode: "default",
  };
}
function postToolUse(tool_name: string, tool_response: unknown): PostToolUseHookInput {
  return {
    hook_event_name: "PostToolUse",
    tool_name,
    tool_input: {},
    tool_response,
    tool_use_id: "toolu_demo",
    session_id: "demo",
    transcript_path: "",
    cwd: process.cwd(),
    permission_mode: "default",
  };
}

async function main() {
  // The gate is deterministic, so it can be demonstrated offline — that is
  // exactly the property a prompt instruction cannot give you.
  console.log("=== PreToolUse gate: refund before verification ===");
  console.log(await requireVerifiedCustomerHook(preToolUse("process_refund", { customer_id: "cus_1", amount: 40 })));

  console.log("=== get_customer returns verified ===");
  await markCustomerVerifiedHook(postToolUse("get_customer", { customer_id: "cus_1", verified: true }));

  console.log("=== Same refund call, now allowed ===");
  console.log(await requireVerifiedCustomerHook(preToolUse("process_refund", { customer_id: "cus_1", amount: 40 })));

  console.log("=== Handoff summary (self-contained for a human with no transcript) ===");
  console.log(
    JSON.stringify(
      compileHandoffSummary(
        { id: "cus_1", name: "A. Customer" },
        [
          {
            concernId: "c1",
            rootCause: "Duplicate charge from a retried payment webhook",
            evidence: "Two captures with identical idempotency key on 2026-01-03",
            recommendedAction: "Issue a refund of $129.00",
          },
        ],
        "Refund exceeds the agent's autonomous threshold",
        ["Verified identity", "Confirmed duplicate capture", "Refund blocked by policy gate"]
      ),
      null,
      2
    )
  );
}

runIfMain(import.meta.url, main);
