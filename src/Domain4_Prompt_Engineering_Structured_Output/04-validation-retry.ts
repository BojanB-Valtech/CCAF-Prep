/* ============================================================================
 * TASK 4.4 — VALIDATION, RETRY AND FEEDBACK LOOPS FOR EXTRACTION QUALITY
 * ----------------------------------------------------------------------------
 * Knowledge tested: retry-with-error-feedback — appending the specific
 * validation errors to the prompt on retry to guide the correction; the limits
 * of retry, which is ineffective when the information is simply absent from
 * the source (as opposed to format or structural errors); feedback loop design
 * — tracking which code constructs trigger findings (a detected_pattern field)
 * so dismissal patterns can be analyzed; the difference between semantic
 * validation errors (values don't sum, wrong field placement) and schema
 * syntax errors (eliminated by tool use).
 *
 * Skills tested: follow-up requests carrying the original document, the failed
 * extraction and the specific errors, for self-correction; identifying when
 * retries will not help (the information lives in a document you did not
 * provide) versus when they will (format mismatches, structural output
 * errors); adding detected_pattern to structured findings to analyze false
 * positives when developers dismiss them; self-correction flows that extract
 * calculated_total alongside stated_total to flag discrepancies, and
 * conflict_detected booleans for inconsistent source data.
 *
 * WHY THERE IS ANYTHING LEFT TO VALIDATE: 4.3's schema guarantees the shape.
 * It cannot express "these numbers sum" or "this date precedes that one" —
 * the structured-output schema dialect has no arithmetic and no cross-field
 * constraints at all. So every check below is application code by necessity,
 * not by preference.
 *
 * Pydantic, named in the exam's Technologies list, is this same pattern in
 * Python: schema validation catches shape errors, a validator function
 * catches semantic ones, and a caught error feeds a retry. This file is
 * TypeScript, so it's the validators/retry-message-builder below doing
 * Pydantic's job rather than the library itself.
 *
 * The validators, the retry-message builder and the futility classifier are
 * deterministic and always run. The live self-correction round trip at the end
 * needs a key.
 *
 * Run: npm run d4:validation        [API key for the last section only]
 * ==========================================================================*/

import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";
import { buildExtractionPrompt, extractInvoiceTool, readExtraction } from "./03-structured-output.js";

/* --- Two kinds of error, only one of which tool use removes ------------- */

/**
 *   SYNTAX / SHAPE                        SEMANTIC
 *   unbalanced braces, a code fence,      line items that don't sum to the
 *   a missing field, a string where       total, a vendor name in the
 *   a number belongs                      invoice_number field, an issue
 *                                         date after the due date
 *
 *   ELIMINATED by tool use / a strict     SURVIVES it. The output validates
 *   schema — the API will not return      perfectly and is still wrong.
 *   an input that fails the schema
 *
 * Everything this file does lives in the right-hand column.
 */
export type ValidationCode =
  | "totals_mismatch"
  | "field_placement"
  | "source_conflict"
  | "missing_required_value"
  | "format_not_normalized";

export interface ValidationError {
  code: ValidationCode;
  field: string;
  message: string;
  /** What the extraction said, so the retry can quote it back. */
  observed?: unknown;
}

export interface LineItem {
  description: string;
  quantity?: number | null;
  unit_price?: number | null;
  amount: number;
}

export interface InvoiceExtraction {
  vendor_name: string | null;
  invoice_number: string | null;
  issue_date?: string | null;
  due_date?: string | null;
  currency?: string | null;
  line_items: LineItem[];
  stated_total: number | null;
  /** The model's own sum, extracted as a field precisely so it can disagree. */
  calculated_total: number | null;
  payment_terms: string;
  payment_terms_detail?: string | null;
  /** Set by the model when the document itself is internally inconsistent. */
  conflict_detected?: boolean;
  conflict_description?: string | null;
}

/* --- Semantic validators ------------------------------------------------ */

/**
 * The self-correction trick from the task statement: ask for `calculated_total`
 * *alongside* `stated_total` rather than asking the model to check its own
 * arithmetic. Two independently produced numbers can be compared by code; an
 * assertion that they match cannot be.
 */
export function checkTotals(extraction: InvoiceExtraction, tolerance = 0.01): ValidationError[] {
  const errors: ValidationError[] = [];
  const summed = extraction.line_items.reduce((n, item) => n + item.amount, 0);

  if (extraction.calculated_total !== null && Math.abs(summed - extraction.calculated_total) > tolerance) {
    errors.push({
      code: "totals_mismatch",
      field: "calculated_total",
      message: `calculated_total is ${extraction.calculated_total} but the extracted line items sum to ${summed.toFixed(2)}.`,
      observed: extraction.calculated_total,
    });
  }

  if (
    extraction.stated_total !== null &&
    extraction.calculated_total !== null &&
    Math.abs(extraction.stated_total - extraction.calculated_total) > tolerance
  ) {
    errors.push({
      code: "totals_mismatch",
      field: "stated_total",
      message:
        `stated_total (${extraction.stated_total}) does not equal calculated_total ` +
        `(${extraction.calculated_total}). Either a line item is missing or misread, or the ` +
        `document includes tax or a discount that is not itemized.`,
      observed: { stated: extraction.stated_total, calculated: extraction.calculated_total },
    });
  }

  return errors;
}

/**
 * Wrong-field placement is the second semantic failure the task statement
 * names. It is detectable by cheap shape tests — a currency code sitting in a
 * name field, a number in an identifier — which is exactly the kind of check
 * the schema's `type: "string"` waves through.
 */
export function checkFieldPlacement(extraction: InvoiceExtraction): ValidationError[] {
  const errors: ValidationError[] = [];

  if (extraction.currency && !/^[A-Z]{3}$/.test(extraction.currency)) {
    errors.push({
      code: "format_not_normalized",
      field: "currency",
      message: `currency must be an ISO 4217 code such as EUR, got ${JSON.stringify(extraction.currency)}.`,
      observed: extraction.currency,
    });
  }

  if (extraction.issue_date && !/^\d{4}-\d{2}-\d{2}$/.test(extraction.issue_date)) {
    errors.push({
      code: "format_not_normalized",
      field: "issue_date",
      message: `issue_date must be ISO 8601 (YYYY-MM-DD), got ${JSON.stringify(extraction.issue_date)}.`,
      observed: extraction.issue_date,
    });
  }

  if (extraction.vendor_name && /^[A-Z]{3}$|^[\d.,]+$/.test(extraction.vendor_name.trim())) {
    errors.push({
      code: "field_placement",
      field: "vendor_name",
      message: `vendor_name looks like a currency code or an amount, not an entity name: ${JSON.stringify(extraction.vendor_name)}.`,
      observed: extraction.vendor_name,
    });
  }

  if (extraction.invoice_number && /^\d{4}-\d{2}-\d{2}$/.test(extraction.invoice_number)) {
    errors.push({
      code: "field_placement",
      field: "invoice_number",
      message: `invoice_number holds a date. The invoice number and the issue date have probably been swapped.`,
      observed: extraction.invoice_number,
    });
  }

  if (extraction.issue_date && extraction.due_date && extraction.due_date < extraction.issue_date) {
    errors.push({
      code: "field_placement",
      field: "due_date",
      message: `due_date (${extraction.due_date}) precedes issue_date (${extraction.issue_date}).`,
    });
  }

  if ((extraction.payment_terms === "other" || extraction.payment_terms === "unclear") && !extraction.payment_terms_detail) {
    errors.push({
      code: "missing_required_value",
      field: "payment_terms_detail",
      message: `payment_terms is '${extraction.payment_terms}', which requires payment_terms_detail quoting the terms as printed.`,
    });
  }

  return errors;
}

/**
 * `conflict_detected` is a different instrument from the validators above.
 * Those catch the model misreading a consistent document. This one is the
 * model reporting that the *document* disagrees with itself — which no
 * downstream check can distinguish from a misread, because both look like
 * two numbers that don't reconcile.
 */
export function checkDeclaredConflict(extraction: InvoiceExtraction): ValidationError[] {
  if (!extraction.conflict_detected) return [];
  return [
    {
      code: "source_conflict",
      field: "conflict_description",
      message:
        extraction.conflict_description ??
        "conflict_detected is true but conflict_description is empty — the conflict cannot be triaged.",
    },
  ];
}

export function validateExtraction(extraction: InvoiceExtraction): ValidationError[] {
  return [
    ...checkTotals(extraction),
    ...checkFieldPlacement(extraction),
    ...checkDeclaredConflict(extraction),
  ];
}

/* --- When a retry is worth spending ------------------------------------- */

export interface RetryVerdict {
  retry: boolean;
  reason: string;
}

/**
 * The limit the exam is testing: a retry re-runs the model over the same
 * bytes. If the answer is not in those bytes, the second attempt has exactly
 * the information the first had — and pressing harder converts an honest
 * `null` into an invented value, which is worse than the failure you started
 * with.
 *
 *   RETRY HELPS                          RETRY DOES NOT HELP
 *   the value is in the document,        the value is in another document
 *     misread or unnormalized              you did not supply
 *   fields swapped                       the document genuinely omits it
 *   arithmetic slip                      the document contradicts itself
 *                                          (escalate; it is a source defect)
 */
export function retryWillHelp(errors: ValidationError[], evidence: { presentInSource: boolean }): RetryVerdict {
  if (errors.length === 0) return { retry: false, reason: "extraction passed validation" };

  if (errors.some((e) => e.code === "source_conflict")) {
    return {
      retry: false,
      reason:
        "the source contradicts itself — a retry re-reads the same contradiction. Route to a human " +
        "or to the system of record.",
    };
  }

  if (!evidence.presentInSource) {
    return {
      retry: false,
      reason:
        "the required value is not in the supplied document. Retrying pressures the model to " +
        "fabricate. Fetch the missing document, or accept the null.",
    };
  }

  const retryable: ValidationCode[] = ["totals_mismatch", "field_placement", "format_not_normalized", "missing_required_value"];
  return {
    retry: errors.every((e) => retryable.includes(e.code)),
    reason: "format and structural errors over information that is present — a corrected re-read can fix these",
  };
}

/* --- The retry message -------------------------------------------------- */

/**
 * Three things go back, and the exam names all three: the original document
 * (the model has no memory of it), the extraction that failed (so it can be
 * corrected rather than redone from scratch, which tends to reintroduce the
 * fields that were right), and the specific errors. "That was wrong, try
 * again" supplies none of them and reliably produces a differently wrong
 * answer.
 */
export function buildRetryMessages(
  document: string,
  failed: InvoiceExtraction,
  errors: ValidationError[]
): MessageParam[] {
  return [
    { role: "user", content: buildExtractionPrompt(document) },
    {
      role: "assistant",
      content: `I extracted:\n${JSON.stringify(failed, null, 2)}`,
    },
    {
      role: "user",
      content: [
        "That extraction failed validation. The specific problems:",
        "",
        ...errors.map((e, i) => `  ${i + 1}. [${e.field}] ${e.message}`),
        "",
        "Re-read the document and call extract_invoice again. Keep every field that was correct,",
        "change only what the errors above identify, and if a value the errors ask about is not",
        "stated in the document, return null for it rather than supplying a plausible one.",
      ].join("\n"),
    },
  ];
}

/** ANTI-PATTERN: a retry with no document, no prior output, and no specifics. */
export function buildVagueRetry(): string {
  return "That wasn't right. Please try the extraction again and be more accurate this time.";
}

/* --- Closing the loop on false positives -------------------------------- */

/**
 * `detected_pattern` is the field that makes dismissals analyzable. Without
 * it you learn that 13 of 16 comment findings were dismissed; with it you
 * learn that all 13 were the same construct, and that the criterion (4.1)
 * needs one clause, not a rewrite.
 */
export interface Finding {
  id: string;
  location: string;
  category: string;
  severity: "critical" | "major" | "minor";
  issue: string;
  /** The construct that triggered the finding — a label, not the source text. */
  detected_pattern: string;
  dismissed?: boolean;
}

export interface PatternRollup {
  detected_pattern: string;
  raised: number;
  dismissed: number;
  dismissalRate: number;
  action: "add-exclusion-clause" | "watch" | "keep";
}

export function rollupByPattern(findings: Finding[], noisyAbove = 0.6): PatternRollup[] {
  const byPattern = new Map<string, { raised: number; dismissed: number }>();
  for (const f of findings) {
    const entry = byPattern.get(f.detected_pattern) ?? { raised: 0, dismissed: 0 };
    entry.raised++;
    if (f.dismissed) entry.dismissed++;
    byPattern.set(f.detected_pattern, entry);
  }

  return [...byPattern.entries()]
    .map(([detected_pattern, { raised, dismissed }]) => {
      const dismissalRate = dismissed / raised;
      return {
        detected_pattern,
        raised,
        dismissed,
        dismissalRate,
        action:
          dismissalRate > noisyAbove
            ? ("add-exclusion-clause" as const)
            : dismissalRate > 0.25
              ? ("watch" as const)
              : ("keep" as const),
      };
    })
    .sort((a, b) => b.dismissalRate - a.dismissalRate);
}

/* --- Fixtures for the offline demo -------------------------------------- */

const SAMPLE_DOCUMENT = [
  "NORTHWIND TRADING LTD",
  "Invoice NW-2291        Issued 14 March 2024",
  "",
  "  Consulting, February        18.5 hrs @ 220.00      4,070.00",
  "  Travel reimbursement                                 312.40",
  "",
  "  TOTAL DUE                                        EUR 4,382.40",
  "  Payment within two weeks of receipt, please.",
].join("\n");

/** Schema-perfect, semantically broken in four different ways. */
const BROKEN_EXTRACTION: InvoiceExtraction = {
  vendor_name: "EUR",
  invoice_number: "2024-03-14",
  issue_date: "14/03/2024",
  currency: "€",
  line_items: [
    { description: "Consulting, February", quantity: 18.5, unit_price: 220, amount: 4070 },
    { description: "Travel reimbursement", quantity: null, unit_price: null, amount: 312.4 },
  ],
  stated_total: 4382.4,
  calculated_total: 4070,
  payment_terms: "other",
  payment_terms_detail: null,
};

async function main() {
  console.log("=== A schema-valid extraction, validated ===");
  console.log(JSON.stringify(BROKEN_EXTRACTION, null, 2));
  const errors = validateExtraction(BROKEN_EXTRACTION);
  console.log(`\n  ${errors.length} semantic errors that the JSON schema could not express:`);
  for (const e of errors) console.log(`    [${e.code}] ${e.field}: ${e.message}`);

  console.log("\n=== Will a retry help? ===");
  console.log("  value present in source:", retryWillHelp(errors, { presentInSource: true }));
  console.log("  value absent from source:", retryWillHelp(errors, { presentInSource: false }));
  console.log(
    "  source contradicts itself:",
    retryWillHelp([{ code: "source_conflict", field: "stated_total", message: "two different totals printed" }], {
      presentInSource: true,
    })
  );

  console.log("\n=== The retry request, as sent ===");
  for (const m of buildRetryMessages(SAMPLE_DOCUMENT, BROKEN_EXTRACTION, errors)) {
    const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    console.log(`\n  [${m.role}]\n${text.split("\n").map((l) => "    " + l).join("\n")}`);
  }
  console.log(`\n  anti-pattern: "${buildVagueRetry()}"`);

  console.log("\n=== detected_pattern makes dismissals analyzable ===");
  const findings: Finding[] = [
    { id: "f1", location: "a.ts:10", category: "comment-accuracy", severity: "minor", issue: "…", detected_pattern: "comment-mentions-param-not-in-signature", dismissed: true },
    { id: "f2", location: "b.ts:22", category: "comment-accuracy", severity: "minor", issue: "…", detected_pattern: "comment-mentions-param-not-in-signature", dismissed: true },
    { id: "f3", location: "c.ts:31", category: "comment-accuracy", severity: "minor", issue: "…", detected_pattern: "comment-mentions-param-not-in-signature", dismissed: true },
    { id: "f4", location: "d.ts:12", category: "comment-accuracy", severity: "major", issue: "…", detected_pattern: "comment-states-return-contradicting-code", dismissed: false },
    { id: "f5", location: "e.ts:88", category: "security", severity: "critical", issue: "…", detected_pattern: "request-value-interpolated-into-sql", dismissed: false },
    { id: "f6", location: "f.ts:14", category: "security", severity: "critical", issue: "…", detected_pattern: "module-constant-interpolated-into-sql", dismissed: true },
    { id: "f7", location: "g.ts:41", category: "security", severity: "critical", issue: "…", detected_pattern: "module-constant-interpolated-into-sql", dismissed: true },
  ];
  for (const row of rollupByPattern(findings)) {
    console.log(
      `  ${row.detected_pattern.padEnd(46)} ${row.dismissed}/${row.raised} dismissed  ->  ${row.action}`
    );
  }
  console.log(
    "\n  Category-level precision said 'security is noisy'. The pattern rollup says one construct is,"
  );
  console.log("  and names the exclusion clause to add: a constant defined in the same module.");

  if (skipWithoutApiKey("the live self-correction round trip")) return;

  console.log("\n=== Live: feeding the errors back ===");
  const corrected = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    tools: [extractInvoiceTool],
    tool_choice: { type: "tool", name: "extract_invoice" },
    messages: buildRetryMessages(SAMPLE_DOCUMENT, BROKEN_EXTRACTION, errors),
  });

  const result = readExtraction(corrected);
  if (!result) {
    console.log("  no tool_use block returned");
    return;
  }
  console.log(JSON.stringify(result.data, null, 2));
  const remaining = validateExtraction(result.data as unknown as InvoiceExtraction);
  console.log(`\n  ${remaining.length} errors remaining after one retry:`);
  for (const e of remaining) console.log(`    [${e.code}] ${e.field}: ${e.message}`);
  console.log(
    "\n  A residual totals_mismatch here is the honest outcome, not a failure: 4,070 + 312.40 is"
  );
  console.log("  4,382.40, so if it persists the line items were misread — re-check, don't re-prompt.");
}

runIfMain(import.meta.url, main);
