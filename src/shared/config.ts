/**
 * Shared client + model configuration for every domain's examples.
 *
 * Model IDs live here so a single edit switches every example. The Claude 5
 * family is current; `claude-haiku-4-5-20251001` is the cheap option for
 * high-volume subagents.
 */
import Anthropic from "@anthropic-ai/sdk";

export const client = new Anthropic();

export const MODEL = "claude-sonnet-5";
export const CHEAP_MODEL = "claude-haiku-4-5-20251001";

/**
 * Safety net for the agentic loop — a SECONDARY control. A healthy loop
 * always exits via `end_turn` well before hitting this (see 01-agentic-loop).
 */
export const MAX_ITERATIONS = 20;
