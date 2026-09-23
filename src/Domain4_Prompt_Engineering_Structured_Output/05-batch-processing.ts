/* ============================================================================
 * TASK 4.5 — BATCH PROCESSING STRATEGY
 * ----------------------------------------------------------------------------
 * Knowledge tested: the Message Batches API — 50% cost saving, up to a
 * 24-hour processing window, no guaranteed latency SLA; batch as the right
 * fit for non-blocking, latency-tolerant workloads (overnight reports, weekly
 * audits, nightly test generation) and the wrong fit for blocking workflows
 * (pre-merge checks); that the batch API does not support multi-turn tool
 * calling within a single request (it cannot execute a tool mid-request and
 * return the result); custom_id for correlating request/response pairs.
 *
 * Skills tested: matching the API to the latency requirement — synchronous
 * for blocking pre-merge checks, batch for overnight and weekly analysis;
 * calculating submission frequency from an SLA (4-hour windows to guarantee a
 * 30-hour SLA against 24-hour batch processing); handling failures by
 * resubmitting only the failed documents, identified by custom_id, with
 * whatever modification they need (chunking one that exceeded the context
 * limit); refining the prompt on a sample before batch-processing volume, to
 * raise first-pass success and avoid paying for resubmission rounds.
 *
 * VERIFIED AGAINST THE INSTALLED @anthropic-ai/sdk AND THE BATCH DOCS:
 *   - "Batches can take up to 24 hours to complete" (batches.d.ts, create);
 *     50% of standard price; most finish within an hour, but nothing is
 *     promised — there is no latency SLA, which is the whole trade.
 *   - Limits the task statement does not give: up to 100,000 requests or
 *     256 MB per batch; results retained 29 days.
 *   - `MessageBatchResult` is a FOUR-member union: succeeded | errored |
 *     canceled | expired. The triage below has to cover all four.
 *   - Results are NOT ordered to match the request array — correlate by
 *     `custom_id`. Indexing by position is a real bug, not a style point.
 *   - Nuance on the tool-calling claim: batch requests may declare `tools`
 *     and the model may return a `tool_use` block. What cannot happen is the
 *     LOOP — nothing executes the tool and feeds a `tool_result` back inside
 *     one request. So single-shot extraction (4.3) batches fine; an agentic
 *     multi-turn task does not. Answer the exam's phrasing; know the
 *     mechanism behind it.
 *
 * THIS FILE SUBMITS NOTHING. A real batch costs money and may take a day,
 * which makes it useless as a smoke test — `main()` builds the requests and
 * runs the arithmetic. `submitBatch` and `collectResults` are exported for a
 * scratch file.
 *
 * Run: npm run d4:batch
 * ==========================================================================*/

import type { MessageBatch, MessageBatchIndividualResponse } from "@anthropic-ai/sdk/resources/messages/batches";
import type { MessageCreateParamsNonStreaming } from "@anthropic-ai/sdk/resources/messages";
import { client, CHEAP_MODEL } from "../shared/config.js";
import { runIfMain } from "../shared/run.js";
import { buildExtractionPrompt, extractInvoiceTool } from "./03-structured-output.js";

/* --- Routing: which API does this workload want? ------------------------ */

export interface Workload {
  name: string;
  /** How long the requester can wait before the answer stops being useful. */
  latencyToleranceHours: number;
  /** Does something (a person, a merge, a deploy) wait on the result? */
  blocking: boolean;
  /** Does a single request need tool results fed back mid-turn? */
  needsToolLoop: boolean;
  documents: number;
}

export interface RoutingDecision {
  workload: string;
  api: "synchronous" | "batch";
  reason: string;
}

/**
 * Two disqualifiers, then the discount. A blocking workflow cannot use an API
 * with no latency guarantee no matter how cheap it is — the pre-merge check
 * that might answer tomorrow is not a slower check, it is a broken one. And a
 * task that needs a tool loop cannot be expressed as a batch request at all.
 * Everything else with a tolerance above the 24-hour ceiling takes the 50%.
 */
export function routeWorkload(workload: Workload): RoutingDecision {
  if (workload.needsToolLoop) {
    return {
      workload: workload.name,
      api: "synchronous",
      reason: "needs tool results fed back mid-request; a batch request is single-shot",
    };
  }
  if (workload.blocking) {
    return {
      workload: workload.name,
      api: "synchronous",
      reason: "something waits on the result, and batch has no latency SLA",
    };
  }
  if (workload.latencyToleranceHours < 24) {
    return {
      workload: workload.name,
      api: "synchronous",
      reason: `tolerance is ${workload.latencyToleranceHours}h, below the 24h worst case`,
    };
  }
  return {
    workload: workload.name,
    api: "batch",
    reason: `non-blocking with ${workload.latencyToleranceHours}h of slack — takes the 50% discount`,
  };
}

export const WORKLOADS: Workload[] = [
  { name: "pre-merge review on every PR", latencyToleranceHours: 0.1, blocking: true, needsToolLoop: false, documents: 1 },
  { name: "nightly test generation", latencyToleranceHours: 10, blocking: false, needsToolLoop: false, documents: 400 },
  { name: "weekly compliance audit", latencyToleranceHours: 72, blocking: false, needsToolLoop: false, documents: 9000 },
  { name: "overnight invoice extraction", latencyToleranceHours: 30, blocking: false, needsToolLoop: false, documents: 12000 },
  { name: "interactive repo Q&A agent", latencyToleranceHours: 0.01, blocking: true, needsToolLoop: true, documents: 1 },
];

/*
 * "Nightly test generation" routes synchronous above, and that is the answer
 * the numbers give: a job kicked off at 22:00 that must be in place for the
 * 08:00 standup has 10 hours, and the batch ceiling is 24. It becomes a batch
 * candidate the moment the deadline moves past 24 hours, or the job is split
 * so that a late batch degrades rather than fails.
 */

/* --- Submission cadence from an SLA ------------------------------------- */

export interface CadenceCalculation {
  slaHours: number;
  batchWorstCaseHours: number;
  /** SLA minus the worst-case processing time: all the time queueing may consume. */
  queueBudgetHours: number;
  /** Safety margin held back for a resubmission round. */
  marginHours: number;
  submitEveryHours: number;
}

/**
 * The exam's arithmetic. A document that arrives one minute after a
 * submission waits the entire interval before it is even sent, so the
 * interval is queueing time, and it has to fit in what the SLA leaves after
 * the 24-hour worst case:
 *
 *   30h SLA − 24h worst-case processing = 6h of queue budget
 *   6h − 2h margin (one resubmission round) = 4h submission interval
 *
 * Without the margin you can hit the SLA only if every request succeeds first
 * time, which is precisely the assumption the failure triage below exists to
 * avoid.
 */
export function submissionCadence(slaHours: number, marginHours = 2, batchWorstCaseHours = 24): CadenceCalculation {
  const queueBudgetHours = slaHours - batchWorstCaseHours;
  return {
    slaHours,
    batchWorstCaseHours,
    queueBudgetHours,
    marginHours,
    submitEveryHours: Math.max(0, queueBudgetHours - marginHours),
  };
}

/* --- Building the requests ---------------------------------------------- */

export interface BatchRequest {
  custom_id: string;
  params: MessageCreateParamsNonStreaming;
}

/**
 * `custom_id` is the only thing tying a result back to its document, because
 * results come back in whatever order they finished. Make it something you
 * can resolve — a document id, not `request-1` — since it is also what you
 * will be holding when you have to resubmit just the failures.
 */
export function buildExtractionBatch(documents: { id: string; text: string }[]): BatchRequest[] {
  return documents.map((doc) => ({
    custom_id: `invoice:${doc.id}`,
    params: {
      model: CHEAP_MODEL, // high volume, one shot, a fixed schema — the cheap model earns it
      max_tokens: 2048,
      tools: [extractInvoiceTool],
      // Legal in a batch: it constrains a single response. What is not legal
      // is expecting to run the tool and continue the turn.
      tool_choice: { type: "tool", name: "extract_invoice" },
      messages: [{ role: "user", content: buildExtractionPrompt(doc.text) }],
    },
  }));
}

/** Exported, not called — see the banner. */
export async function submitBatch(requests: BatchRequest[]): Promise<MessageBatch> {
  return client.messages.batches.create({ requests });
}

/** Exported, not called. Correlates by custom_id, never by position. */
export async function collectResults(batchId: string): Promise<Map<string, MessageBatchIndividualResponse>> {
  const byCustomId = new Map<string, MessageBatchIndividualResponse>();
  for await (const entry of await client.messages.batches.results(batchId)) {
    byCustomId.set(entry.custom_id, entry);
  }
  return byCustomId;
}

/** ANTI-PATTERN: assumes results arrive in request order. They do not. */
export function correlateByPosition(
  requests: BatchRequest[],
  results: MessageBatchIndividualResponse[]
): { request: BatchRequest; result: MessageBatchIndividualResponse }[] {
  return requests.map((request, i) => ({ request, result: results[i]! }));
}

/* --- Failure triage ----------------------------------------------------- */

export type BatchOutcome = "succeeded" | "errored" | "canceled" | "expired";

export interface TriageEntry {
  custom_id: string;
  outcome: BatchOutcome;
  errorType?: string;
  action: "done" | "resubmit-as-is" | "resubmit-chunked" | "fix-request-first" | "investigate";
}

/**
 * Resubmit the failures, not the batch. On a 12,000-document run with 40
 * failures, resubmitting everything pays for 11,960 extractions that already
 * succeeded — and the 50% discount does not make that cheap, it makes it half
 * as expensive as a mistake that did not need making.
 *
 * The four outcomes want four different things:
 *   expired         — never processed. Resubmit unchanged.
 *   canceled        — you cancelled. Resubmit unchanged.
 *   errored / 413   — the document exceeded the context limit. Chunking is
 *                     the modification; resubmitting it as-is fails again.
 *   errored / 400   — a malformed request. Fix the builder, not the request;
 *                     every sibling built the same way is also wrong.
 */
export function triage(entries: { custom_id: string; outcome: BatchOutcome; errorType?: string }[]): TriageEntry[] {
  return entries.map((e) => {
    if (e.outcome === "succeeded") return { ...e, action: "done" as const };
    if (e.outcome === "expired" || e.outcome === "canceled") return { ...e, action: "resubmit-as-is" as const };
    if (e.errorType === "request_too_large" || e.errorType === "context_length_exceeded") {
      return { ...e, action: "resubmit-chunked" as const };
    }
    if (e.errorType === "invalid_request") return { ...e, action: "fix-request-first" as const };
    return { ...e, action: "investigate" as const };
  });
}

/** Splits an oversized document so the resubmission can succeed. */
export function chunkDocument(text: string, maxChars: number): { id: string; text: string }[] {
  const chunks: { id: string; text: string }[] = [];
  for (let i = 0, part = 1; i < text.length; i += maxChars, part++) {
    chunks.push({ id: `part${part}`, text: text.slice(i, i + maxChars) });
  }
  return chunks;
}

export function resubmissionSet(triaged: TriageEntry[]): string[] {
  return triaged.filter((t) => t.action.startsWith("resubmit")).map((t) => t.custom_id);
}

/* --- Refine on a sample before committing volume ------------------------ */

export interface SampleRun {
  sampled: number;
  firstPassSuccesses: number;
}

export interface VolumeProjection {
  documents: number;
  firstPassRate: number;
  expectedFailures: number;
  /** Each resubmission round is a fresh batch: another wait, another bill. */
  expectedResubmissionRounds: number;
  verdict: string;
}

/**
 * The reason to sample first is not caution, it is arithmetic. A prompt at 70%
 * first-pass on 12,000 documents leaves 3,600 failures — a second batch, a
 * second 24-hour window, and an SLA you can no longer make. Twenty documents
 * run synchronously will tell you that in ten minutes for the price of twenty
 * requests.
 */
export function projectVolume(sample: SampleRun, documents: number, targetRate = 0.95): VolumeProjection {
  const firstPassRate = sample.firstPassSuccesses / sample.sampled;
  const expectedFailures = Math.round(documents * (1 - firstPassRate));
  const expectedResubmissionRounds = firstPassRate >= targetRate ? (expectedFailures > 0 ? 1 : 0) : 2;
  return {
    documents,
    firstPassRate,
    expectedFailures,
    expectedResubmissionRounds,
    verdict:
      firstPassRate >= targetRate
        ? "ship it — one cleanup round fits inside the margin"
        : `refine the prompt first; ${expectedFailures} failures will not fit in one cleanup round`,
  };
}

async function main() {
  console.log("=== Which API does each workload want? ===");
  for (const w of WORKLOADS) {
    const d = routeWorkload(w);
    console.log(`  ${d.api.padEnd(13)} ${d.workload.padEnd(32)} ${d.reason}`);
  }

  console.log("\n=== Submission cadence for a 30-hour SLA ===");
  const cadence = submissionCadence(30);
  console.log(`  SLA                      ${cadence.slaHours}h`);
  console.log(`  batch worst case       − ${cadence.batchWorstCaseHours}h`);
  console.log(`  queue budget             ${cadence.queueBudgetHours}h`);
  console.log(`  margin for one retry   − ${cadence.marginHours}h`);
  console.log(`  submit every             ${cadence.submitEveryHours}h`);
  console.log("\n  For comparison:");
  for (const sla of [26, 36, 48]) {
    const c = submissionCadence(sla);
    console.log(`    ${sla}h SLA -> submit every ${c.submitEveryHours}h`);
  }

  console.log("\n=== Requests, keyed by something resolvable ===");
  const requests = buildExtractionBatch([
    { id: "NW-2291", text: "NORTHWIND TRADING LTD\nInvoice NW-2291 ..." },
    { id: "AC-0042", text: "ACME CORP\nInvoice AC-0042 ..." },
  ]);
  console.log(JSON.stringify(requests.map((r) => ({ custom_id: r.custom_id, model: r.params.model })), null, 2));
  console.log("  submitted with client.messages.batches.create({ requests }) — not from this demo");

  console.log("\n=== Triage: resubmit the failures, not the batch ===");
  const triaged = triage([
    { custom_id: "invoice:NW-2291", outcome: "succeeded" },
    { custom_id: "invoice:AC-0042", outcome: "errored", errorType: "request_too_large" },
    { custom_id: "invoice:ZZ-0001", outcome: "expired" },
    { custom_id: "invoice:QQ-7788", outcome: "errored", errorType: "invalid_request" },
    { custom_id: "invoice:RR-1234", outcome: "errored", errorType: "overloaded_error" },
  ]);
  for (const t of triaged) {
    console.log(`  ${t.custom_id.padEnd(20)} ${t.outcome.padEnd(10)} ${t.errorType ?? "—"} -> ${t.action}`);
  }
  console.log(`  resubmitting ${resubmissionSet(triaged).length} of ${triaged.length}: ${resubmissionSet(triaged).join(", ")}`);
  console.log(
    `  the oversized one goes back as ${chunkDocument("x".repeat(250_000), 100_000).length} chunks, not as itself`
  );

  console.log("\n=== Sample before committing 12,000 documents ===");
  for (const sample of [
    { sampled: 20, firstPassSuccesses: 14 },
    { sampled: 20, firstPassSuccesses: 19 },
  ]) {
    const p = projectVolume(sample, 12_000);
    console.log(
      `  ${sample.firstPassSuccesses}/${sample.sampled} on the sample -> ${(p.firstPassRate * 100).toFixed(0)}% ` +
        `first pass, ~${p.expectedFailures} failures, ${p.expectedResubmissionRounds} round(s): ${p.verdict}`
    );
  }
}

runIfMain(import.meta.url, main);
