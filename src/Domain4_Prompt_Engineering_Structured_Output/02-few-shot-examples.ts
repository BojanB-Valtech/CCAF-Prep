/* ============================================================================
 * TASK 4.2 — FEW-SHOT PROMPTING FOR CONSISTENCY AND QUALITY
 * ----------------------------------------------------------------------------
 * Knowledge tested: few-shot examples as the most effective technique when
 * detailed instructions alone produce inconsistent formatting; their role in
 * demonstrating ambiguous-case handling (tool selection for ambiguous
 * requests, branch-level coverage gaps); how examples let the model
 * generalize judgment to novel patterns rather than matching only the cases
 * you listed; their effectiveness at reducing hallucination in extraction
 * (informal measurements, varied document structures).
 *
 * Skills tested: 2–4 targeted examples for ambiguous scenarios that show why
 * one action was chosen over a plausible alternative; examples that pin the
 * output format (location, issue, severity, suggested fix); examples
 * separating acceptable code patterns from genuine issues to cut false
 * positives while still generalizing; examples covering varied document
 * structures (inline citations vs. bibliographies, methodology sections vs.
 * embedded details); examples that fix empty/null extraction of fields that
 * are present but formatted unusually.
 *
 * HOW MANY EXAMPLES — three different numbers are in play, so none is quoted
 * as settled:
 *   - this task statement says 2–4
 *   - task 3.5's statement says 2–3 (see 03-…/05-iterative-refinement.md §1)
 *   - the prompt-engineering docs say 3–5
 * 3–4 satisfies all three. The count matters far less than whether the set
 * covers the ambiguous case; an audit for that is below.
 *
 * NOTHING HERE CALLS THE API — it builds prompts and audits example sets, both
 * checkable offline. Export a prompt and send it from a scratch file to see
 * the effect live.
 *
 * Run: npm run d4:fewshot
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* --- The shape that does the work --------------------------------------- */

/**
 * The exam's phrasing is precise: examples "show reasoning for why one action
 * was chosen over plausible alternatives". An example that shows only
 * input -> output teaches the mapping for that input. An example that names
 * the alternative it rejected teaches the *boundary*, which is what
 * generalizes to inputs you never wrote down.
 *
 * So `rejected` and `reasoning` are not decoration. They are the difference
 * between a lookup table and a demonstrated judgment.
 */
export interface FewShotExample {
  input: string;
  /** The output, verbatim in the format you want back. */
  chosen: string;
  /** The plausible thing a naive reading would have done instead. */
  rejected?: string;
  /** Why `chosen` beat `rejected` for this input. */
  reasoning?: string;
}

/**
 * Wrapped in tags so the model can tell demonstrations from instructions —
 * without them, a long example block reads as more prose to follow.
 */
export function renderExamples(examples: FewShotExample[]): string {
  const rendered = examples.map((ex) => {
    const parts = [`  <input>${ex.input}</input>`, `  <output>${ex.chosen}</output>`];
    if (ex.rejected) parts.push(`  <rejected>${ex.rejected}</rejected>`);
    if (ex.reasoning) parts.push(`  <reasoning>${ex.reasoning}</reasoning>`);
    return `<example>\n${parts.join("\n")}\n</example>`;
  });
  return `<examples>\n${rendered.join("\n")}\n</examples>`;
}

export function buildFewShotPrompt(instructions: string, examples: FewShotExample[], task: string): string {
  return `${instructions}\n\n${renderExamples(examples)}\n\n${task}`;
}

/* --- 1. Ambiguous tool selection ---------------------------------------- */

/**
 * The instruction "use the right tool for the request" is already true and
 * already useless: the hard requests are the ones where two tools both fit.
 * Each example below sits on that boundary and names the loser.
 */
export const AMBIGUOUS_TOOL_EXAMPLES: FewShotExample[] = [
  {
    input: "Where do we handle refund limits?",
    chosen: `grep_code(pattern: "refund.*limit|limit.*refund")`,
    rejected: `find_files(glob: "**/refund*.ts")`,
    reasoning:
      "The question is about a rule, not a file. The rule may well live in billing.ts; a filename " +
      "glob only finds it if someone named the file after it.",
  },
  {
    input: "Show me the refund service.",
    chosen: `find_files(glob: "**/refund*.{ts,js}")`,
    rejected: `grep_code(pattern: "refund")`,
    reasoning:
      "Here the user named an artifact, not a behavior. Grepping the term returns every call site " +
      "and buries the one file asked for.",
  },
  {
    input: "Has the refund limit changed recently?",
    chosen: `git_log(path: "src/billing/", since: "90 days")`,
    rejected: `grep_code(pattern: "refund.*limit")`,
    reasoning:
      "\"Changed\" is a question about history. Searching current code shows the present value and " +
      "cannot answer whether it moved.",
  },
  {
    input: "Is the refund limit documented anywhere?",
    chosen: `search_docs(query: "refund limit")`,
    rejected: `grep_code(pattern: "refund limit")`,
    reasoning:
      "Prose lives outside the code index. Code search would miss the runbook that actually answers it.",
  },
];

export const TOOL_SELECTION_INSTRUCTIONS =
  "Pick exactly one tool per request. When two tools could plausibly answer, prefer the one that " +
  "matches what the user is asking *about* (a behavior, an artifact, a change over time, or prose) " +
  "rather than the one whose name shares a word with the request.";

/* --- 2. Format consistency ---------------------------------------------- */

/**
 * The exam's scenario: detailed instructions describe the format and the
 * output still varies run to run. Prose has to be interpreted; an example is
 * copied. One well-formed instance pins field order, casing, and what an
 * absent value looks like — all things prose leaves open.
 */
export const FINDING_FORMAT_EXAMPLES: FewShotExample[] = [
  {
    input: "checkout.ts line 42: `const rate = fx[currency];` with `currency` from the request body",
    chosen:
      "location: checkout.ts:42\n" +
      "issue: Request-supplied `currency` indexes `fx` with no membership check; an unknown code yields `undefined` and the total becomes NaN.\n" +
      "severity: major\n" +
      "suggested_fix: Validate `currency` against Object.keys(fx) and return 400 before the lookup.",
    rejected: "In checkout.ts there's a potential issue with currency handling that should be looked at.",
    reasoning:
      "The rejected form is not wrong, it is unactionable: no line, no mechanism, no severity, " +
      "nothing to apply. All four fields are present and in a fixed order in the chosen form.",
  },
  {
    input: "worker.ts line 88: a `catch` that calls `logger.warn(e)` and continues",
    chosen:
      "location: worker.ts:88\n" +
      "issue: The catch logs and continues, so a failed flush is reported as a successful run to the caller.\n" +
      "severity: minor\n" +
      "suggested_fix: Rethrow after logging, or return a failed status the caller can branch on.",
    reasoning:
      "Same four fields, a different severity level — the set has to show more than one value of " +
      "`severity` or the model reads the first one as the constant.",
  },
];

/* --- 3. Acceptable pattern vs. genuine issue ---------------------------- */

/**
 * 4.1 cut false positives by naming the criterion. Examples cut the ones the
 * criterion still can't resolve, because the difference lives in context the
 * rule can't carry: the same construct is fine here and a bug there.
 *
 * Both members of the pair are required. A set containing only issues teaches
 * "find something"; the negative example is what teaches restraint — and
 * because it is a demonstration rather than an exclusion list, it transfers
 * to constructs you never enumerated.
 */
export const FALSE_POSITIVE_EXAMPLES: FewShotExample[] = [
  {
    input: 'db.query(`SELECT * FROM users WHERE role = \'${ROLE_ADMIN}\'`)  // ROLE_ADMIN is a module constant',
    chosen: "no finding",
    rejected: "severity: critical — SQL injection via template literal",
    reasoning:
      "Interpolation alone is not the defect; reachability from untrusted input is. `ROLE_ADMIN` is " +
      "a literal defined in this module, so no caller can influence the query text.",
  },
  {
    input: "db.query(`SELECT * FROM users WHERE role = '${req.query.role}'`)",
    chosen:
      "location: users.ts:31\n" +
      "issue: `req.query.role` is interpolated into SQL text, so a caller controls the query.\n" +
      "severity: critical\n" +
      "suggested_fix: Use a parameterized placeholder and pass `role` as a bound value.",
    reasoning: "Same construct as above; the difference is that the value originates in the request.",
  },
  {
    input: "`items[0].price` inside `if (items.length > 0) { ... }`",
    chosen: "no finding",
    rejected: "severity: major — unchecked array index",
    reasoning:
      "The guard is in the enclosing block. Report an unchecked index only when no dominating check " +
      "exists on the path, not whenever a literal index appears.",
  },
];

/* --- 4. Varied document structures -------------------------------------- */

/**
 * The hallucination the exam describes is not invention from nothing — it is
 * what a model does when a field is *required* and the document puts it
 * somewhere the model did not expect. It fills the field. Examples that show
 * the same field arriving in three different shapes (and one showing a
 * correct `null`) fix that more reliably than any instruction to "be careful".
 */
export const VARIED_STRUCTURE_EXAMPLES: FewShotExample[] = [
  {
    input:
      "…as shown previously (Okonkwo et al., 2019). Samples were held at roughly room temperature " +
      "overnight before assay.",
    chosen:
      '{ "citations": [{ "style": "inline", "text": "Okonkwo et al., 2019" }], ' +
      '"temperature_c": 21, "temperature_verbatim": "roughly room temperature", ' +
      '"duration_hours": null, "duration_verbatim": "overnight" }',
    reasoning:
      "Two informal measurements. Both get a normalized value where one is defensible (room " +
      "temperature ≈ 21 °C) and `null` where it is not (\"overnight\" is not a number of hours), " +
      "and both keep the source wording so a reader can audit the normalization.",
  },
  {
    input:
      "…as shown previously [7].\n\nREFERENCES\n[7] Okonkwo A, et al. J. Mat. Sci. 2019;44:117-129.",
    chosen:
      '{ "citations": [{ "style": "bibliography", "marker": "[7]", ' +
      '"text": "Okonkwo A, et al. J. Mat. Sci. 2019;44:117-129." }], ' +
      '"temperature_c": null, "temperature_verbatim": null, ' +
      '"duration_hours": null, "duration_verbatim": null }',
    rejected: '{ "citations": [{ "style": "inline", "text": "[7]" }], "temperature_c": 20 }',
    reasoning:
      "The marker has to be resolved against the reference list rather than captured as the " +
      "citation. Nothing in this passage states a temperature, so the field is null — the rejected " +
      "output invented 20 °C to avoid an empty required field.",
  },
  {
    input:
      "2. Methods\nAll runs used the standard protocol (Appendix B) at 21 ± 1 °C for 12 h.",
    chosen:
      '{ "citations": [], "temperature_c": 21, "temperature_verbatim": "21 ± 1 °C", ' +
      '"duration_hours": 12, "duration_verbatim": "12 h" }',
    reasoning:
      "A dedicated methodology section, where the earlier examples had the same facts embedded in " +
      "running prose. Same fields, same output shape — the section heading changes nothing.",
  },
];

export const EXTRACTION_INSTRUCTIONS =
  "Extract the fields below. Where a value is stated informally, record a normalized value only if " +
  "the text supports one, and always keep the source wording in the matching `_verbatim` field. " +
  "If the passage does not state a field, return null for it. Never infer a value from a typical " +
  "or default case.";

/* --- Auditing an example set -------------------------------------------- */

export interface ExampleSetAudit {
  count: number;
  countInRange: boolean;
  /** At least one example shows the alternative that was rejected. */
  showsRejectedAlternative: boolean;
  /** At least one example demonstrates producing nothing / null. */
  showsNegativeCase: boolean;
  /** Not every example produces the same output — the set is not a constant. */
  outputsVary: boolean;
  /** Defects: the set will teach the wrong thing as it stands. */
  problems: string[];
  /** Worth a look, but legitimate for some tasks. */
  notes: string[];
}

/**
 * The failure modes worth catching are the ones that make a set look thorough
 * while teaching the wrong thing: three examples that all produce a finding,
 * or all carry the same severity.
 *
 * The split between `problems` and `notes` is the same discipline 4.1 asks
 * for. "No negative case" is a defect in an extraction or review set and
 * perfectly correct in a routing set where every input has an answer — so it
 * is a note, not a problem. An auditor that reported it as a defect would be
 * demonstrating the false-positive failure this domain is about.
 */
export function auditExampleSet(examples: FewShotExample[]): ExampleSetAudit {
  const problems: string[] = [];
  const notes: string[] = [];
  const count = examples.length;
  const countInRange = count >= 2 && count <= 4;
  const showsRejectedAlternative = examples.some((e) => Boolean(e.rejected));
  const showsNegativeCase = examples.some((e) => /no finding|null|none/i.test(e.chosen));
  const distinctOutputs = new Set(examples.map((e) => e.chosen)).size;
  const outputsVary = distinctOutputs > 1;

  if (!countInRange) problems.push(`${count} examples — 2–4 is the range this task statement gives`);
  if (!showsRejectedAlternative) problems.push("no example names the alternative it rejected");
  if (!outputsVary) problems.push("every example produces the same output — the set teaches a constant");
  if (!examples.some((e) => e.reasoning)) problems.push("no example explains its choice");

  if (!showsNegativeCase) notes.push("no example produces an empty/null output — required if the task has cases with no answer");
  if (outputsVary && distinctOutputs < count) notes.push("two examples share an output — fine if the shared output is itself the lesson");

  return { count, countInRange, showsRejectedAlternative, showsNegativeCase, outputsVary, problems, notes };
}

/** ANTI-PATTERN: more prose about the format, where an example was needed. */
export const PROSE_INSTEAD_OF_EXAMPLES =
  "Please output each finding with its location, then the issue, then a severity, then a suggested " +
  "fix. Use a consistent format throughout and make sure the severity is appropriate to the issue. " +
  "Be precise about locations and keep the fix actionable.";

/** ANTI-PATTERN: examples that all agree, so the boundary is never shown. */
export const ONE_SIDED_SET: FewShotExample[] = [
  { input: "interpolated SQL with a request value", chosen: "severity: critical" },
  { input: "interpolated SQL with a header value", chosen: "severity: critical" },
  { input: "interpolated SQL with a cookie value", chosen: "severity: critical" },
];

async function main() {
  console.log("=== 1. Ambiguous tool selection: four boundary cases ===");
  console.log(buildFewShotPrompt(TOOL_SELECTION_INSTRUCTIONS, AMBIGUOUS_TOOL_EXAMPLES, "Request: Why did the refund limit drop to $200?"));

  console.log("\n\n=== 2. Format pinned by demonstration ===");
  console.log(renderExamples(FINDING_FORMAT_EXAMPLES));
  console.log("\n--- the same intent as prose (anti-pattern) ---");
  console.log(PROSE_INSTEAD_OF_EXAMPLES);

  console.log("\n\n=== 3. Acceptable pattern vs. genuine issue ===");
  console.log(renderExamples(FALSE_POSITIVE_EXAMPLES));

  console.log("\n\n=== 4. Varied document structures ===");
  console.log(buildFewShotPrompt(EXTRACTION_INSTRUCTIONS, VARIED_STRUCTURE_EXAMPLES, "Extract from the passage below."));

  console.log("\n\n=== Auditing the sets ===");
  const sets: [string, FewShotExample[]][] = [
    ["ambiguous tool selection", AMBIGUOUS_TOOL_EXAMPLES],
    ["finding format", FINDING_FORMAT_EXAMPLES],
    ["false positives", FALSE_POSITIVE_EXAMPLES],
    ["varied structures", VARIED_STRUCTURE_EXAMPLES],
    ["one-sided set (anti-pattern)", ONE_SIDED_SET],
  ];
  for (const [name, set] of sets) {
    const audit = auditExampleSet(set);
    console.log(`\n  ${name} — ${audit.count} examples`);
    console.log(`    problems: ${audit.problems.length === 0 ? "none" : "\n      " + audit.problems.join("\n      ")}`);
    if (audit.notes.length > 0) console.log(`    notes:    \n      ${audit.notes.join("\n      ")}`);
  }
}

runIfMain(import.meta.url, main);
