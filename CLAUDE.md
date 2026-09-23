# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this repo is

Study/reference material for the **Claude Certified Architect — Foundations** exam. The code exists to *demonstrate and document* Anthropic SDK patterns, not to ship a product. Comments explain *why* a pattern exists (and which anti-patterns the exam uses as distractors) — that explanatory density is the point of the code, so preserve it when editing.

## Commands

```bash
npm install
npm run typecheck        # tsc --noEmit — the only check in the repo (no tests, no linter)
npm run d1:loop          # and d1:coordinator, d1:subagents, d1:workflows,
                         # d1:hooks, d1:decomposition, d1:sessions
npm run d2:tools         # and d2:errors, d2:distribution, d2:mcp, d2:builtins
```

No build step (`noEmit: true`); everything runs directly under `tsx`.

## Structure and conventions for adding material

`src/Domain<N>_<Topic>/` holds one numbered file per exam task statement (`01-agentic-loop.ts` = task 1.1, `04-mcp-integration.ts` = task 2.4), plus an `index.ts` in domains that have TypeScript to re-export.

**Pick the format from the material, not from habit.** A `.ts` file has to earn its place by demonstrating behaviour you can observe — an SDK call, a hook firing, a heuristic with inputs and outputs. Domains 1 and 2 qualify. Task statements about *configuring* Claude Code (CLAUDE.md placement, settings, rules files) do not: wrapping a docs table in TypeScript adds 400 lines and proves nothing, so those are `.md` with diagrams plus real sample config files under `examples/`. Domain 3 is written this way. A domain can hold both.

Sample config files are inert on purpose. A `CLAUDE.md` committed in a subdirectory of this repo loads on demand as real instructions, and a `.claude/rules/*.md` loads at launch — so examples carry a `.example` suffix or sit outside a real `.claude/` directory. Check this before adding sample configuration anywhere in the repo. File numbers track task-statement numbers, so a gap in the sequence means a task statement isn't covered yet. `src/shared/` holds `config.ts` (client + model IDs) and `run.ts` (entrypoint guard, API-key skip helper), used by every domain.

When adding a task statement or a domain, keep four things in sync: the file, its `npm run d<N>:<name>` script, its README layout row, and the `index.ts` re-export.

Every example file follows the same shape, and new ones should too:

- A banner comment naming the task statement, its "Knowledge tested" / "Skills tested" lines from the exam guide, any anti-patterns the exam uses as distractors, and the `npm run` command.
- Exported building blocks, so pieces can be imported from a scratch file.
- A `main()` demo registered via `runIfMain(import.meta.url, main)` from `run.ts` — the guard is what keeps importing a module from firing an API call as a side effect.
- For Messages-API examples, `skipWithoutApiKey(...)` at the top of `main()` so a missing key prints a notice instead of throwing. Prefer demos that are deterministic and offline where the material allows it (hook decisions, prompt construction, pure heuristics) — they double as a smoke test.

TypeScript: ESM only (`"type": "module"`), so relative imports carry a `.js` extension. `verbatimModuleSyntax` means type-only imports need `import type`. `strict: true`; narrow content blocks by discriminant (`b.type === "text"`) rather than casting.

## Fact-checking is part of the work

These files are study material, so a wrong claim in a comment is a defect on the same level as a wrong type. Two claims in the Domain 2 source notes were wrong and are corrected in the code and in the README's Domain 2 notes (credential blocking is a fixed name list, not a TOKEN/SECRET/KEY substring rule; there are three MCP config scopes, not two; there are four `tool_choice` variants, not three). Domain 3's notes needed the same treatment (four memory scopes, not three; memory files concatenate rather than override; `@import` does not reduce context; `/context` rather than `/memory` is what shows a file loaded). Domain 4's needed two qualifications (tool use is still the exam's answer for guaranteed-schema output, but `output_config.format` and `Tool.strict` are the current instruments; the batch API does accept `tools` — what it cannot do is run the tool loop inside one request). When writing or editing a domain file:

- Verify protocol and SDK claims against a primary source — `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts`, `modelcontextprotocol.io/specification/...`, or `code.claude.com/docs/...` — not against recall.
- Record what you checked in the README's per-domain "Verified behaviour notes", including the claims that turned out to be right.
- Where the exam's expected answer differs from current behaviour, give the exam answer and note the difference rather than silently picking one (see the `Edit` / `replace_all` note in Domain 2).

## Two SDKs, two execution models

Both are used in this repo and should not be conflated:

- **`@anthropic-ai/sdk`** (`client.messages.create`) — raw Messages API. Needs `ANTHROPIC_API_KEY` (copy `.env.example` → `.env`; scripts pass `--env-file-if-exists=.env`). Used by 1.1, 1.2, 1.4, 1.6, the optional live routing experiment in 2.1, and Domain 4 (4.3 throughout; the live sections of 4.4 and 4.6).
- **`@anthropic-ai/claude-agent-sdk`** (`query()`, `AgentDefinition`, hooks, `resume`/`forkSession`) — runs on the existing Claude Code login, **no API key**. Used by 1.3, 1.5, 1.7.

## SDK facts verified against the installed 0.3.278

`README.md` carries the full list; these are the ones that bite while editing code:

- The options type is exported as **`Options`**, not `ClaudeAgentOptions`.
- Hook handlers must take the narrow input type (**`PreToolUseHookInput`** / **`PostToolUseHookInput`**). The `HookInput` union has 33 members and no common `tool_name`/`tool_input`/`tool_response`, and `PostToolUseFailureHookInput`/`PostToolBatchHookInput` sit right next to the one you want.
- `HookJSONOutput` is itself a union (sync | async); only the sync arm has `hookSpecificOutput`, so narrow with `"hookSpecificOutput" in out` before reading it.
- The PostToolUse rewrite field is **`updatedToolOutput`**, not `updatedToolResponse`.
- The spawn tool arrives as a `tool_use` block named **`"Agent"`**, not `"Task"` (the exam guide still says "Task tool"; same mechanism).
- `allowedTools` is an **auto-approve list**, not an availability gate. `disallowedTools: ["Agent"]` is what actually removes spawning. The positive availability list is a third option, **`tools`** (`string[]`, `[]` to disable all built-ins, or `{ type: "preset", preset: "claude_code" }`) — `tools` sets the base set, `disallowedTools` subtracts, `allowedTools` pre-approves.

When a claim like these changes, re-verify against `node_modules/@anthropic-ai/claude-agent-sdk/sdk.d.ts` and update the README list — these notes are load-bearing study material, not incidental comments.

## Models

Model IDs are exported from `src/shared/config.ts` so one edit switches every example in every domain. Default `claude-sonnet-5`, with `claude-haiku-4-5-20251001` exported as the cheap option for high-volume subagents.
