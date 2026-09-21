/* ============================================================================
 * TASK 1.5 — HOOKS FOR TOOL CALL INTERCEPTION + DATA NORMALIZATION
 * ----------------------------------------------------------------------------
 * Knowledge tested: PostToolUse for transforming tool RESULTS before the
 * model sees them; PreToolUse for enforcing compliance rules on OUTGOING
 * calls; hooks give deterministic guarantees, prompts give probabilistic
 * compliance only.
 *
 * Skills tested: normalizing heterogeneous formats (Unix ts, ISO 8601,
 * numeric status codes) from different tools; blocking policy-violating
 * calls (refund > threshold) and redirecting to an alternative workflow
 * (escalation).
 *
 * Run: npm run d1:hooks
 * ==========================================================================*/

import type {
  PreToolUseHookInput,
  PostToolUseHookInput,
  HookJSONOutput,
} from "@anthropic-ai/claude-agent-sdk";
import { runIfMain } from "../shared/run.js";

const STATUS_CODE_MAP: Record<number, string> = {
  100: "pending",
  200: "completed",
  202: "processing",
  400: "failed",
};

function normalizeTimestamp(value: unknown): string {
  if (typeof value === "number") return new Date(value * 1000).toISOString(); // Unix seconds -> ISO
  if (typeof value === "string" && !isNaN(Date.parse(value))) return new Date(value).toISOString();
  return String(value);
}
function normalizeStatus(value: unknown): string {
  return typeof value === "number" && value in STATUS_CODE_MAP ? STATUS_CODE_MAP[value] : String(value);
}

/**
 * PostToolUse hook: normalize ONCE at the integration boundary, rather than
 * instructing the model to remember which tool uses which format — that
 * instruction is exactly the probabilistic-compliance failure mode this
 * task statement warns against.
 *
 * The rewrite field is `updatedToolOutput` (verified against sdk.d.ts) —
 * whatever it returns is what the model sees in place of the raw result.
 */
export async function normalizeToolResultHook(input: PostToolUseHookInput): Promise<HookJSONOutput> {
  const NORMALIZED_TOOLS = new Set(["get_order_status", "get_shipment", "get_payment"]);
  if (!NORMALIZED_TOOLS.has(input.tool_name)) return { continue: true };

  const raw = input.tool_response as Record<string, unknown>;
  const normalized = {
    ...raw,
    timestamp: raw.timestamp !== undefined ? normalizeTimestamp(raw.timestamp) : undefined,
    status: raw.status !== undefined ? normalizeStatus(raw.status) : undefined,
  };

  return {
    continue: true,
    hookSpecificOutput: { hookEventName: "PostToolUse", updatedToolOutput: normalized },
  };
}

const REFUND_THRESHOLD = 500;

/**
 * PreToolUse hook: blocks refunds over threshold and redirects to
 * escalation IN THE DENIAL MESSAGE ITSELF — the block carries the next
 * instruction, not just a dead end.
 */
export async function refundThresholdHook(input: PreToolUseHookInput): Promise<HookJSONOutput> {
  if (input.tool_name !== "process_refund") return { continue: true };

  const amount = (input.tool_input as { amount?: number }).amount ?? 0;
  if (amount > REFUND_THRESHOLD) {
    return {
      continue: false,
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          `Refund amount $${amount} exceeds the $${REFUND_THRESHOLD} threshold for autonomous ` +
          `processing. Use escalate_to_human with a full handoff summary instead.`,
      },
    };
  }
  return { continue: true };
}

const base = { session_id: "demo", transcript_path: "", cwd: process.cwd(), tool_use_id: "toolu_demo" };

async function main() {
  console.log("=== PostToolUse normalization: three tools, three wire formats, one shape ===");
  for (const [tool, response] of [
    ["get_order_status", { order: "A1", timestamp: 1767225600, status: 200 }],
    ["get_shipment", { order: "A1", timestamp: "2026-01-01T00:00:00Z", status: 202 }],
    ["get_payment", { order: "A1", timestamp: 1767225600, status: 400 }],
  ] as const) {
    const out = await normalizeToolResultHook({
      ...base,
      hook_event_name: "PostToolUse",
      tool_name: tool,
      tool_input: {},
      tool_response: response,
    });
    // HookJSONOutput is a union (sync | async); only the sync arm carries
    // hookSpecificOutput, so narrow before reading it.
    console.log(tool, JSON.stringify("hookSpecificOutput" in out ? out.hookSpecificOutput : out));
  }

  console.log("=== PreToolUse policy gate: under vs. over threshold ===");
  for (const amount of [120, 900]) {
    const out = await refundThresholdHook({
      ...base,
      hook_event_name: "PreToolUse",
      tool_name: "process_refund",
      tool_input: { amount },
    });
    console.log(`$${amount}:`, JSON.stringify(out));
  }
}

runIfMain(import.meta.url, main);
