/* ============================================================================
 * TASK 4.6 — MULTI-INSTANCE AND MULTI-PASS REVIEW ARCHITECTURES
 * ----------------------------------------------------------------------------
 * Knowledge tested: self-review limitations — a model retains its reasoning
 * context from generation, making it less likely to question its own
 * decisions in the same session; independent review instances, without that
 * prior reasoning context, catch subtle issues that self-review instructions
 * and extended thinking do not; multi-pass review — splitting a large review
 * into per-file local analysis passes plus cross-file integration passes, to
 * avoid attention dilution and contradictory findings.
 *
 * Skills tested: using a second independent Claude instance to review
 * generated code without the generator's reasoning context; splitting large
 * multi-file reviews into focused per-file passes for local issues plus
 * separate integration passes for cross-file data flow; verification passes
 * where the model self-reports confidence alongside each finding, to enable
 * calibrated review routing.
 *
 * THE MECHANISM IS STRUCTURAL, so most of this file is deterministic: an
 * independent instance is nothing more exotic than a `messages` array that
 * does not contain the generation transcript. You can see the difference by
 * printing both, which is what the demo does. The live section at the end
 * generates and then reviews, for a key holder.
 *
 * Domain 3.6 makes the same point from the Claude Code side ("why a second
 * instance reviews better"); this file is the Messages-API construction of it.
 *
 * Run: npm run d4:review        [API key for the last section only]
 * ==========================================================================*/

import type { MessageParam } from "@anthropic-ai/sdk/resources/messages";
import { client, MODEL } from "../shared/config.js";
import { runIfMain, skipWithoutApiKey } from "../shared/run.js";

/* --- Self-review vs. an independent instance ---------------------------- */

/**
 * The generator's transcript contains the reasoning that produced the code:
 * the constraint it decided did not apply, the edge case it considered and
 * dismissed, the interface it chose. Asked to review in that same session,
 * the model is not evaluating the code — it is re-reading an argument it
 * already found convincing, with every justification still in context.
 *
 * "Review your work critically" does not remove that context. Neither does
 * more thinking: the reasoning is in the prompt either way. The only thing
 * that removes it is not sending it.
 */
export interface GenerationSession {
  task: string;
  /** The full transcript — reasoning, revisions, and all. */
  transcript: MessageParam[];
  artifact: string;
}

/** ANTI-PATTERN: the review appended to the transcript that produced the code. */
export function buildSelfReviewMessages(session: GenerationSession): MessageParam[] {
  return [
    ...session.transcript,
    {
      role: "user",
      content: "Now review the code you just wrote critically and point out any bugs you find.",
    },
  ];
}

/**
 * The independent instance. Note what is NOT here: no task description, no
 * generation transcript, no mention that a model wrote this. The reviewer
 * gets the artifact and the criteria, and has to derive intent from the code
 * — which is also what makes it able to notice that the code does not do what
 * its name says.
 */
export function buildIndependentReviewMessages(artifact: string, criteria: string): MessageParam[] {
  return [
    {
      role: "user",
      content: [
        "Review the code below.",
        "",
        criteria,
        "",
        "<code>",
        artifact,
        "</code>",
      ].join("\n"),
    },
  ];
}

/**
 * Telling the reviewer that a model wrote the code, or why, reintroduces the
 * bias through the front door: it invites deference to the absent author's
 * reasoning. Withholding it is not a trick — it is the review condition.
 */
export const REVIEWER_CRITERIA = [
  "Report a finding only when it matches one of these:",
  "  - a code path that returns a wrong value or throws for an input the caller can supply",
  "  - untrusted input reaching a query, a path, a shell command, or a deserializer",
  "  - a resource acquired on a path that can exit without releasing it",
  "Skip formatting, naming, and patterns used consistently elsewhere in the file.",
  "For each finding, give: location, issue, severity (critical|major|minor), suggested_fix, confidence (0.0-1.0).",
].join("\n");

export function describeContextDifference(session: GenerationSession): {
  selfReviewMessages: number;
  selfReviewChars: number;
  independentMessages: number;
  independentChars: number;
} {
  const self = buildSelfReviewMessages(session);
  const independent = buildIndependentReviewMessages(session.artifact, REVIEWER_CRITERIA);
  const chars = (messages: MessageParam[]) =>
    messages.reduce((n, m) => n + (typeof m.content === "string" ? m.content.length : JSON.stringify(m.content).length), 0);
  return {
    selfReviewMessages: self.length,
    selfReviewChars: chars(self),
    independentMessages: independent.length,
    independentChars: chars(independent),
  };
}

/* --- Multi-pass: local passes plus an integration pass ------------------ */

export interface ChangedFile {
  path: string;
  lines: number;
  /** Symbols this file exports — the seams the integration pass follows. */
  exports: string[];
  /** Modules it imports from, within the change set. */
  importsFrom: string[];
}

export type PassKind = "local" | "integration";

export interface ReviewPass {
  kind: PassKind;
  /** Files placed in this pass's context. */
  files: string[];
  focus: string;
}

/**
 * One prompt holding thirty files does not review thirty files; attention
 * spreads and the findings get shallower and start contradicting each other,
 * because each file is judged against a different implicit picture of the
 * whole. Splitting fixes that, but a pile of per-file passes cannot see a
 * caller and a callee at once — so the split has to be two kinds of pass, not
 * one kind repeated.
 *
 *   LOCAL PASS            one file in context. Bugs that are decidable
 *                         inside the file: unchecked indexes, leaked
 *                         handles, a branch that cannot be reached.
 *
 *   INTEGRATION PASS      the files connected by an import edge, together.
 *                         Data flow: what one produces and another trusts,
 *                         a contract changed on one side only.
 */
export function planReviewPasses(files: ChangedFile[], maxFilesPerIntegrationPass = 4): ReviewPass[] {
  const passes: ReviewPass[] = files.map((f) => ({
    kind: "local",
    files: [f.path],
    focus: "Local correctness only. Ignore how other files use these exports — a separate pass covers that.",
  }));

  // Group by import edge: each importer with the files it imports from.
  const byPath = new Map(files.map((f) => [f.path, f]));
  const clusters: string[][] = [];
  for (const file of files) {
    const linked = file.importsFrom.filter((p) => byPath.has(p));
    if (linked.length === 0) continue;
    clusters.push([file.path, ...linked].slice(0, maxFilesPerIntegrationPass));
  }

  // Drop any cluster wholly contained in another — a pass over {a,b} adds
  // nothing once {a,b,c} is already being reviewed together.
  const isSubsetOfAnother = (cluster: string[], i: number) =>
    clusters.some((other, j) => j !== i && other.length > cluster.length && cluster.every((f) => other.includes(f)));

  const seen = new Set<string>();
  for (const [i, cluster] of clusters.entries()) {
    if (isSubsetOfAnother(cluster, i)) continue;
    const key = [...cluster].sort().join("|");
    if (seen.has(key)) continue;
    seen.add(key);
    passes.push({
      kind: "integration",
      files: cluster,
      focus:
        "Data flow across these files only: values one produces and another consumes, contracts " +
        "changed on one side, assumptions that hold in isolation and break at the seam.",
    });
  }

  return passes;
}

export function buildPassPrompt(pass: ReviewPass, source: Record<string, string>): string {
  const bodies = pass.files.map((p) => `<file path="${p}">\n${source[p] ?? "(source omitted)"}\n</file>`);
  return [
    pass.kind === "local" ? "Local review pass." : "Integration review pass.",
    pass.focus,
    "",
    REVIEWER_CRITERIA,
    "",
    ...bodies,
  ].join("\n");
}

/** ANTI-PATTERN: everything in one context, and a request to be thorough. */
export function buildMonolithicReviewPrompt(source: Record<string, string>): string {
  return [
    "Review all of the following files thoroughly and report every issue you find.",
    ...Object.entries(source).map(([path, body]) => `<file path="${path}">\n${body}\n</file>`),
  ].join("\n");
}

/* --- Confidence-calibrated routing -------------------------------------- */

export interface ReviewFinding {
  location: string;
  issue: string;
  severity: "critical" | "major" | "minor";
  suggested_fix: string;
  /** Self-reported, per finding. Useful for routing, not as a filter. */
  confidence: number;
  /** Which pass produced it — lets contradictory findings be reconciled. */
  pass: PassKind;
}

export type Route = "block-merge" | "post-as-comment" | "human-triage" | "log-only";

/**
 * Note what confidence is used for here. 4.1 rejected "only report
 * high-confidence findings" because it makes the model silently drop
 * findings against an unanchored threshold. Reported *alongside* each finding
 * it is the opposite: everything still comes back, and the routing is done in
 * code, where the thresholds are visible, tunable, and auditable against
 * later dismissals.
 */
export function routeFinding(finding: ReviewFinding): Route {
  if (finding.confidence >= 0.8 && finding.severity === "critical") return "block-merge";
  if (finding.confidence >= 0.8) return "post-as-comment";
  if (finding.confidence >= 0.5) return "human-triage";
  return "log-only";
}

/**
 * Two passes disagreeing about the same location is information, not noise:
 * the local pass judged the file in isolation and the integration pass saw
 * the caller. The integration pass wins on cross-file claims, and the
 * disagreement is worth surfacing rather than silently resolving.
 */
export function reconcile(findings: ReviewFinding[]): { kept: ReviewFinding[]; conflicts: ReviewFinding[][] } {
  const byLocation = new Map<string, ReviewFinding[]>();
  for (const f of findings) {
    byLocation.set(f.location, [...(byLocation.get(f.location) ?? []), f]);
  }

  const kept: ReviewFinding[] = [];
  const conflicts: ReviewFinding[][] = [];
  for (const group of byLocation.values()) {
    if (group.length === 1) {
      kept.push(group[0]!);
      continue;
    }
    const severities = new Set(group.map((f) => f.severity));
    if (severities.size > 1) conflicts.push(group);
    kept.push(group.find((f) => f.pass === "integration") ?? group[0]!);
  }
  return { kept, conflicts };
}

/* --- Fixtures ----------------------------------------------------------- */

const GENERATED_CODE = [
  "export function applyDiscount(cart: Cart, code: string): number {",
  "  const rule = DISCOUNTS[code];",
  "  const subtotal = cart.items.reduce((n, i) => n + i.price * i.qty, 0);",
  "  return subtotal - subtotal * rule.percent;",
  "}",
].join("\n");

const GENERATION_SESSION: GenerationSession = {
  task: "Write applyDiscount for the checkout module.",
  transcript: [
    { role: "user", content: "Write applyDiscount(cart, code) for the checkout module. Keep it small." },
    {
      role: "assistant",
      content:
        "I'll look the code up in the DISCOUNTS table and apply the percentage to the subtotal. " +
        "The callers validate the code upstream in the checkout route, so I won't re-check it here — " +
        "an extra guard would be dead code.\n\n" +
        GENERATED_CODE,
    },
  ],
  artifact: GENERATED_CODE,
};

const CHANGED_FILES: ChangedFile[] = [
  { path: "src/checkout/route.ts", lines: 140, exports: ["postCheckout"], importsFrom: ["src/checkout/discount.ts", "src/billing/total.ts"] },
  { path: "src/checkout/discount.ts", lines: 60, exports: ["applyDiscount"], importsFrom: [] },
  { path: "src/billing/total.ts", lines: 95, exports: ["computeTotal"], importsFrom: ["src/checkout/discount.ts"] },
  { path: "src/billing/tax.ts", lines: 40, exports: ["taxFor"], importsFrom: [] },
];

async function main() {
  console.log("=== Self-review: the generator's reasoning is still in the prompt ===");
  for (const m of buildSelfReviewMessages(GENERATION_SESSION)) {
    const text = typeof m.content === "string" ? m.content : JSON.stringify(m.content);
    console.log(`  [${m.role}] ${text.split("\n")[0]!.slice(0, 96)}`);
  }
  console.log(
    "\n  The middle turn contains 'the callers validate the code upstream'. That is precisely the"
  );
  console.log("  assumption a reviewer should test, and it is sitting in context as settled.");

  console.log("\n=== Independent instance: the artifact and the criteria, nothing else ===");
  for (const m of buildIndependentReviewMessages(GENERATION_SESSION.artifact, REVIEWER_CRITERIA)) {
    console.log(`  [${m.role}] ${String(m.content).split("\n").length} lines, no transcript`);
  }
  console.log("\n  ", describeContextDifference(GENERATION_SESSION));

  console.log("\n=== Passes for a four-file change ===");
  const passes = planReviewPasses(CHANGED_FILES);
  for (const pass of passes) {
    console.log(`  ${pass.kind.padEnd(12)} ${pass.files.join(" + ")}`);
  }
  console.log(
    `\n  ${passes.filter((p) => p.kind === "local").length} local + ` +
      `${passes.filter((p) => p.kind === "integration").length} integration, ` +
      `instead of 1 prompt holding all ${CHANGED_FILES.length} files`
  );

  console.log("\n=== Routing by self-reported confidence ===");
  const findings: ReviewFinding[] = [
    { location: "discount.ts:2", issue: "DISCOUNTS[code] is undefined for an unknown code; .percent throws.", severity: "critical", suggested_fix: "Return the subtotal unchanged when the code is absent.", confidence: 0.95, pass: "local" },
    { location: "discount.ts:2", issue: "Unknown code reaches this line from the route without validation.", severity: "critical", suggested_fix: "Validate in the route and guard here.", confidence: 0.85, pass: "integration" },
    { location: "total.ts:31", issue: "Discounted subtotal is passed straight to taxFor; reads fine in isolation.", severity: "minor", suggested_fix: "None — consistent with the file.", confidence: 0.4, pass: "local" },
    { location: "total.ts:31", issue: "applyDiscount's return is treated as pre-tax here but post-tax in route.ts.", severity: "major", suggested_fix: "Fix one side of the contract.", confidence: 0.6, pass: "integration" },
    { location: "tax.ts:12", issue: "Rounding may drift by a cent on repeated application.", severity: "minor", suggested_fix: "Round once at the end.", confidence: 0.3, pass: "local" },
  ];
  for (const f of findings) {
    console.log(`  ${f.location.padEnd(16)} conf ${f.confidence.toFixed(2)}  ${f.severity.padEnd(8)} -> ${routeFinding(f)}`);
  }

  const { kept, conflicts } = reconcile(findings);
  console.log(`\n  ${kept.length} findings after reconciliation, ${conflicts.length} cross-pass conflict(s) surfaced`);
  for (const group of conflicts) {
    console.log(`    ${group[0]!.location}: ${group.map((f) => `${f.pass} says ${f.severity}`).join(", ")}`);
    console.log("      -> the integration pass saw the caller, so its severity is the one kept");
  }

  if (skipWithoutApiKey("the live generate-then-review round trip")) return;

  console.log("\n=== Live: same code, two contexts ===");

  const selfReview = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: buildSelfReviewMessages(GENERATION_SESSION),
  });
  const independent = await client.messages.create({
    model: MODEL,
    max_tokens: 1024,
    messages: buildIndependentReviewMessages(GENERATION_SESSION.artifact, REVIEWER_CRITERIA),
  });

  const textOf = (m: typeof selfReview) => m.content.find((b) => b.type === "text")?.text ?? "(no text)";
  console.log("\n--- self-review (generator's context retained) ---");
  console.log(textOf(selfReview));
  console.log("\n--- independent instance (artifact only) ---");
  console.log(textOf(independent));
  console.log(
    "\n  Read them for whether the unknown-code crash is named as a defect or excused as handled"
  );
  console.log("  upstream. One run proves nothing — the structural difference is the transferable point.");
}

runIfMain(import.meta.url, main);
