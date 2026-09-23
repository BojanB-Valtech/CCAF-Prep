/* ============================================================================
 * TASK 4.1 — EXPLICIT CRITERIA TO IMPROVE PRECISION
 * ----------------------------------------------------------------------------
 * Knowledge tested: explicit criteria over vague instructions ("flag comments
 * only when claimed behavior contradicts actual code behavior" vs. "check that
 * comments are accurate"); why general instructions like "be conservative" or
 * "only report high-confidence findings" fail to improve precision compared to
 * specific categorical criteria; the impact of false positive rates on
 * developer trust — high false positive categories undermine confidence in the
 * accurate ones.
 *
 * Skills tested: writing specific review criteria that define which issues to
 * report (bugs, security) versus skip (minor style, local patterns) rather
 * than relying on confidence-based filtering; temporarily disabling
 * high-false-positive categories to restore trust while the prompt for those
 * categories is improved; defining explicit severity criteria with concrete
 * code examples for each level to achieve consistent classification.
 *
 * NOTHING HERE CALLS THE API. The material is prompt construction and a
 * precision heuristic, both of which are checkable offline — the demo doubles
 * as a smoke test. The prompts built here are what 4.2 then adds examples to.
 *
 * Run: npm run d4:criteria
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* --- Why "be conservative" does nothing --------------------------------- */

/**
 * The failure is not that the model ignores the instruction. It is that the
 * instruction names no boundary the model can evaluate against a piece of
 * code. "Be conservative" asks it to move a threshold it was never given, so
 * each invocation picks a different one — which is the inconsistency the
 * instruction was meant to fix.
 *
 * A criterion is usable when you can hold it against a specific line and get
 * the same yes/no every time. Everything below is a test of that property.
 */
export const HEDGE_INSTRUCTIONS = [
  "be conservative",
  "only report high-confidence findings",
  "use your best judgment",
  "avoid false positives",
  "flag anything that looks suspicious",
  "report issues where appropriate",
] as const;

/** Words that describe how sure to be, rather than what condition to test. */
const HEDGE_WORDS = [
  "conservative",
  "confidence",
  "confident",
  "judgment",
  "appropriate",
  "suspicious",
  "carefully",
  "obvious",
  "reasonable",
  "significant",
  "properly",
  "correct",
  "accurate",
  "clean",
  "good",
  "bad",
];

/** Phrasings that pin a criterion to an observable condition. */
const DECIDABLE_MARKERS = [
  "only when",
  "only if",
  "contradicts",
  "does not match",
  "differs from",
  "is missing",
  "is absent",
  "unless",
  "returns",
  "reachable",
  "exceeds",
];

export interface ReviewCriterion {
  /** Stable id so findings can be attributed back to the rule that produced them. */
  id: string;
  /** What to report, or explicitly what to skip. */
  rule: string;
}

export interface CriterionAudit {
  id: string;
  /** Names a condition that can be evaluated against a specific line. */
  decidable: boolean;
  /** Says whether a match is reported or skipped, rather than leaving it implied. */
  statesDisposition: boolean;
  hedgeWords: string[];
  verdict: "explicit" | "needs-work" | "vague";
}

/**
 * A deliberately mechanical audit — no model in the loop. It catches the
 * distractor phrasings the exam uses, which is the point: the difference
 * between the two columns below is visible in the text of the rule itself,
 * before anyone runs it.
 */
export function auditCriterion(criterion: ReviewCriterion): CriterionAudit {
  const lower = criterion.rule.toLowerCase();
  const hedgeWords = HEDGE_WORDS.filter((w) => lower.includes(w));
  const decidable = DECIDABLE_MARKERS.some((m) => lower.includes(m));
  const statesDisposition = /\b(report|flag|skip|ignore|do not report)\b/.test(lower);

  const verdict: CriterionAudit["verdict"] =
    decidable && statesDisposition && hedgeWords.length === 0
      ? "explicit"
      : decidable || statesDisposition
        ? "needs-work"
        : "vague";

  return { id: criterion.id, decidable, statesDisposition, hedgeWords, verdict };
}

/**
 * The exam's own pairing, plus three more in the same shape. The right-hand
 * column is not longer because longer is better — it is longer because it
 * names the comparison to perform.
 */
export const CRITERIA_REWRITES: { vague: ReviewCriterion; explicit: ReviewCriterion }[] = [
  {
    vague: { id: "comments", rule: "Check that comments are accurate." },
    explicit: {
      id: "comments",
      rule:
        "Report a comment only when the behavior it claims contradicts what the code below it does " +
        "(a stated return value, bound, unit, or nullability that differs). Skip comments that are " +
        "merely stale in wording, incomplete, or redundant with the code.",
    },
  },
  {
    vague: { id: "errors", rule: "Flag poor error handling." },
    explicit: {
      id: "errors",
      rule:
        "Report a caught exception only when the catch block neither rethrows, logs, nor returns a " +
        "value derived from the error. Skip catch blocks that intentionally swallow a documented " +
        "sentinel error.",
    },
  },
  {
    vague: { id: "naming", rule: "Report unclear variable names." },
    explicit: {
      id: "naming",
      rule:
        "Skip naming entirely. Local naming conventions are the team's to set, and naming findings " +
        "are not actionable in review.",
    },
  },
  {
    vague: { id: "sql", rule: "Look for security problems, be conservative." },
    explicit: {
      id: "sql",
      rule:
        "Report a query only when a value reachable from a request parameter is concatenated into " +
        "SQL text. Skip queries built from parameterized placeholders or from literals defined in " +
        "the same file.",
    },
  },
];

/* --- Report / skip beats a confidence threshold ------------------------- */

/**
 * The exam contrasts two ways of controlling what comes back:
 *
 *   CONFIDENCE FILTER          CATEGORICAL SCOPE
 *   "only high-confidence"     "report bugs and security; skip style"
 *   one dial, unanchored       a list, each entry decidable
 *   silently drops true        drops a whole category you chose to drop
 *     positives with it
 *   unauditable — you cannot   auditable — a finding either matched a
 *     tell what was withheld     listed rule or it did not
 *
 * The second also survives contact with a second reviewer, which the first
 * does not: two instances given "be conservative" disagree about what that
 * means; two instances given the list below produce the same set.
 */
export const REVIEW_SCOPE = {
  report: [
    "Logic bugs: a code path that produces a wrong value or throws for an input the caller can supply.",
    "Security: untrusted input reaching a query, a filesystem path, a shell command, or a deserializer.",
    "Resource leaks: a handle, connection, or lock acquired on a path that can exit without releasing it.",
    "Concurrency: shared mutable state written from two paths without a lock or an atomic.",
  ],
  skip: [
    "Formatting and import order — the formatter owns these.",
    "Naming and file layout — local convention, not a defect.",
    "Patterns already used elsewhere in the same file or module, unless they are in a report category above.",
    "Test coverage suggestions, unless an untested branch is itself in a report category.",
  ],
} as const;

export function buildReviewPrompt(scope: typeof REVIEW_SCOPE = REVIEW_SCOPE): string {
  return [
    "Review the diff against the criteria below. A finding must match one REPORT criterion; if it",
    "does not, do not report it. Do not weigh how confident you feel — the criteria are the filter.",
    "",
    "REPORT:",
    ...scope.report.map((c) => `  - ${c}`),
    "",
    "SKIP:",
    ...scope.skip.map((c) => `  - ${c}`),
  ].join("\n");
}

/** ANTI-PATTERN: the dial with nothing behind it. Every word here is unanchored. */
export function buildHedgedPrompt(): string {
  return [
    "Review the diff carefully. Be conservative and only report high-confidence findings.",
    "Avoid false positives. Use your best judgment about what matters.",
  ].join("\n");
}

/* --- Severity anchored to code, not to adjectives ----------------------- */

export type Severity = "critical" | "major" | "minor";

export interface SeverityLevel {
  severity: Severity;
  /** The decidable test, not a description of how bad it feels. */
  test: string;
  /** A concrete snippet the model can pattern-match against. Anchors drift. */
  example: string;
}

/**
 * "Critical / major / minor" classified by adjective drifts between runs,
 * because the words carry no shared referent. Each level below carries a test
 * and a snippet; classification becomes a comparison rather than a feeling.
 */
export const SEVERITY_RUBRIC: SeverityLevel[] = [
  {
    severity: "critical",
    test: "Exploitable by an unauthenticated caller, or corrupts/loses persisted data.",
    example: `db.query("SELECT * FROM users WHERE id = " + req.params.id)`,
  },
  {
    severity: "major",
    test: "Wrong result or an unhandled throw on an input a caller can supply, with no exploit path.",
    example: `const avg = total / items.length;  // items.length === 0 -> NaN, returned to the caller`,
  },
  {
    severity: "minor",
    test: "Correct today, but a maintenance hazard: duplicated logic, a swallowed error that is logged.",
    example: `try { await flush(); } catch (e) { logger.warn(e); }  // logged, not rethrown`,
  },
];

export function renderSeverityRubric(rubric: SeverityLevel[] = SEVERITY_RUBRIC): string {
  return rubric
    .map((l) => `${l.severity.toUpperCase()}\n  when: ${l.test}\n  e.g.: ${l.example}`)
    .join("\n\n");
}

/* --- False positives are a trust problem, not a volume problem ---------- */

export interface CategoryStats {
  category: string;
  reported: number;
  /** Findings a developer marked as not a real issue. */
  dismissed: number;
}

export interface CategoryPrecision extends CategoryStats {
  precision: number;
  /** Disable now, keep improving the prompt offline, re-enable when it clears. */
  recommendation: "keep" | "disable-and-fix";
}

/**
 * Precision, per category. The rollup matters more than the total: an aggregate
 * of 0.70 hides the fact that one category is at 0.25 and the rest are at 0.95.
 */
export function precisionByCategory(
  stats: CategoryStats[],
  disableBelow = 0.5
): CategoryPrecision[] {
  return stats.map((s) => {
    const precision = s.reported === 0 ? 1 : (s.reported - s.dismissed) / s.reported;
    return {
      ...s,
      precision,
      recommendation: precision < disableBelow ? "disable-and-fix" : "keep",
    };
  });
}

/**
 * The asymmetry the exam is testing. A developer does not evaluate categories
 * independently — a run where two of six findings are nonsense reads as "this
 * tool is noisy", and the four accurate findings get skimmed too. So the fix
 * for a bad category is to *remove it from the output* while you rewrite its
 * criteria, not to leave it in at lower volume: every remaining instance keeps
 * spending trust that the good categories need.
 */
export function withCategoriesDisabled(
  scope: string[],
  disabled: string[]
): { active: string[]; suppressed: string[] } {
  const isDisabled = (c: string) => disabled.some((d) => c.toLowerCase().startsWith(d.toLowerCase()));
  return {
    active: scope.filter((c) => !isDisabled(c)),
    suppressed: scope.filter(isDisabled),
  };
}

/** ANTI-PATTERN: leaving the noisy category enabled and asking for more care. */
export function tightenByAsking(category: string): string {
  return `For ${category} findings, be more careful and only report the ones you are sure about.`;
}

async function main() {
  console.log("=== Vague criterion vs. explicit criterion ===");
  for (const { vague, explicit } of CRITERIA_REWRITES) {
    const v = auditCriterion(vague);
    const e = auditCriterion(explicit);
    console.log(`\n[${vague.id}]`);
    console.log(`  vague    (${v.verdict}, hedges: ${v.hedgeWords.join(", ") || "none"}): ${vague.rule}`);
    console.log(`  explicit (${e.verdict}): ${explicit.rule}`);
  }

  console.log("\n=== Every hedge instruction the exam uses as a distractor ===");
  for (const instruction of HEDGE_INSTRUCTIONS) {
    const audit = auditCriterion({ id: "hedge", rule: instruction });
    console.log(`  ${audit.verdict.padEnd(11)} "${instruction}"`);
  }

  console.log("\n=== Categorical scope, as sent ===");
  console.log(buildReviewPrompt());
  console.log("\n--- the same intent, hedged (anti-pattern) ---");
  console.log(buildHedgedPrompt());

  console.log("\n=== Severity anchored by example ===");
  console.log(renderSeverityRubric());

  console.log("\n=== Precision by category, and what it implies ===");
  const stats: CategoryStats[] = [
    { category: "security", reported: 12, dismissed: 1 },
    { category: "logic-bugs", reported: 20, dismissed: 2 },
    { category: "comment-accuracy", reported: 16, dismissed: 13 },
    { category: "resource-leaks", reported: 6, dismissed: 0 },
  ];
  for (const row of precisionByCategory(stats)) {
    console.log(
      `  ${row.category.padEnd(18)} precision ${row.precision.toFixed(2)}  ->  ${row.recommendation}`
    );
  }

  const aggregate =
    stats.reduce((n, s) => n + s.reported - s.dismissed, 0) / stats.reduce((n, s) => n + s.reported, 0);
  console.log(`  aggregate precision ${aggregate.toFixed(2)} — which hides the 0.19 category entirely`);

  console.log("\n=== Disable the bad category rather than asking it to try harder ===");
  const split = withCategoriesDisabled([...REVIEW_SCOPE.report, "Comment accuracy: ..."], ["Comment accuracy"]);
  console.log(`  active:     ${split.active.length} criteria`);
  console.log(`  suppressed: ${split.suppressed.length} — rewritten offline, re-enabled once it clears 0.5`);
  console.log(`  anti-pattern: ${tightenByAsking("comment-accuracy")}`);
}

runIfMain(import.meta.url, main);
