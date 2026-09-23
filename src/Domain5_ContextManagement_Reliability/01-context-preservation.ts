/* ============================================================================
 * TASK 5.1 — MANAGE CONVERSATION CONTEXT TO PRESERVE CRITICAL INFORMATION
 * ----------------------------------------------------------------------------
 * Knowledge tested: progressive-summarization risk (numbers, percentages,
 * dates and customer-stated expectations dissolving into vague prose); the
 * "lost in the middle" effect (models track the start and end of long inputs
 * reliably, the middle less so); tool results accumulating in context out of
 * proportion to their relevance (an order lookup returning 40+ fields when 5
 * matter); the need to pass complete history, not a hand-rolled digest, on
 * every request.
 *
 * Skills tested: pulling transactional facts into a persistent "case facts"
 * block carried outside the summarized history; trimming verbose tool output
 * to the fields a task actually needs before they accumulate; placing a
 * findings summary first and labeling sections explicitly to counteract
 * position effects; requiring subagents to attach metadata (dates, source,
 * method) so a downstream synthesis step isn't guessing at provenance.
 *
 * All four demos below are pure data transformations — no model call needed
 * to observe the behavior, so this file runs fully offline as a smoke test.
 *
 * Run: npm run d5:context
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* ---------------------------------------------------------------------------
 * 1. THE CASE-FACTS BLOCK
 * -----------------------------------------------------------------------
 * A support session accumulates turns of prose. Summarizing that prose to
 * save context is fine for *narrative* — "customer was frustrated about a
 * delay" survives compression — but it is exactly the wrong operation for
 * facts with a specific value: "$47.32", "March 3rd", "order #A-88213-2".
 * Compression tends to round these into "a refund" or "recently", which is
 * silent data loss the model won't flag because the sentence still reads
 * fine.
 *
 * The fix is not "summarize less" (that defeats the point of summarizing).
 * It's keeping a small, structured, NEVER-summarized block that travels
 * alongside the summarized history in every request.
 * ------------------------------------------------------------------------- */

export interface CaseFacts {
  orderId?: string;
  amounts: { label: string; value: number; currency: string }[];
  dates: { label: string; value: string }[]; // ISO 8601, never relative ("Tuesday")
  statuses: { label: string; value: string }[];
  customerStatedExpectations: string[]; // verbatim, not paraphrased
}

/** Extracts facts a summarizer would be tempted to blur. Deliberately
 * narrow: this is a checklist of fact CATEGORIES, not an NLP extractor. */
export function extractCaseFacts(turn: {
  orderId?: string;
  amount?: { value: number; currency: string; label: string };
  date?: { value: string; label: string };
  status?: { label: string; value: string };
  customerQuote?: string;
}): Partial<CaseFacts> {
  const facts: Partial<CaseFacts> = {};
  if (turn.orderId) facts.orderId = turn.orderId;
  if (turn.amount) facts.amounts = [turn.amount];
  if (turn.date) facts.dates = [turn.date];
  if (turn.status) facts.statuses = [turn.status];
  if (turn.customerQuote) facts.customerStatedExpectations = [turn.customerQuote];
  return facts;
}

export function mergeCaseFacts(base: CaseFacts, next: Partial<CaseFacts>): CaseFacts {
  return {
    orderId: next.orderId ?? base.orderId,
    amounts: [...base.amounts, ...(next.amounts ?? [])],
    dates: [...base.dates, ...(next.dates ?? [])],
    statuses: [...base.statuses, ...(next.statuses ?? [])],
    customerStatedExpectations: [
      ...base.customerStatedExpectations,
      ...(next.customerStatedExpectations ?? []),
    ],
  };
}

/** Renders the block to inject into every prompt, OUTSIDE the summarized
 * transcript — so a summarization pass on the transcript can't touch it. */
export function renderCaseFactsBlock(facts: CaseFacts): string {
  const lines = ["## Case facts (verbatim — do not paraphrase or round)"];
  if (facts.orderId) lines.push(`- Order ID: ${facts.orderId}`);
  for (const a of facts.amounts) lines.push(`- ${a.label}: ${a.value} ${a.currency}`);
  for (const d of facts.dates) lines.push(`- ${d.label}: ${d.value}`);
  for (const s of facts.statuses) lines.push(`- ${s.label}: ${s.value}`);
  for (const q of facts.customerStatedExpectations) lines.push(`- Customer stated: "${q}"`);
  return lines.join("\n");
}

/* ---------------------------------------------------------------------------
 * 2. TRIMMING VERBOSE TOOL OUTPUT BEFORE IT ACCUMULATES
 * -----------------------------------------------------------------------
 * An order-lookup tool returning its full record (shipping carrier metadata,
 * internal warehouse codes, tax line items, loyalty-program fields...) costs
 * the same context whether the task needs 3 fields or 40. Trim at the
 * boundary — right after the tool call returns — not later during a cleanup
 * pass, because by "later" the untrimmed copy has already been paid for.
 * ------------------------------------------------------------------------- */

export interface RawOrderLookup {
  [field: string]: unknown;
}

/** Keeps only the fields a return/refund task actually reasons over. */
export function trimForReturnFlow(raw: RawOrderLookup): Record<string, unknown> {
  const relevant = ["orderId", "status", "total", "currency", "returnEligibleUntil"];
  return Object.fromEntries(relevant.map((k) => [k, raw[k]]).filter(([, v]) => v !== undefined));
}

/* ---------------------------------------------------------------------------
 * 3. FINDINGS-FIRST, EXPLICIT SECTIONS — MITIGATING "LOST IN THE MIDDLE"
 * -----------------------------------------------------------------------
 * When several subagent results get concatenated into one synthesis prompt,
 * the naive order — dump result 1, then 2, then 3 — buries whichever result
 * lands in the middle. Two cheap countermeasures: put a short KEY FINDINGS
 * summary at the very top (so the load-bearing content sits at the position
 * the model attends to most reliably), and label every section so a finding
 * can be recovered by name instead of by position.
 * ------------------------------------------------------------------------- */

export interface SubagentResult {
  source: string;
  keyFinding: string;
  detail: string;
}

export function assembleAggregatedInput(results: SubagentResult[]): string {
  const summary = results.map((r) => `- [${r.source}] ${r.keyFinding}`).join("\n");
  const sections = results
    .map((r) => `### ${r.source}\n${r.detail}`)
    .join("\n\n");
  return `## Key findings (read first)\n${summary}\n\n## Detailed results\n${sections}`;
}

/* ---------------------------------------------------------------------------
 * 4. REQUIRING PROVENANCE METADATA ON SUBAGENT OUTPUT
 * -----------------------------------------------------------------------
 * A synthesis step downstream can't ask a subagent clarifying questions — by
 * the time it runs, the subagent's own context is gone. So the subagent's
 * OUTPUT has to carry what synthesis would otherwise have to ask for.
 * ------------------------------------------------------------------------- */

export interface SubagentFinding {
  claim: string;
  sourceLocation: string; // file path, URL, or document name
  collectedAt: string; // ISO 8601 — see 5.6 for why this matters downstream
  method: string; // "grep for X", "read file Y lines 1-40", "web search"
}

export function validateFindingHasMetadata(f: SubagentFinding): string[] {
  const missing: string[] = [];
  if (!f.sourceLocation) missing.push("sourceLocation");
  if (!f.collectedAt) missing.push("collectedAt");
  if (!f.method) missing.push("method");
  return missing;
}

async function main() {
  console.log("=== 1. Case facts block (never summarized) ===");
  let facts: CaseFacts = { amounts: [], dates: [], statuses: [], customerStatedExpectations: [] };
  facts = mergeCaseFacts(
    facts,
    extractCaseFacts({
      orderId: "A-88213-2",
      amount: { label: "Refund requested", value: 47.32, currency: "USD" },
      date: { label: "Order placed", value: "2026-03-03" },
      customerQuote: "I was told it would arrive before the 10th",
    }),
  );
  console.log(renderCaseFactsBlock(facts));

  console.log("\n=== 2. Trimming a 40-field order lookup down to 5 ===");
  const raw: RawOrderLookup = Object.fromEntries(
    Array.from({ length: 40 }, (_, i) => [`internalField${i}`, `value${i}`]),
  );
  Object.assign(raw, { orderId: "A-88213-2", status: "shipped", total: 47.32, currency: "USD", returnEligibleUntil: "2026-04-01" });
  const trimmed = trimForReturnFlow(raw);
  console.log(`raw fields: ${Object.keys(raw).length}, trimmed fields: ${Object.keys(trimmed).length}`);
  console.log(trimmed);

  console.log("\n=== 3. Findings-first aggregation ===");
  const aggregated = assembleAggregatedInput([
    { source: "billing-search", keyFinding: "Duplicate charge confirmed on 2026-03-03", detail: "Full transaction log: ..." },
    { source: "shipping-search", keyFinding: "Package delayed at customs", detail: "Full carrier trace: ..." },
    { source: "policy-search", keyFinding: "Duplicate charges are auto-refundable", detail: "Full policy text: ..." },
  ]);
  console.log(aggregated);

  console.log("\n=== 4. Provenance metadata validation ===");
  const incomplete: SubagentFinding = { claim: "Refund policy allows this", sourceLocation: "", collectedAt: "2026-03-03", method: "grep policy.md" };
  console.log("missing fields:", validateFindingHasMetadata(incomplete));
}

runIfMain(import.meta.url, main);
