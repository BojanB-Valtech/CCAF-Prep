# Claude Certified Architect — Foundations examples

Runnable TypeScript for Task Statements 1.1 (agentic loop) and 1.2 (coordinator/subagent orchestration).

## Setup

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY
```

## Run

```bash
# Client SDK — needs ANTHROPIC_API_KEY
npm run loop          # 1.1 — agentic loop driven by stop_reason
npm run coordinator   # 1.2 — hub-and-spoke coordinator

# Agent SDK — runs on your existing Claude Code login, no API key
npm run subagents     # 1.3 — Agent/Task tool spawning, parallel dispatch
npm run context       # 1.3 — explicit context passing with attribution
npm run fork          # 1.3 — divergent branches off a shared baseline

npm run typecheck
```

## Layout

| File | What it demonstrates |
| --- | --- |
| `src/agentic-loop.ts` | Loop control via `stop_reason` only; parallel `tool_use` blocks; tool errors returned as `is_error` results |
| `src/structured.ts` | Forcing JSON with `tool_choice` instead of parsing free text |
| `src/coordinator.ts` | select → partition → parallel dispatch → synthesize → gap-check → re-delegate |
| `src/tools.ts` | Mock `web_search` + `calculator`; swap the executor bodies for real ones |
| `src/agent-sdk/agents.ts` | `AgentDefinition`: description as routing signal, system prompt, tool restriction |
| `src/agent-sdk/findings.ts` | Structured findings — claim / evidence / provenance kept in separate fields |
| `src/agent-sdk/coordinator.ts` | Spawning via the `Agent` tool; `allowedTools` vs `disallowedTools`; observing dispatch |
| `src/agent-sdk/fork.ts` | `resume` + `forkSession` to branch without contaminating the baseline |
| `src/examples/` | Entrypoints |

## Verified behaviour notes (SDK 0.3.278)

Measured against the live stream, not assumed:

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

Model IDs live in `src/config.ts` (`claude-sonnet-5` by default; `claude-haiku-4-5-20251001` for cheap subagents).
