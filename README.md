# Claude Certified Architect — Foundations examples

Runnable, heavily annotated TypeScript covering the exam's task statements.
One file per task statement, each independently runnable, each labeled with
the "Knowledge tested" / "Skills tested" notes from the exam guide.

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
| `config.ts` | — | Client + model IDs (single edit switches every example) |
| `tools.ts` | — | Mock `web_search` + executor; swap the bodies for real ones |
| `run.ts` | — | Entrypoint guard and API-key skip helper |
| `index.ts` | — | Re-exports everything |

Two SDKs are used side by side: `@anthropic-ai/sdk` (raw Messages API, needs
`ANTHROPIC_API_KEY`) for the hand-rolled loop, coordinator and decomposition
examples, and `@anthropic-ai/claude-agent-sdk` (`query()`, hooks,
`resume`/`forkSession`) for 1.3/1.5/1.7, which runs on your existing Claude
Code login with no API key.

## Verified behaviour notes (SDK 0.3.278)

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

Model IDs live in `config.ts` (`claude-sonnet-5` by default;
`claude-haiku-4-5-20251001` exported as the cheap option for subagents).
