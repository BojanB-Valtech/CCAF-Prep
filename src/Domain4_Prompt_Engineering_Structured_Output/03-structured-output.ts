/* ============================================================================
 * TASK 4.3 — STRUCTURED OUTPUT VIA TOOL USE AND JSON SCHEMAS
 * ----------------------------------------------------------------------------
 * Knowledge tested: tool use (tool_use) with JSON schemas as the most reliable
 * approach for guaranteed schema-compliant structured output, eliminating JSON
 * syntax errors; the distinction between tool_choice "auto" (the model may
 * return text instead of calling a tool), "any" (must call one, its choice),
 * and a forced named tool; that strict schemas eliminate syntax errors but not
 * semantic errors (line items that don't sum to the total, values in the wrong
 * field); schema design — required vs. optional fields, enum fields with
 * "other" + a detail string for extensible categories.
 *
 * Skills tested: defining extraction tools whose JSON schema is the output
 * contract and reading the tool_use response; tool_choice "any" when several
 * extraction schemas exist and the document type is unknown; forcing
 * {"type":"tool","name":"extract_metadata"} so a particular extraction runs
 * before enrichment; nullable fields where the source may not contain the
 * information, so the model does not fabricate to satisfy `required`; "unclear"
 * enum values and "other" + detail for extensible categorization; format
 * normalization rules in the prompt alongside a strict schema.
 *
 * SEE ALSO 2.3 (`npm run d2:distribution`), which owns the four tool_choice
 * variants and the forced-first-tool round trip. This file does not repeat
 * them; it covers the extraction-specific uses.
 *
 * VERIFIED AGAINST THE INSTALLED @anthropic-ai/sdk:
 *   - `ToolChoice` is a FOUR-member union — `auto | any | tool | none`
 *     (messages.d.ts:2534). The task statement names three; `none` is the one
 *     it omits. Any variant also accepts `disable_parallel_tool_use`.
 *   - `Tool.strict?: boolean` exists, documented as "When true, guarantees
 *     schema validation on tool names and inputs". The exam predates it.
 *   - There is also a non-tool route the exam does not mention:
 *     `output_config.format` = `{ type: "json_schema", schema }`
 *     (`OutputConfig` / `JSONOutputFormat`). ON THE EXAM, ANSWER "TOOL USE
 *     WITH A JSON SCHEMA" — it is the intended answer and still works. In new
 *     code, structured outputs are the better instrument: a schema for the
 *     *response*, with no pretend tool. Same caveat either way — see 4.4.
 *   - Neither route can express arithmetic or cross-field consistency: the
 *     schema dialect has no `minimum`/`maximum`/`minLength`, no recursion, and
 *     requires `additionalProperties: false`. That is the structural reason
 *     semantic errors survive schema validation.
 *
 * Run: npm run d4:structured        [needs ANTHROPIC_API_KEY]
 * ==========================================================================*/

import type { Message, Tool, ToolUseBlock } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

/* --- The schema is the output contract ---------------------------------- */

/**
 * Nothing here is a tool in the ordinary sense — there is no function to run.
 * The tool exists so the API will validate the model's output against a schema
 * and hand it back as parsed JSON in a `tool_use` block. Asking for JSON in
 * prose gets you a string you then have to parse, and the parse is what fails:
 * a trailing comma, a code fence, an apology in front of the object.
 *
 * Three design decisions in this schema are the exam's material:
 *
 *  1. NULLABLE, NOT ABSENT. `"type": ["string", "null"]` and a description
 *     saying so. A required non-nullable field is an instruction to produce
 *     *something* — which is exactly when a plausible value gets invented.
 *  2. ENUM WITH AN ESCAPE HATCH. A closed enum forces every unseen case into
 *     the nearest listed value, silently. `"other"` plus a detail string, and
 *     `"unclear"` for genuine ambiguity, keep those cases visible.
 *  3. THE MODEL'S OWN ARITHMETIC AS A FIELD. `calculated_total` sits next to
 *     `stated_total` so a mismatch is detectable downstream — the schema
 *     itself cannot check it. 4.4 does the checking.
 */
export const extractInvoiceTool: Tool = {
  name: "extract_invoice",
  description:
    "Records the fields extracted from an invoice. Call this exactly once per document with " +
    "everything the document states, and null for anything it does not.",
  input_schema: {
    type: "object",
    properties: {
      vendor_name: { type: ["string", "null"], description: "Legal entity issuing the invoice; null if not stated." },
      invoice_number: { type: ["string", "null"], description: "As printed, including any prefix; null if not stated." },
      issue_date: {
        type: ["string", "null"],
        description: "ISO 8601 (YYYY-MM-DD). Normalize from whatever format the document uses. Null if absent.",
      },
      currency: {
        type: ["string", "null"],
        description: "ISO 4217 code (USD, EUR, GBP). Null if the document shows an amount with no currency marker.",
      },
      line_items: {
        type: "array",
        description: "One entry per billed line. Empty array if the document has no itemization.",
        items: {
          type: "object",
          properties: {
            description: { type: "string" },
            quantity: { type: ["number", "null"] },
            unit_price: { type: ["number", "null"] },
            amount: { type: "number", description: "The line total as printed." },
          },
          required: ["description", "amount"],
        },
      },
      stated_total: { type: ["number", "null"], description: "The total as printed on the document." },
      calculated_total: {
        type: ["number", "null"],
        description: "The sum of line_items[].amount that you extracted. Do not copy stated_total here.",
      },
      payment_terms: {
        type: "string",
        enum: ["net_15", "net_30", "net_60", "due_on_receipt", "unclear", "other"],
        description:
          "Use 'unclear' when terms are mentioned but ambiguous, and 'other' with payment_terms_detail " +
          "for a term outside this list. Never guess a common default.",
      },
      payment_terms_detail: {
        type: ["string", "null"],
        description: "Required when payment_terms is 'other' or 'unclear': the terms text as printed.",
      },
    },
    required: ["vendor_name", "invoice_number", "line_items", "stated_total", "calculated_total", "payment_terms"],
  },
};

/**
 * A second schema for a different document type. The pair is the setup for
 * `tool_choice: "any"` below — two extractions, and the caller does not know
 * in advance which one the document warrants.
 */
export const extractReceiptTool: Tool = {
  name: "extract_receipt",
  description:
    "Records the fields extracted from a point-of-sale receipt: a single merchant, a timestamp, a " +
    "paid total, and no payment terms. Use this rather than extract_invoice when the document " +
    "records a completed payment rather than a request for one.",
  input_schema: {
    type: "object",
    properties: {
      merchant: { type: ["string", "null"] },
      purchased_at: { type: ["string", "null"], description: "ISO 8601 date-time; null if not stated." },
      total_paid: { type: ["number", "null"] },
      currency: { type: ["string", "null"], description: "ISO 4217 code." },
      payment_method: {
        type: "string",
        enum: ["card", "cash", "transfer", "unclear", "other"],
        description: "'unclear' when the receipt does not say; 'other' with payment_method_detail otherwise.",
      },
      payment_method_detail: { type: ["string", "null"] },
    },
    required: ["merchant", "total_paid", "payment_method"],
  },
};

/** ANTI-PATTERN: required, non-nullable, no escape hatch. Guarantees invention. */
export const brittleInvoiceTool: Tool = {
  name: "extract_invoice_brittle",
  description: "Extracts invoice fields.",
  input_schema: {
    type: "object",
    properties: {
      vendor_name: { type: "string" },
      issue_date: { type: "string" },
      payment_terms: { type: "string", enum: ["net_15", "net_30", "net_60"] },
      stated_total: { type: "number" },
    },
    // Every field required and non-nullable: an undated invoice with unusual
    // terms cannot be represented truthfully, so the model picks a date and
    // rounds the terms to net_30. The output validates. It is also wrong.
    required: ["vendor_name", "issue_date", "payment_terms", "stated_total"],
  },
};

/* --- Normalization rules belong in the prompt --------------------------- */

/**
 * The schema can say a field is a string. It cannot say *which* string: the
 * dialect has no pattern, no format constraints worth relying on, no "pick the
 * later date when two appear". Those rules are prose, and they have to travel
 * with the schema or the field comes back in whatever shape the source used.
 */
export const NORMALIZATION_RULES = [
  "Dates: emit ISO 8601 (YYYY-MM-DD). '3/4/24' is ambiguous — if the document has no other signal of locale, return null rather than guessing day-first or month-first.",
  "Amounts: a bare number, no currency symbol, no thousands separators. '1.234,56' with European punctuation is 1234.56.",
  "Currency: the ISO 4217 code, not the symbol. '$' alone is ambiguous between USD, CAD and AUD — return null unless the document disambiguates.",
  "Vendor: the legal entity as printed, without trailing 'Ltd.'/'Inc.' normalization and without expanding abbreviations.",
  "Never carry a value from one field into another to make a field non-null.",
] as const;

export function buildExtractionPrompt(document: string): string {
  return [
    "Extract the fields defined by the tool schema from the document below.",
    "",
    "Normalization rules:",
    ...NORMALIZATION_RULES.map((r) => `  - ${r}`),
    "",
    "If the document does not state a field, return null for it. A null is a correct answer; an",
    "invented value is not.",
    "",
    "<document>",
    document,
    "</document>",
  ].join("\n");
}

/* --- Reading the result ------------------------------------------------- */

/**
 * Narrowing by discriminant rather than casting: `content` is a union, and the
 * response may contain text blocks alongside the tool_use (a preamble, or —
 * under `auto` — instead of it).
 */
export function firstToolUse(message: Message): ToolUseBlock | undefined {
  return message.content.find((b): b is ToolUseBlock => b.type === "tool_use");
}

export interface ExtractionResult {
  /** Which schema the model chose — the classification, under `any`. */
  schema: string;
  data: Record<string, unknown>;
}

export function readExtraction(message: Message): ExtractionResult | null {
  const block = firstToolUse(message);
  if (!block) return null; // under "auto" this is the case you must handle
  return { schema: block.name, data: block.input as Record<string, unknown> };
}

/* --- tool_choice, for extraction ---------------------------------------- */

/**
 * `any` is the answer to "several extraction schemas exist and I don't know
 * the document type". It guarantees a tool call — so never a prose answer to
 * parse — while leaving the *choice* of schema to the model, which makes the
 * choice itself a classification you can read off `block.name`.
 *
 * `auto` is the one that bites here: the model is free to reply "This looks
 * like a receipt for $42." and satisfy the request. Every `auto` caller needs
 * the no-tool_use branch. Forcing a named tool is 2.3's example.
 */
export async function extractUnknownDocumentType(document: string): Promise<ExtractionResult | null> {
  const message = await client.messages.create({
    model: MODEL,
    max_tokens: 2048,
    tools: [extractInvoiceTool, extractReceiptTool],
    // Must call one of the two; may choose which. Also caps it at one call.
    tool_choice: { type: "any", disable_parallel_tool_use: true },
    messages: [{ role: "user", content: buildExtractionPrompt(document) }],
  });
  return readExtraction(message);
}

/** ANTI-PATTERN: the format described in prose, with the parse left to you. */
export function buildJsonInProsePrompt(document: string): string {
  return (
    "Extract the invoice fields and respond with JSON only, no other text. Use the keys " +
    "vendor_name, invoice_number, issue_date, line_items, stated_total.\n\n" +
    document
  );
}

async function main() {
  console.log("=== The schema, as sent ===");
  console.log(JSON.stringify(extractInvoiceTool.input_schema, null, 2));

  console.log("\n=== Three design decisions ===");
  console.log("  nullable      vendor_name/issue_date/currency accept null — absent is representable");
  console.log("  enum + escape payment_terms has 'unclear' and 'other' + payment_terms_detail");
  console.log("  self-check    calculated_total sits beside stated_total (validated in 4.4)");
  console.log("\n  anti-pattern: every field required and non-nullable, closed enum:");
  console.log("  " + JSON.stringify(brittleInvoiceTool.input_schema.required));

  console.log("\n=== Normalization rules travel with the schema ===");
  for (const rule of NORMALIZATION_RULES) console.log(`  - ${rule}`);

  if (skipWithoutApiKey("the live extraction examples")) return;

  const invoice = [
    "NORTHWIND TRADING LTD",
    "Invoice NW-2291        Issued 14 March 2024",
    "",
    "  Consulting, February        18.5 hrs @ 220.00      4,070.00",
    "  Travel reimbursement                                 312.40",
    "",
    "  TOTAL DUE                                        EUR 4,382.40",
    "  Payment within two weeks of receipt, please.",
  ].join("\n");

  console.log("\n=== tool_choice: 'any' across two schemas, document type unknown ===");
  const result = await extractUnknownDocumentType(invoice);
  if (!result) {
    console.log("  no tool_use block — cannot happen under 'any'; the model must call one");
  } else {
    console.log(`  schema chosen: ${result.schema}`);
    console.log(JSON.stringify(result.data, null, 2));
    console.log("\n  Things to look at in that output:");
    console.log("   - issue_date normalized to 2024-03-14 from '14 March 2024'");
    console.log("   - payment_terms: 'two weeks' is not net_15 — expect 'other' or 'unclear' + detail");
    console.log("   - calculated_total vs. stated_total: schema-valid either way (4.4 checks it)");
  }

  console.log("\n=== The same request under 'auto' — text is a legal answer ===");
  const auto = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    tools: [extractInvoiceTool, extractReceiptTool],
    tool_choice: { type: "auto" },
    messages: [{ role: "user", content: `Is this an invoice or a receipt?\n\n${invoice}` }],
  });
  const block = firstToolUse(auto);
  console.log(`  stop_reason: ${auto.stop_reason}`);
  console.log(
    block
      ? `  called ${block.name} — but nothing guaranteed that; the branch below is why 'auto' needs a fallback`
      : `  returned text, no tool_use: ${JSON.stringify(auto.content.find((b) => b.type === "text")?.text?.slice(0, 120))}`
  );
}

runIfMain(import.meta.url, main);
