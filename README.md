# Claude Certified Architect — Foundations examples

Runnable, heavily annotated TypeScript covering the exam's task statements.
One file per task statement, each independently runnable, each labeled with
the "Knowledge tested" / "Skills tested" notes from the exam guide. Claims about
SDK and protocol behaviour are verified against the installed SDK and the
published specs, and the corrections are recorded below.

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

npm run typecheck
```

`[API key]` marks the examples that call the Messages API; they print a skip
notice instead of failing when `ANTHROPIC_API_KEY` is unset. The rest
demonstrate deterministic, offline-checkable behaviour (hook decisions,
prompt construction, the resume-vs-fresh heuristic) and always run.

Every module also exports its building blocks, so pieces can be imported
from a scratch file and run with `npx tsx <file>` — importing never fires
an API call, since each `main()` sits behind an entrypoint guard.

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

### Shared

`src/shared/`

| File | What it provides |
| --- | --- |
| `config.ts` | Client + model IDs — a single edit switches every example in every domain |
| `run.ts` | `runIfMain` entrypoint guard and the API-key skip helper |

Two SDKs are used side by side: `@anthropic-ai/sdk` (raw Messages API, needs
`ANTHROPIC_API_KEY`) for the hand-rolled loop, coordinator and decomposition
examples, and `@anthropic-ai/claude-agent-sdk` (`query()`, hooks,
`resume`/`forkSession`) for 1.3/1.5/1.7, which runs on your existing Claude
Code login with no API key.

## Verified behaviour notes — Domain 1 (SDK 0.3.278)

Measured against the live stream and against `sdk.d.ts`, not assumed:

- The spawn tool arrives as a `tool_use` block named **`"Agent"`**, not `"Task"`.
- **`allowedTools` does not gate spawning.** A coordinator whose `allowedTools`
  omitted `Task`/`Agent` still spawned subagents. `allowedTools` is an
  auto-approve list; it controls permission prompts, not availability.
- **`disallowedTools: ["Agent"]` does gate it** — the tool leaves the model's
  context and the coordinator cannot delegate at all.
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
  the `HookInput` union has ~30 members and no common `tool_name`; and the
  PostToolUse rewrite field is **`updatedToolOutput`**, not
  `updatedToolResponse`.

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

Model IDs live in `src/shared/config.ts` (`claude-sonnet-5` by default;
`claude-haiku-4-5-20251001` exported as the cheap option for subagents).
