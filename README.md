# Claude Certified Architect — Foundations examples

Study material for the exam's task statements, one file per statement, each
labeled with the "Knowledge tested" / "Skills tested" notes from the exam guide.
Domains 1, 2, 4 and half of Domain 5 are runnable, heavily annotated TypeScript;
Domains 3 and the rest of Domain 5 are prose with diagrams and inert sample
config, because configuring Claude Code and designing judgment-based workflows
have no API behaviour to observe. Claims about SDK and protocol behaviour are
verified against the installed SDK and the published specs, and the
corrections are recorded below.

**Coverage: all 30 of the exam's task statements.**

## Setup

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY
```

## Run

```bash
npm run d1:loop            # 1.1  agentic loop driven by stop_reason          [API key]
npm run d1:coordinator     # 1.2  hub-and-spoke coordinator                   [API key]
npm run d1:subagents       # 1.3  context passing, AgentDefinition, forking
npm run d1:workflows       # 1.4  PreToolUse gate + structured handoff
npm run d1:hooks           # 1.5  result normalization + policy gate
npm run d1:decomposition   # 1.6  prompt chaining vs. dynamic decomposition   [API key]
npm run d1:sessions        # 1.7  resume / fork / fresh-with-summary

npm run d2:tools           # 2.1  tool descriptions, overlap, keyword leakage  [API key, partly]
npm run d2:errors          # 2.2  structured MCP error responses
npm run d2:distribution    # 2.3  scoped tool access, tool_choice            [API key, partly]
npm run d2:mcp             # 2.4  server scoping, ${VAR} expansion, resources
npm run d2:builtins        # 2.5  Grep/Glob/Read/Write/Edit selection

npm run d4:criteria        # 4.1  explicit criteria, severity rubrics, precision
npm run d4:fewshot         # 4.2  few-shot sets for ambiguity and format
npm run d4:structured      # 4.3  tool_use schemas, tool_choice for extraction  [API key]
npm run d4:validation      # 4.4  semantic validation, retry with error feedback [API key, partly]
npm run d4:batch           # 4.5  batch routing, submission cadence, triage
npm run d4:review          # 4.6  independent review instances, multi-pass      [API key, partly]

npm run d5:context         # 5.1  case-facts block, tool-output trimming, position effects
npm run d5:errors          # 5.3  structured error context, coordinator recovery decisions
npm run d5:provenance      # 5.6  claim-source mappings, conflict annotation, temporal dates

npm run typecheck
```

`[API key]` marks the examples that call the Messages API; they print a skip
notice instead of failing when `ANTHROPIC_API_KEY` is unset. The rest
demonstrate deterministic, offline-checkable behaviour (hook decisions,
prompt construction, the resume-vs-fresh heuristic) and always run.

Every module also exports its building blocks, so pieces can be imported
from a scratch file and run with `npx tsx <file>` — importing never fires
an API call, since each `main()` sits behind an entrypoint guard.

## Exam blueprint

From the official *Claude Certified Architect – Foundations Exam Guide*,
version 1.0, effective July 2026. Re-check it against a current guide before
trusting the numbers.

| Item | Value |
| --- | --- |
| Exam code | CCAR-F |
| Items | 60, multiple-choice and multiple-response (each item states how many to select) |
| Structure | 4 scenarios drawn from a bank of 6 |
| Time | 120 minutes |
| Passing score | Scaled 720 on a 100–1,000 scale |
| Validity | 12 months from award |
| Reporting | Pass/fail with scaled score, plus percent-correct by domain |

| # | Content domain | Weight | Task statements | In this repo |
| --- | --- | --- | --- | --- |
| 1 | Agentic Architecture & Orchestration | 27% | 1.1–1.7 | yes |
| 2 | Tool Design & MCP Integration | 18% | 2.1–2.5 | yes |
| 3 | Claude Code Configuration & Workflows | 20% | 3.1–3.6 | yes |
| 4 | Prompt Engineering & Structured Output | 20% | 4.1–4.6 | yes |
| 5 | Context Management & Reliability | 15% | 5.1–5.6 | yes |

All five domains are covered. Domain 5 splits per task statement the same way
Domain 3 does: `.ts` where behaviour is observable (5.1 case-facts block, 5.3
structured error propagation, 5.6 claim-source provenance) and `.md` where the
material is judgement (5.2 escalation triggers, 5.4 large-codebase exploration,
5.5 confidence calibration).

## Layout

### Domain 1 — Agentic Architecture & Orchestration

`src/Domain1_Agentic_Architecture_Orchestration/`

| File | Task | What it demonstrates |
| --- | --- | --- |
| `01-agentic-loop.ts` | 1.1 | Loop control via `stop_reason` only; parallel `tool_use` blocks; tool results returned as a user-role message |
| `02-coordinator.ts` | 1.2 | select → partition → parallel dispatch → synthesize → gap-check → re-delegate, all routed through the hub |
| `03-subagents.ts` | 1.3 | `AgentDefinition` as a routing signal; attribution kept structurally separate from content; `resume` + `forkSession` |
| `04-workflows.ts` | 1.4 | PreToolUse gate enforcing a prerequisite; self-contained handoff summary for a human with no transcript |
| `05-hooks.ts` | 1.5 | PostToolUse normalization of heterogeneous tool formats; PreToolUse policy block that carries the next instruction |
| `06-decomposition.ts` | 1.6 | Fixed pipeline (chaining) vs. map → prioritize → adapt (dynamic) |
| `07-sessions.ts` | 1.7 | Named resume, targeted re-analysis after file changes, resume-vs-fresh heuristic |
| `tools.ts` | — | Mock `web_search` + executor; swap the bodies for real ones |
| `index.ts` | — | Re-exports everything |

### Domain 2 — Tool Design & MCP Integration

`src/Domain2_Tool_Design_MCP_Integration/`

| File | Task | What it demonstrates |
| --- | --- | --- |
| `01-tool-interfaces.ts` | 2.1 | Overlapping descriptions causing misrouting; renaming and splitting to fix it; a description-quality audit; a system-prompt keyword-collision check; an optional live routing experiment |
| `02-structured-errors.ts` | 2.2 | `isError` plus app-level `errorCategory`/`isRetryable`/`customerMessage`; transient retried locally, everything else propagated with its attempt log; empty results are not errors |
| `03-tool-distribution.ts` | 2.3 | Scoped tool sets per role vs. the kitchen sink; an audit for over-provisioning and cross-specialization; `fetch_url` replaced by a validating `load_document`; the four `tool_choice` variants and forcing a first step |
| `04-mcp-integration.ts` | 2.4 | The three config scopes; `${VAR}` expansion and which names are blocked; the shared tool pool; MCP descriptions competing with built-ins; resources vs. tools |
| `05-builtin-tools.ts` | 2.5 | Grep vs. Glob; Edit vs. Edit+`replace_all` vs. Read+Write; incremental exploration; tracing aliased re-exports |
| `index.ts` | — | Re-exports everything |

### Domain 3 — Claude Code Configuration & Workflows

`src/Domain3_Claude_Code_Configuration_Workflows/`

Domain 3 is about configuring Claude Code, not about calling an SDK, so it is
written as prose with diagrams and sample config files rather than as runnable
TypeScript. Nothing here has an `npm run` script — there is no API behaviour to
observe, and a TypeScript re-statement of a docs table would only obscure it.
Task statements that do involve executable surface (hooks handlers, SDK options)
will get `.ts` files in this same directory.

| File | Task | What it demonstrates |
| --- | --- | --- |
| `01-claude-md-hierarchy.md` | 3.1 | The four memory scopes and their load order; why concatenation is not override; where to put an instruction so teammates get it; `@import` rules and the four-hop limit; splitting a monolith into path-scoped `.claude/rules/`; `/memory` vs. `/context` |
| `02-commands-and-skills.md` | 3.2 | Commands and skills as one mechanism since v2.1.3; project vs. personal scoping; the full `SKILL.md` frontmatter reference; `context: fork` isolation and its cost; `allowed-tools` vs. `disallowed-tools`; argument placeholders; skill vs. CLAUDE.md vs. rule |
| `03-path-scoped-rules.md` | 3.3 | When a `paths:` rule fires and why reading is the trigger; glob semantics, brace-expansion budget, and the invalid-`[` gotcha; why a glob beats a subdirectory CLAUDE.md for cross-cutting conventions; a decision tree and debugging checklist |
| `04-plan-mode-vs-direct-execution.md` | 3.4 | Plan mode as one of six permission modes and what it really blocks; entering, approving, and the `Ctrl+G` edit; a decision tree for plan vs. direct; Explore *and* Plan as two read-only built-ins that skip your CLAUDE.md |
| `05-iterative-refinement.md` | 3.5 | Examples over prose and what makes a set good; tests as the check that closes the loop, and four levels of gating; the documented interview prompt clause by clause; batching interacting fixes, and the two-correction hard stop |
| `06-cicd-integration.md` | 3.6 | `-p` mechanics, exit codes and permission modes for unattended runs; `--output-format json` + `--json-schema` and the `structured_output` field; the `--bare` vs. CLAUDE.md tension; why a second instance reviews better; avoiding duplicate findings and duplicate tests |
| `examples/` | 3.1–3.6 | A worked CLAUDE.md split with four rule files and a lazy subdirectory file; a project-scoped command; two skills showing `context: fork`, `disallowed-tools`, and named arguments; six rule files covering unconditional, subtree, and cross-directory `paths:` scoping; an annotated `settings.json` for plan-mode defaults; three prompt patterns; a CI review script with a findings JSON Schema and a reference GitHub Actions workflow |

### Domain 4 — Prompt Engineering & Structured Output

`src/Domain4_Prompt_Engineering_Structured_Output/`

Back to TypeScript: every statement here has behaviour you can watch. Four of
the six run fully offline — criteria audits, few-shot prompt construction,
semantic validators, and batch routing arithmetic are deterministic, so they
double as a smoke test. 4.5 deliberately submits no batch: a real one costs
money and may take a day, which makes it useless as a check, so `submitBatch`
is exported for a scratch file instead.

| File | Task | What it demonstrates |
| --- | --- | --- |
| `01-explicit-criteria.ts` | 4.1 | Four vague criteria rewritten as decidable ones, with an audit that scores the difference mechanically; report/skip scope vs. a confidence threshold; a severity rubric anchored by a code snippet per level; per-category precision, and why an aggregate of 0.70 hides a category at 0.19 |
| `02-few-shot-examples.ts` | 4.2 | Examples carrying the rejected alternative and the reasoning, not just input/output; four sets — ambiguous tool selection, `location/issue/severity/suggested_fix` format, acceptable pattern vs. genuine issue, varied document structures; an example-set audit that separates defects from notes; the 2–4 / 2–3 / 3–5 count discrepancy |
| `03-structured-output.ts` | 4.3 | An extraction tool whose `input_schema` is the output contract; nullable fields, `unclear`/`other` + detail, and `calculated_total` beside `stated_total`; `tool_choice: "any"` across two schemas when the document type is unknown, and why `auto` needs a no-tool_use branch; normalization rules alongside the schema; `strict` and `output_config.format` as the newer route |
| `04-validation-retry.ts` | 4.4 | The semantic errors a schema cannot express, and why; validators for totals, field placement and declared source conflicts (TypeScript's answer to the exam's Pydantic reference); a retry carrying document + failed extraction + specific errors; a futility classifier for information absent from the source; `detected_pattern` rollups that locate the noisy construct inside a noisy category |
| `05-batch-processing.ts` | 4.5 | Routing by latency tolerance, blocking, and whether a tool loop is needed; the 30h SLA → 4h cadence arithmetic; `custom_id` correlation and the resubmit-by-position anti-pattern; triage across all four result outcomes, chunking the oversized one; sampling before committing volume |
| `06-multi-instance-review.ts` | 4.6 | Self-review and independent review as two `messages` arrays, printed side by side; per-file local passes plus an integration pass over import-linked files, with contained clusters dropped; confidence reported per finding and routed in code; cross-pass conflicts surfaced rather than silently resolved |
| `index.ts` | — | Re-exports everything |

### Domain 5 — Context Management & Reliability

`src/Domain5_ContextManagement_Reliability/`

Half TypeScript, half prose, same split logic as Domain 3: 5.1, 5.3 and 5.6
each have a heuristic you can run and observe, so they're `.ts`; 5.2, 5.4 and
5.5 are judgment calls about escalation, exploration workflow and review
process with no API behaviour underneath, so they're `.md`. All three `.ts`
files are deterministic and offline — no `ANTHROPIC_API_KEY` needed, and they
double as a smoke test the same way Domain 4's offline files do.

| File | Task | What it demonstrates |
| --- | --- | --- |
| `01-context-preservation.ts` | 5.1 | A case-facts block extracted and merged outside summarized history; trimming a 40-field order lookup down to the 5 fields a return flow needs; findings-first aggregation with explicit section headers to counter "lost in the middle"; a metadata-completeness check for subagent findings |
| `02-escalation-ambiguity.md` | 5.2 | The three legitimate escalation triggers vs. "seems complex"; immediate escalation on an explicit request vs. offering to resolve first; why sentiment and self-reported confidence are bad complexity proxies; policy gap vs. policy exception; asking for an identifier instead of guessing on multiple matches |
| `03-error-propagation.ts` | 5.3 | A structured subagent report (failure type, attempted query, partial results, alternatives); local retry absorbing transient failures before they reach the coordinator; access failure vs. valid empty result as distinct outcomes; a coordinator recovery decision per failure type; coverage-annotated synthesis marking gaps |
| `04-codebase-exploration.md` | 5.4 | Context degradation into "typical patterns" over long exploration sessions; scratchpad files that survive dilution; subagent delegation isolating verbose search output; summarizing between exploration phases; a crash-recovery manifest pattern; when to reach for `/compact` |
| `05-human-review-calibration.md` | 5.5 | A 97% aggregate hiding a 61%-accurate document segment; validating by document type and field before cutting review; stratified sampling of high-confidence extractions, weighted toward rarer segments; calibrating field-level confidence against a labeled set; routing order for finite reviewer capacity |
| `06-provenance-synthesis.ts` | 5.6 | Claim-source mappings (source, excerpt, collection date) kept intact through a merge instead of flattened; conflicting values annotated with both sources rather than one chosen; a heuristic distinguishing "sources disagree" from "values moved over time"; a report split into established vs. contested findings; per-content-type rendering (table / prose / list) |
| `index.ts` | — | Re-exports the three `.ts` files |
| `examples/` | 5.2, 5.4 | A system-prompt escalation-criteria fragment with paired escalate/resolve examples; a sample crash-recovery manifest |

### Shared

`src/shared/`

| File | What it provides |
| --- | --- |
| `config.ts` | Client + model IDs — a single edit switches every example in every domain |
| `run.ts` | `runIfMain` entrypoint guard and the API-key skip helper |

Two SDKs are used side by side: `@anthropic-ai/sdk` (raw Messages API, needs
`ANTHROPIC_API_KEY`) for the hand-rolled loop, coordinator and decomposition
examples and for all of Domain 4's live sections, and
`@anthropic-ai/claude-agent-sdk` (`query()`, hooks, `resume`/`forkSession`) for
1.3/1.5/1.7, which runs on your existing Claude Code login with no API key.

## Verified behaviour notes — Domain 1 (SDK 0.3.278)

Measured against the live stream and against `sdk.d.ts`, not assumed:

- The spawn tool arrives as a `tool_use` block named **`"Agent"`**, not `"Task"`.
- **`allowedTools` does not gate spawning.** A coordinator whose `allowedTools`
  omitted `Task`/`Agent` still spawned subagents. `allowedTools` is an
  auto-approve list; it controls permission prompts, not availability.
- **`disallowedTools: ["Agent"]` does gate it** — the tool leaves the model's
  context and the coordinator cannot delegate at all.
- **Three options, not two.** Alongside the two measured above, `Options` also
  carries **`tools`** (`sdk.d.ts:1568`), the *positive* availability list:
  `string[]`, or `[]` to disable every built-in, or
  `{ type: "preset", preset: "claude_code" }` for the defaults. The
  `allowedTools` doc comment points at it directly — *"To restrict which tools
  are available, use the `tools` option instead."* So `tools` sets the base set,
  `disallowedTools` subtracts from it, and `allowedTools` pre-approves what
  survives. Reach for `disallowedTools` to remove one tool from the defaults and
  for `tools` to name a small set from scratch.
- Subagent tools need auto-approval too. With only `Task` allowed, subagents'
  `WebSearch` calls were denied (nothing can answer a prompt non-interactively)
  and they reported back empty-handed.
- Subagent frames carry `parent_tool_use_id`; coordinator frames have it `null`.
  Counting distinct ids is how you tell what actually ran.
- Parallel dispatch is not automatic. Even with an explicit system-prompt
  directive, an open-ended research question produced one `Agent` call per turn.
  It went parallel when the *user* prompt asked for it directly.
- Type names that are easy to get wrong: the options type is exported as
  **`Options`** (not `ClaudeAgentOptions`); hook handlers must take the narrow
  input type (**`PreToolUseHookInput`** / **`PostToolUseHookInput`**) because
  the `HookInput` union has 33 members and no common `tool_name`; and the
  PostToolUse rewrite field is **`updatedToolOutput`**, not
  `updatedToolResponse`. `PostToolUseHookInput` also sits next to
  `PostToolUseFailureHookInput` and `PostToolBatchHookInput` in that union, so
  picking the wrong neighbour type-checks and then never fires.
- Re-verified against 0.3.278 when this pass was written: `Options`,
  `PreToolUseHookInput`/`PostToolUseHookInput`, the sync|async `HookJSONOutput`
  split and `updatedToolOutput` all still hold. The one addition was `tools`
  above; the one correction was the union's member count.

## Verified behaviour notes — Domain 2

Checked against the MCP specification (2025-06-18) and `code.claude.com/docs/en/mcp`.
Two claims in the source notes for this domain did not survive:

- **Credential blocking in remote `url`/`headers` is a fixed name list, not a
  substring rule.** The covered names are `ANTHROPIC_API_KEY`,
  `ANTHROPIC_AUTH_TOKEN`, `AWS_BEARER_TOKEN_BEDROCK`, `HTTPS_PROXY` and
  `NPM_TOKEN`. It is *not* "any variable whose name contains TOKEN / SECRET /
  PASSWORD / KEY / AUTH" — the docs state that a variable named `API_KEY`
  expands normally, and the docs' own example uses `Bearer ${API_KEY}`. A
  covered name reads as empty whether or not it is set, and a `:-default`
  fallback on it is ignored.
- **There are three MCP config scopes, not two.** `local` (the default) and
  `user` both live in `~/.claude.json`; only `project` uses `.mcp.json`. Local
  is scoped to the current project but private to you; user spans all your
  projects. "It's in `~/.claude.json`" doesn't tell you which.

- **There are four `tool_choice` variants, not three.** `messages.d.ts:2534`
  declares `ToolChoice = ToolChoiceAuto | ToolChoiceAny | ToolChoiceTool |
  ToolChoiceNone`. The exam guide lists the first three and omits `none`,
  which forbids tool calls this turn while leaving the definitions visible in
  context. All but `none` also accept `disable_parallel_tool_use`.

Confirmed as written:

- MCP defines exactly three tool-result fields: `content`, `structuredContent`,
  `isError`. `isError` is **optional** and defaults to false, and `content` may
  carry text, image, audio, resource_link or embedded-resource blocks — not
  only text.
- `errorCategory`, `isRetryable` and `customerMessage` are **not** in the MCP
  spec. They are an application-level convention carried inside
  `structuredContent`. Know them by name for the exam; don't go looking for
  them in the specification.
- The spec splits failures into protocol errors (JSON-RPC: unknown tool,
  invalid arguments) and tool execution errors (`isError: true`), and it puts
  "invalid input data" and "business logic errors" on the `isError` side.
- Resources are **application-driven** (the spec's word): the server lists the
  catalog, the host decides when to attach one. The agent does not call a
  resource the way it calls a tool.
- `${VAR}` and `${VAR:-default}` expand in `command`, `args`, `env`, `url` and
  `headers`.

Two caveats on forced tool selection, worth knowing but outside what 2.3
asks: `tool_choice` `any` and `{type:"tool"}` are rejected with a 400 on
Claude Fable 5.1 / Mythos 5.1 (they work on this repo's default,
`claude-sonnet-5`, and on the Opus 5 family) — the substitute there is `auto`
plus an instruction naming the tool. And a forced choice applies **per
request**, not once per conversation: leave it set and every later turn calls
the same tool again.

The exam's "4-5 tools, not 18" is a heuristic, and it is the answer to give.
The mechanism underneath is decision complexity among *plausible* candidates,
which is the same force as task 2.1 — eighteen sharply differentiated tools
behave better than five overlapping ones. Count is the proxy; overlap and
irrelevance are the cost.

One place the exam answer and the shipped tool differ: for a non-unique `Edit`
anchor the exam's fallback is Read + Write, and that is the answer to give. The
Edit tool as shipped also takes `replace_all: true`, and requires the file to
have been Read earlier in the session before it will edit at all.

## Verified behaviour notes — Domain 3

Checked against `code.claude.com/docs/en/memory`. Four things in the source
notes for 3.1 needed correcting or sharpening:

- **The hierarchy has four scopes, not three.** Above user-level sits a
  managed-policy `CLAUDE.md` (macOS `/Library/Application Support/ClaudeCode/CLAUDE.md`,
  Linux and WSL `/etc/claude-code/CLAUDE.md`, Windows
  `C:\Program Files\ClaudeCode\CLAUDE.md`) that `claudeMdExcludes` cannot skip;
  below project-level sits `./CLAUDE.local.md`, personal and gitignored.
  Subdirectory `CLAUDE.md` files are a load-*timing* distinction, not a fifth
  scope.
- **"Hierarchy" does not mean override.** Every discovered file is
  *concatenated* into context, ordered from the filesystem root down to the
  working directory, with `CLAUDE.local.md` appended after `CLAUDE.md` within
  each directory. Nothing shadows anything, so two contradicting files are
  both in context and Claude may follow either. The fix is to remove the
  contradiction, not to rely on precedence.
- **`@import` does not save context.** Imported files are expanded at launch,
  so a 400-line `CLAUDE.md` split into four imports is still 400 lines in the
  window — the docs say so directly. What does save context is lazy loading: a
  subdirectory `CLAUDE.md` (loads when Claude reads a file there) or a
  `paths:`-scoped rule. The exam's per-package `@import` skill is real; the
  saving comes from the package file being in a subdirectory, not from the
  import.
- **`/memory` lists locations; `/context` shows what loaded.** `/memory`
  enumerates memory file locations across user and project scope — including
  entries for files that do not exist yet — and opens them for editing. The
  docs point at `/context` and its "Memory files" list to confirm a file
  actually loaded this session. Give `/memory` as the exam answer, and reach
  for `/context` when the real question is "did this file load?". The
  `InstructionsLoaded` hook logs which files loaded and why, which is the tool
  for debugging path-scoped rules.
- **Some practice material has precedence exactly backwards**, claiming
  user-level config outranks project, which outranks project-local. Three
  systems are involved and only two have precedence: settings resolve
  managed -> `--settings` -> `.claude/settings.local.json` ->
  `.claude/settings.json` -> `~/.claude/settings.json`; MCP servers resolve
  managed -> local -> project -> user -> plugin -> connector; CLAUDE.md memory
  has no precedence at all. In both ranked systems `~` is **lowest**. The
  likely origin is the memory scope table, which is ordered
  broadest-to-specific for *load order* and so puts user before project — read
  as a ranking, it produces the wrong answer.

Confirmed as written:

- User-level `~/.claude/CLAUDE.md` is yours alone and is not shared with
  teammates through version control — the canonical cause of "it works for me".
- `@path/to/import` takes relative or absolute paths, resolves relative paths
  against the *importing file* rather than the working directory, recurses to a
  maximum of **four hops**, and skips Markdown code spans and fenced blocks, so
  `` `@README` `` in backticks stays literal text. An import resolving outside
  the working directory is an *external* import and prompts for approval once
  per project.
- `.claude/rules/` is real: all `.md` files are discovered recursively, a rule
  without `paths:` frontmatter loads at launch with the same priority as
  `.claude/CLAUDE.md`, and a rule with `paths:` globs loads only when Claude
  reads a matching file. `~/.claude/rules/` is the user-level equivalent.

Two size numbers worth memorizing: the docs target **under 200 lines** per
`CLAUDE.md`, and a file over **4 MiB** is skipped entirely.

### Task 3.2

Checked against `code.claude.com/docs/en/skills`, `/slash-commands`, and the
`plugin-dev` frontmatter reference in `anthropics/claude-code`. Two claims
needed correcting and one needed clarifying:

- **`allowed-tools` does not restrict tool access.** The source notes suggest
  limiting a skill to write operations "to prevent destructive actions". The
  docs: it "grants permission for the listed tools during the turn that invokes
  the skill, so Claude can use them without prompting you for approval […] **It
  does not restrict which tools are available: every tool remains callable**."
  The restricting field is **`disallowed-tools`** — "tools removed from Claude's
  available pool while this skill is active". Both clear on your next message.
  The field only ever *adds*: unlisted tools are not denied and not newly gated,
  they keep whatever permission they already had, so "it would still prompt" is
  not prevention — a prompt can be approved, and in `acceptEdits` or a headless
  `-p` run there is no prompt at all. Note too that workspace trust does not
  gate this field, so a skill checked into a repo can grant itself broad tool
  access; review a repo's skill `allowed-tools` before running Claude Code in it.
- **`argument-hint` cues but does not collect.** The source notes say it
  "prompts developers for required parameters", which is accurate with
  "prompts" read as *cues* — it is a display string in the `/` autocomplete
  menu telling you which arguments are expected. The distinction to hold is
  that it is not an input mechanism: invoking with no arguments proceeds
  anyway, leaving indexed placeholders literal and named ones empty. Use
  `AskUserQuestion` in the skill body to actually gather one. (Clarification,
  not a correction.)
- **Commands and skills merged in v2.1.3** — *"Merged slash commands and skills,
  simplifying the mental model with no change in behavior."* `.claude/commands/x.md`
  and `.claude/skills/x/SKILL.md` both produce `/x`. The exam's project-vs-user
  scoping facts remain correct, and scoping is what it actually tests.

The `allowed-tools` correction is **not stale exam material**. Anthropic's own
`plugin-dev` frontmatter reference still says `allowed-tools` means "Restrict or
specify which tools command can use" and advises being "as restrictive as
possible", and the original slash-command docs said "List of tools the command
can use". The restrictive reading is live in Anthropic's secondary docs while
the main docs site explicitly contradicts it. Expect the exam to want the
secondary-doc answer.

**This is the same finding as Domain 1, on a second surface.** The Agent SDK's
`allowedTools` / `disallowedTools` options and a skill's `allowed-tools` /
`disallowed-tools` frontmatter behave identically: **allow-lists pre-approve,
deny-lists gate.** Domain 1 measured it (`allowedTools` omitting `Agent` still
spawned subagents; `disallowedTools: ["Agent"]` stopped it); Domain 3 documents
it. If a question pairs "restrict", "prevent" or "block" with an allow-list, the
allow-list is the wrong instrument.

Confirmed as written for 3.2: project vs. user scoping for both commands and
skills; `context: fork` starting a subagent that **cannot see conversation
history** (so the skill body must stand alone), with `agent` choosing the type
and `background: true` the default; personal variants under `~/.claude/skills/`
needing a *different name* to avoid colliding with the project skill; skills as
on-demand vs. CLAUDE.md as always-loaded.

Adjacent, not asked by 3.2: `$N` argument placeholders are **zero-based**, so
`$0` is the first argument and `$1` the second — the reverse of shell.

### Task 3.3

Checked against `code.claude.com/docs/en/memory` and `/debug-your-config`. One
correction:

- **The trigger is reading a matching file, not editing it.** The source notes
  say path-scoped rules "load only when editing matching files"; the docs say
  they "trigger when Claude **reads** files matching the pattern, not on every
  tool use." Usually the same thing, since `Edit` requires a prior `Read` — but
  they diverge on **file creation**. Claude writing `terraform/vpc.tf` from
  scratch never reads it, so a rule scoped to `terraform/**/*` may not be in
  context for the file it exists to govern. The docs state the parallel case for
  subdirectory CLAUDE.md explicitly: they load "when Claude reads a file in that
  directory with the Read tool, not at launch and **not when writing or creating
  files there**." A convention that must hold for *new* files needs a pointer
  from CLAUDE.md rather than a bare path-scoped rule.

Confirmed as written: `paths` frontmatter with globs for conditional
activation; conditional loading cutting irrelevant context; and globs beating
directory-level CLAUDE.md for conventions spanning directories. One reason the
notes omit: a subdirectory CLAUDE.md also fires for *non-matching* files in the
same directory, so location-scoping is coarser than it looks — reading
`Button.tsx` loads the rules meant for `Button.test.tsx`.

Adjacent, not asked by 3.3: a rule's `paths` list shares a budget of **1,000
expanded patterns and 4 MiB**, and a pattern exceeding it is used unexpanded so
its literal braces match nothing (before v2.1.217 this stalled or crashed the
CLI at startup). A `[` that can't be parsed as a bracket expression makes that
one pattern match nothing while the rule's others keep working; escape it as
`\[`. Rules are discovered recursively, so nested directories work, and
`~/.claude/rules/` is the user-level equivalent.

### Task 3.4

Checked against `code.claude.com/docs/en/permission-modes` and `/sub-agents`.
One correction:

- **Plan mode is not strictly read-only.** It is one of six *permission modes*,
  and it "runs shell commands to explore" — classifier-approved when auto mode
  is available and `useAutoModeDuringPlan` is on (the default), otherwise
  prompting for anything outside the built-in read-only set. Edits stay blocked
  *"except in interactive terminal sessions with bypass permissions
  available"*, where they don't. The dependable guarantee is **no source edits
  until you approve a plan** — not "nothing can happen". For a hard guarantee,
  use sandboxing or deny rules, which apply in every mode.
**The most useful thing in this task statement isn't in it:** *"Explore and Plan
skip your CLAUDE.md files and the git status snapshot to keep research fast and
inexpensive."* Everything from tasks 3.1 and 3.3 — the scope hierarchy, the
`.claude/rules/` conventions — does not reach these two agents, so a rule
saying "Vitest, never Jest" won't stop Explore reporting the Jest config as
authoritative. The docs' fix is to restate critical instructions in the
delegating prompt. Custom subagents differ: they load CLAUDE.md like the main
conversation unless the definition sets `omitClaudeMd`.

Confirmed as written: plan mode for large-scale, multi-approach, architectural
and multi-file work; direct execution for simple well-scoped changes; plan mode
preventing costly rework; Explore isolating verbose discovery so only a summary
returns — "read-only tools; Write and Edit are denied", purpose "file
discovery, code search, codebase exploration".

Worth adding rather than correcting: plan mode's own researcher is the **Plan**
subagent, a second read-only built-in with the same tool restrictions and the
purpose "codebase research for planning" — *"it delegates research to the Plan
subagent so that exploration output stays in a separate context window while
the main conversation remains read-only."* The Opus cap is on Explore only.

Adjacent: approving a plan "exits plan mode and switches the session to the
permission mode each approve option describes", which *is* the exam's
"plan for investigation, execute directly" — it's the built-in transition, not
a workflow you assemble. `Ctrl+G` opens a plan in your editor before you accept
it, and `showClearContextOnPlanAccept` adds an approve-and-clear-context
option. Explore's model is capped at Opus on the Claude API, and Claude picks a
thoroughness level of `quick`, `medium`, or `very thorough`.

### Task 3.5

Mostly technique rather than product mechanics, so less of it is checkable.
Verified what is, against `code.claude.com/docs/en/best-practices` and the
prompting reference at `platform.claude.com/docs/en/build-with-claude/prompt-engineering/`.

- **The example count differs.** The source notes say 2–3 concrete input/output
  examples; the docs say *"Include 3–5 examples for best results."* Answer 2–3
  on the exam — the ranges overlap at 3 — and use 3–5 in practice. The docs add
  three qualities (relevant, **diverse**, structured in `<example>` tags) and
  the tip that you can ask Claude to critique your example set for relevance
  and diversity, or generate more from your seeds.
- **Batching vs. sequential fixes has no primary source.** It isn't in the
  best-practices guide or the prompting reference. The reasoning is sound and
  it is the exam's answer, but the file flags it as received wisdom rather than
  citing something that doesn't exist. What *is* documented is firmer and
  points the same way: after **two** failed corrections, `/clear` and write one
  better prompt rather than correcting a third time — *"a clean session with a
  better prompt almost always outperforms a long session with accumulated
  corrections."*

Confirmed as written: examples as the most reliable way to communicate a
transformation; tests-first so Claude has a check it can run, then iterating on
failures — *"Claude stops when the work looks done. Without a check it can run,
'looks done' is the only signal available"*; and the interview pattern, which
is a documented named practice ("Let Claude interview you") with a verbatim
prompt template using `AskUserQuestion` and a `SPEC.md` artifact.

Adjacent, not asked by 3.5: execute the interview's spec in a **fresh session**;
a good spec names files and interfaces, states what is out of scope, and ends
with an end-to-end verification step. Verification escalates from a prompt, to a
`/goal` condition, to a `Stop` hook, to an adversarial review subagent — and a
reviewer asked to find gaps will find some even when the work is sound, so scope
it to correctness rather than style. A performance requirement only gates
anything if written as an assertion (`p99 < 200ms`), not a note.

### Task 3.6

Verified against `claude --help` on the **installed v2.1.268**, plus
`code.claude.com/docs/en/headless` and `/best-practices`. One correction:

- **CLAUDE.md is the mechanism, but the flag the docs recommend for CI turns it
  off.** The exam presents CLAUDE.md as how CI-invoked Claude Code gets project
  context, and in a plain `-p` run that holds — *"Without it, `claude -p` loads
  the same context an interactive session would."* But the docs' CI advice is
  *"In CI or other scripted environments, add `--bare` so Claude Code starts
  without loading the host's hooks, plugins, auto memory, or `CLAUDE.md`"*, and
  `--help` confirms `--bare` skips "CLAUDE.md auto-discovery". The docs add
  that `--bare` "is the recommended mode for scripted and SDK calls, and will
  become the default for `-p` in a future release." Answer CLAUDE.md on the
  exam. In a real pipeline, either drop `--bare` and accept host-config
  leakage, or keep it and pass context via `--append-system-prompt-file`.

Confirmed as written: `-p` / `--print` for non-interactive runs;
`--output-format json` with `--json-schema` for machine-parseable findings —
both present on v2.1.268, with `--json-schema` documented as `--print`-only;
CLAUDE.md carrying testing standards, fixtures and review criteria; and
independent review beating self-review — *"A fresh context improves code review
since Claude won't be biased toward code it just wrote"*, because a fresh
reviewer *"sees only the diff and the criteria you give it, not the reasoning
that produced the change."*

Adjacent, not asked by 3.6, and the one most likely to cost an hour:
**`--json-schema` output lands in `structured_output`, not `result`.** An
invalid schema now errors out with `Error: --json-schema is not a valid JSON
Schema`, but **before v2.1.205 it was silently ignored and you got unstructured
text**. The `format` keyword is accepted but not enforced. `-p` exits 0 /
non-zero, 143 on SIGTERM, reads stdin up to 10 MB, and starts in **Manual**
permission mode on every plan — `--permission-mode dontAsk` and
`--permission-prompts none` are the locked-down-CI options. With
`--output-format json` the payload also carries `total_cost_usd`.

**Security, and it compounds with the 3.2 finding:** without `--bare`, a `-p`
session *"runs the hooks in a project's `.claude/settings.json` and connects the
servers in its `.mcp.json`, even in a folder you've never trusted"*, with no
workspace-trust dialog and no per-server approval. A CI job checking out a fork
PR therefore executes that branch's hook configuration — and a checked-in
skill's `allowed-tools` grant likewise ignores workspace trust. Run untrusted
code with `--bare` and add back only what you name.

Also worth knowing, though outside what 3.1 asks: a repository's `AGENTS.md`
can stand in for `CLAUDE.md`, and by default Claude reads it *only* when there
is no `CLAUDE.md` or `CLAUDE.local.md` in the working directory or above it.
`~/.claude/CLAUDE.md`, the managed file, and `.claude/rules/` do not count for
that check.

## Verified behaviour notes — Domain 4

Checked against the installed `@anthropic-ai/sdk` type definitions
(`resources/messages/messages.d.ts`, `resources/messages/batches.d.ts`) and the
Message Batches and tool-use documentation. Two of this domain's source notes
need qualifying and one is incomplete; the rest hold.

### Task 4.1

Nothing here is an API claim — the task statement is entirely about prompt
content, and the file is offline for that reason. Worth recording anyway: the
"disable the noisy category" advice is a *product* decision the exam states as
fact, and the repo's implementation of it (`withCategoriesDisabled`) removes
the category from the prompt rather than post-filtering its findings. Those are
not equivalent: post-filtering still pays for the tokens and still leaves the
category in the model's picture of what it is looking for.

Adjacent, not asked by 4.1: per-category precision is the same measurement
4.4's `detected_pattern` rollup refines. Category precision tells you *which
category* to disable; the pattern rollup tells you which clause to add so you
can re-enable it.

### Task 4.2

The statement's example counts disagree with the other sources in this repo and
with the docs, so all three are recorded rather than reconciled:

- **4.2 says 2–4 examples, task 3.5 says 2–3, and the prompt-engineering docs
  say 3–5.** Three or four satisfies every one of them. The count is the least
  important property — a set of four that never shows the ambiguous case
  teaches less than a set of two that does.

Confirmed as written: examples are the effective lever when detailed
instructions still produce inconsistent formatting; examples that name the
rejected alternative generalize to novel inputs rather than matching the listed
ones; a negative example (the acceptable pattern that must *not* be flagged) is
what actually reduces false positives.

Adjacent, not asked by 4.2: the SDK's `Tool` type has an `input_examples?:
Array<Record<string, unknown>>` field — sample tool calls attached to the tool
definition itself, which is a second place few-shot examples can live when the
target is tool-argument formatting rather than prose output.

### Task 4.3

Two corrections:

- **`tool_choice` has four variants, not three.** `ToolChoice = ToolChoiceAuto
  | ToolChoiceAny | ToolChoiceTool | ToolChoiceNone` (`messages.d.ts:2534`).
  The task statement names `auto`, `any` and forced-by-name; `none` is the one
  it leaves out. Any of the four also accepts `disable_parallel_tool_use`. This
  is the same correction already recorded for 2.3.
- **Tool use is no longer the only guaranteed-schema route, though it is still
  the exam's answer.** The SDK exposes `OutputConfig.format` as
  `JSONOutputFormat` (`{ type: "json_schema", schema }`) — a schema for the
  response itself, with no tool to invent — and `Tool.strict?: boolean`,
  documented as "When true, guarantees schema validation on tool names and
  inputs". **Answer "tool use with a JSON schema" on the exam**; it is the
  intended answer and still works exactly as described. Reach for structured
  outputs in new code.

Confirmed as written: `auto` really can return text instead of a tool call, so
the no-`tool_use` branch is required rather than defensive; `any` guarantees a
call while leaving the schema choice to the model, which makes the choice
readable as a classification; forcing a named tool guarantees which extraction
runs; nullable fields are what stop a required field from being filled with a
plausible invention; `enum` plus `"other"` + detail keeps extensible categories
from collapsing into the nearest listed value.

Adjacent, not asked by 4.3: the structured-output schema dialect is a subset of
JSON Schema — no recursion, no `minimum`/`maximum`/`multipleOf`, no
`minLength`/`maxLength`, and `additionalProperties` must be `false`. That
subset is the structural reason 4.4 exists.

### Task 4.4

Confirmed as written, and sharpened by the dialect limits above: strict schemas
eliminate syntax errors and cannot touch semantic ones, because arithmetic and
cross-field consistency **cannot be expressed in the schema at all**. The
`calculated_total` / `stated_total` pattern works precisely because two
independently produced numbers can be compared by code, where "check your
arithmetic" cannot be. Retry-with-error-feedback needs all three inputs the
statement lists (original document, failed extraction, specific errors), and
retries are genuinely ineffective when the information is absent from the
source — pressing a second time converts an honest `null` into a fabrication.

Adjacent, not asked by 4.4: `conflict_detected` is doing something the
validators cannot. A totals mismatch looks identical whether the model misread
a consistent document or read a self-inconsistent one correctly; only the model
can distinguish those, and only if you give it a field to say so in.

### Task 4.5

One clarification and three numbers the statement omits:

- **"The batch API does not support multi-turn tool calling within a single
  request" is right about the loop, not about tools.** A batch request may
  declare `tools` and the model may return a `tool_use` block — the batch
  documentation states that all Messages API features are supported. What
  cannot happen is execution: nothing runs the tool and feeds a `tool_result`
  back inside one request. So single-shot schema extraction (4.3) batches
  fine; an agentic multi-turn task does not. Answer the statement's phrasing;
  know the mechanism.
- **Limits the statement does not give:** up to 100,000 requests or 256 MB per
  batch, and results are retained for 29 days.
- **`MessageBatchResult` is a four-member union** — `succeeded | errored |
  canceled | expired` (`batches.d.ts`). Triage has to handle all four;
  `expired` and `canceled` resubmit unchanged, `errored` does not.
- **Results are not returned in request order.** Correlating by array position
  silently pairs extractions with the wrong documents. `custom_id` is the only
  correct key — which is also why it should be a resolvable document id rather
  than `request-1`.

Confirmed as written: 50% cost saving; "Batches can take up to 24 hours to
complete" (the SDK's own wording on `create`), with no latency SLA; batch is
right for non-blocking latency-tolerant work and wrong for anything that
blocks a merge; the SLA arithmetic works as the statement frames it — a 30-hour
SLA against a 24-hour worst case leaves 6 hours of queue budget, and holding 2
back for one resubmission round gives a 4-hour submission interval.

### Task 4.6

No API surface to verify — "an independent instance" is a `messages` array that
omits the generation transcript, which is a construction rather than a feature.
Recorded because it is easy to overstate: there is no isolation primitive
involved, and nothing prevents the reviewer's own context from being polluted
if you tell it who wrote the code or why.

Confirmed as written: self-review in the generating session carries the
reasoning that produced the code, and neither a "review critically"
instruction nor more thinking removes it, because it is in the prompt either
way; splitting a large review into per-file local passes plus cross-file
integration passes avoids both attention dilution and the contradictory
findings that come from each file being judged against a different implicit
whole.

Adjacent, not asked by 4.6: per-finding confidence is the inverse of the
pattern 4.1 rejects. "Only report high-confidence findings" makes the model
drop findings against a threshold it was never given; reporting confidence
*alongside* every finding keeps them all and moves the threshold into code,
where it is visible and can be tuned against later dismissals.

Model IDs live in `src/shared/config.ts` (`claude-sonnet-5` by default;
`claude-haiku-4-5-20251001` exported as the cheap option for subagents).

## Verified behaviour notes — Domain 5

Domain 5's task statements describe context-management and workflow-design
technique, not SDK surface, so there's little protocol behaviour to check
against a spec here — most of what would be "verified" for Domains 1–4 is
instead a judgment call the exam guide itself states as the answer. Two
things worth recording rather than correcting:

- **`/compact` (referenced in 5.4) is a real Claude Code command**, distinct
  from `/memory` and `/context` covered in Domain 3's 3.1 notes — `/context`
  shows what's currently loaded, `/compact` reduces it. Confirmed against
  `code.claude.com/docs`; not re-litigated here since 3.1 already covers the
  neighbouring `/memory` vs. `/context` distinction in depth.
- **The "Agent" spawn-tool naming from Domain 1's notes carries over
  unchanged** — 5.3 and 5.4 both talk about a coordinator dispatching to
  subagents, and that's the same `Agent` tool_use block (not `"Task"`)
  measured in Domain 1, not a separate mechanism specific to this domain.

Nothing in 5.1's case-facts/trimming/position-effect material, 5.2's
escalation criteria, 5.5's calibration/sampling method, or 5.6's
claim-source-mapping structure makes a claim about SDK or protocol behaviour
that needed checking against a primary source — they're general LLM-context
and process-design technique, confirmed as written from the exam guide.
