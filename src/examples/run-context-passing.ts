/** 1.3 — explicit context passing with preserved attribution: npm run context */
import { query } from "@anthropic-ai/claude-agent-sdk";
import { researchAgents } from "../agent-sdk/agents.js";
import { buildSynthesisPrompt, type AgentReport } from "../agent-sdk/findings.js";

const QUESTION = "Is PSD3 likely to raise onboarding costs for non-EU fintechs in 2026?";

// Stand-ins for what real web/document agents would have returned. The shape is
// the point: claim, verbatim evidence, and provenance stay in separate fields.
const priorReports: AgentReport[] = [
  {
    agentType: "web-researcher",
    findings: [
      {
        claim: "PSD3 adds stricter identity verification duties at onboarding.",
        evidence: "Providers shall verify the identity of the payer prior to account access.",
        provenance: {
          sourceType: "web",
          locator: "https://example.eu/psd3/art-14",
          position: "Article 14(2)",
          retrievedOrPublished: "2026-01-15",
          title: "PSD3 consolidated text",
        },
        confidence: "high",
      },
    ],
    gaps: ["No published cost estimate for non-EU providers specifically"],
  },
  {
    agentType: "document-analyst",
    findings: [
      {
        claim: "Internal modelling already assumes a 12% onboarding cost increase.",
        evidence: "Base case assumes onboarding unit cost +12% from FY26 under PSD3.",
        provenance: {
          sourceType: "document",
          locator: "docs/eu-entry-model.md",
          position: "line 88",
          retrievedOrPublished: "2025-11-02",
        },
        confidence: "medium",
      },
    ],
  },
];

// The synthesizer has tools: [] — it cannot search or read. Everything it needs
// is inlined here. This is the whole lesson of 1.3.
const prompt = buildSynthesisPrompt(QUESTION, priorReports);
console.log("--- prompt handed to the synthesis subagent ---\n" + prompt + "\n---\n");

for await (const msg of query({
  prompt,
  options: {
    agents: researchAgents,
    systemPrompt: researchAgents.synthesizer.prompt,
    allowedTools: [],
    model: "opus",
  },
})) {
  if (msg.type === "result" && msg.subtype === "success") {
    console.log("=== SYNTHESIS ===\n" + msg.result);
  }
}
