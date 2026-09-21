import Anthropic from "@anthropic-ai/sdk";

if (!process.env.ANTHROPIC_API_KEY) {
  console.error("ANTHROPIC_API_KEY is not set. Copy .env.example to .env and add your key.");
  process.exit(1);
}

export const client = new Anthropic();

/**
 * Current model IDs. Sonnet 5 is the default working model for these
 * examples; swap to claude-opus-5 for harder coordinator reasoning or
 * claude-haiku-4-5-20251001 for cheap/fast subagents.
 */
export const MODEL = "claude-sonnet-5";
export const FAST_MODEL = "claude-haiku-4-5-20251001";

export const MAX_ITERATIONS = 20;
export const MAX_REFINEMENT_ROUNDS = 3;
