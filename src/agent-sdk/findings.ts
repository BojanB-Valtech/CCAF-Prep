/**
 * Task Statement 1.3 — structured context passing with preserved attribution.
 *
 * The skill being tested: separate CONTENT from METADATA when handing findings
 * to the next agent. If you flatten a finding into prose ("one source said
 * roughly 12%"), the synthesis agent cannot cite it and cannot weigh it.
 * Keep the claim and its provenance in distinct fields, then serialize.
 */

export interface Provenance {
  sourceType: "web" | "document";
  /** URL for web sources, repo-relative path for documents. */
  locator: string;
  /** Page number, line range, or section anchor. */
  position?: string;
  /** Publication or last-modified date, ISO 8601. */
  retrievedOrPublished?: string;
  title?: string;
}

export interface Finding {
  /** The claim itself — no source text mixed in. */
  claim: string;
  /** Verbatim supporting quote, so the synthesizer never has to re-fetch. */
  evidence: string;
  provenance: Provenance;
  confidence: "high" | "medium" | "low";
}

export interface AgentReport {
  agentType: string;
  findings: Finding[];
  /** What this agent looked for and did not find — a real signal downstream. */
  gaps?: string[];
}

/**
 * Serialize prior agents' reports for inclusion in the next agent's prompt.
 *
 * This is the whole point of 1.3: a subagent inherits NOTHING. No parent
 * conversation, no memory of a sibling's invocation, no shared scratchpad.
 * Whatever the synthesizer needs must be in this string.
 */
export function renderReportsForPrompt(reports: AgentReport[]): string {
  return reports
    .map((report) => {
      const findings = report.findings
        .map((f, i) => {
          const p = f.provenance;
          const cite = [p.locator, p.position, p.retrievedOrPublished]
            .filter(Boolean)
            .join(" | ");
          return [
            `  [${report.agentType}#${i + 1}] (confidence: ${f.confidence})`,
            `  CLAIM:    ${f.claim}`,
            `  EVIDENCE: "${f.evidence}"`,
            `  SOURCE:   ${cite}`,
          ].join("\n");
        })
        .join("\n\n");

      const gaps = report.gaps?.length
        ? `\n  NOT FOUND: ${report.gaps.join("; ")}`
        : "";

      return `### Report from ${report.agentType}\n${findings}${gaps}`;
    })
    .join("\n\n");
}

/** Build the synthesis subagent's prompt with all prior findings inlined. */
export function buildSynthesisPrompt(query: string, reports: AgentReport[]): string {
  return [
    `Original research question: ${query}`,
    ``,
    `You are receiving the complete findings of the research agents below.`,
    `You cannot query them and you cannot search — this is everything.`,
    ``,
    renderReportsForPrompt(reports),
    ``,
    `Produce an answer to the research question. Cite every claim using its`,
    `SOURCE line. Where reports conflict, surface the conflict and say which`,
    `source is stronger and why. Where the NOT FOUND lines leave the question`,
    `partly unanswered, state that plainly rather than filling the gap.`,
  ].join("\n");
}
