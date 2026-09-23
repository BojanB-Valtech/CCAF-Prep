/* ============================================================================
 * TASK 5.6 — PRESERVE INFORMATION PROVENANCE AND HANDLE UNCERTAINTY IN
 * MULTI-SOURCE SYNTHESIS
 * ----------------------------------------------------------------------------
 * Knowledge tested: source attribution getting lost during summarization when
 * findings are compressed without keeping the claim-source mapping; why
 * structured claim-source mappings need to survive being merged, not just
 * collected; handling conflicting statistics from credible sources by
 * annotating the conflict with both attributions rather than silently
 * choosing one; publication/collection dates as required fields, because
 * without them a temporal difference reads as a contradiction.
 *
 * Skills tested: subagents outputting claim-source mappings (source URL or
 * document name, plus the relevant excerpt) that downstream steps PRESERVE
 * through synthesis instead of flattening into prose; a report structure that
 * separates well-established findings from contested ones, keeping each
 * source's original characterization and method; document analysis that
 * surfaces conflicting values explicitly rather than resolving them early;
 * requiring collection dates so synthesis can explain a difference as
 * "the numbers moved" instead of flagging it as "these disagree"; rendering
 * different content types appropriately (financial data as tables, news as
 * prose, technical findings as lists) instead of forcing one uniform shape.
 *
 * Run: npm run d5:provenance
 * ==========================================================================*/

import { runIfMain } from "../shared/run.js";

/* ---------------------------------------------------------------------------
 * 1. THE CLAIM-SOURCE MAPPING — THE UNIT THAT MUST SURVIVE SYNTHESIS
 * -----------------------------------------------------------------------
 * The anti-pattern this guards against: a subagent finds "revenue grew 12%
 * (Source A) and 9% (Source B, different quarter)", and a summarization pass
 * compresses that into "revenue grew roughly 10%" — a single invented number
 * attributed to no one, that neither source actually reported.
 * ------------------------------------------------------------------------- */

export interface ClaimSourceMapping {
  claim: string;
  value: string | number;
  source: { name: string; url?: string };
  excerpt: string; // the sentence the value was read from, verbatim
  collectedAt: string; // ISO 8601 — publication or data-collection date, NOT retrieval date
}

/* ---------------------------------------------------------------------------
 * 2. MERGING WITHOUT FLATTENING
 * -----------------------------------------------------------------------
 * Two sources reporting the same claim at different values are not
 * automatically a contradiction. If collectedAt differs enough to plausibly
 * explain the gap, the merge annotates it as "differs by time period", not
 * as "sources disagree" — the coordinator (or the reader) still sees both
 * values and both dates and can judge for themselves.
 * ------------------------------------------------------------------------- */

export interface MergedClaim {
  claim: string;
  mappings: ClaimSourceMapping[];
  status: "single-sourced" | "corroborated" | "conflicting" | "differs-by-time-period";
}

function valuesDiffer(mappings: ClaimSourceMapping[]): boolean {
  const values = new Set(mappings.map((m) => String(m.value)));
  return values.size > 1;
}

export function mergeClaims(mappings: ClaimSourceMapping[]): MergedClaim[] {
  const byClaim = new Map<string, ClaimSourceMapping[]>();
  for (const m of mappings) byClaim.set(m.claim, [...(byClaim.get(m.claim) ?? []), m]);

  return [...byClaim.entries()].map(([claim, group]) => {
    if (group.length === 1) return { claim, mappings: group, status: "single-sourced" };
    if (!valuesDiffer(group)) return { claim, mappings: group, status: "corroborated" };

    const dates = group.map((m) => new Date(m.collectedAt).getTime());
    const spreadDays = (Math.max(...dates) - Math.min(...dates)) / 86_400_000;
    // Heuristic threshold for this demo: values from reports more than a
    // quarter apart are treated as "moved over time" rather than disputed.
    const status = spreadDays > 90 ? "differs-by-time-period" : "conflicting";
    return { claim, mappings: group, status };
  });
}

/* ---------------------------------------------------------------------------
 * 3. STRUCTURING THE REPORT — ESTABLISHED VS. CONTESTED, NOT UNIFORM PROSE
 * -----------------------------------------------------------------------
 * "corroborated" and "single-sourced" go in the well-established section;
 * "conflicting" and "differs-by-time-period" go in a section that keeps
 * BOTH values and BOTH attributions instead of picking a winner.
 * ------------------------------------------------------------------------- */

export function renderSynthesisReport(merged: MergedClaim[]): string {
  const established = merged.filter((m) => m.status === "single-sourced" || m.status === "corroborated");
  const contested = merged.filter((m) => m.status === "conflicting" || m.status === "differs-by-time-period");

  const establishedText = established
    .map((m) => `- ${m.claim}: ${m.mappings[0].value} (${m.mappings.map((s) => s.source.name).join(", ")})`)
    .join("\n");

  const contestedText = contested
    .map((m) => {
      const lines = m.mappings.map(
        (s) => `  - ${s.source.name} (as of ${s.collectedAt}): ${s.value} — "${s.excerpt}"`,
      );
      const note = m.status === "differs-by-time-period" ? "differs across time periods, not a contradiction" : "sources disagree — not reconciled automatically";
      return `- ${m.claim} [${note}]\n${lines.join("\n")}`;
    })
    .join("\n");

  return `## Well-established findings\n${establishedText}\n\n## Contested or time-shifted findings\n${contestedText}`;
}

/* ---------------------------------------------------------------------------
 * 4. RENDERING BY CONTENT TYPE
 * -----------------------------------------------------------------------
 * Forcing everything into one shape (e.g. all-prose) is itself a fidelity
 * loss: a financial series reads better as a table, a policy finding as a
 * list, a news update as prose. This is a formatting decision, not a data
 * transformation — so it is intentionally thin.
 * ------------------------------------------------------------------------- */

export type ContentType = "financial" | "news" | "technical";

export function renderByContentType(type: ContentType, rows: Record<string, string | number>[]): string {
  if (type === "financial") {
    const headers = Object.keys(rows[0] ?? {});
    const headerLine = `| ${headers.join(" | ")} |`;
    const sepLine = `| ${headers.map(() => "---").join(" | ")} |`;
    const bodyLines = rows.map((r) => `| ${headers.map((h) => r[h]).join(" | ")} |`);
    return [headerLine, sepLine, ...bodyLines].join("\n");
  }
  if (type === "technical") {
    return rows.map((r) => `- ${Object.entries(r).map(([k, v]) => `${k}: ${v}`).join(", ")}`).join("\n");
  }
  return rows.map((r) => Object.values(r).join(" ")).join(" ");
}

async function main() {
  console.log("=== 1/2. Merging claims without flattening ===");
  const mappings: ClaimSourceMapping[] = [
    { claim: "Q4 revenue growth", value: "12%", source: { name: "Company 10-K" }, excerpt: "Revenue grew 12% year over year in Q4.", collectedAt: "2026-01-15" },
    { claim: "Q4 revenue growth", value: "9%", source: { name: "Analyst note" }, excerpt: "We estimate 9% Q4 growth.", collectedAt: "2025-10-01" },
    { claim: "Employee count", value: 4200, source: { name: "Company 10-K" }, excerpt: "As of Dec 31, headcount was 4,200.", collectedAt: "2026-01-15" },
    { claim: "Employee count", value: 4200, source: { name: "Press release" }, excerpt: "Headcount stands at 4,200.", collectedAt: "2026-01-20" },
  ];
  const merged = mergeClaims(mappings);
  console.log(merged.map((m) => ({ claim: m.claim, status: m.status })));

  console.log("\n=== 3. Structured report — established vs. contested ===");
  console.log(renderSynthesisReport(merged));

  console.log("\n=== 4. Content-type-appropriate rendering ===");
  console.log(renderByContentType("financial", [
    { quarter: "Q3", revenue: "$4.1M" },
    { quarter: "Q4", revenue: "$4.6M" },
  ]));
}

runIfMain(import.meta.url, main);
