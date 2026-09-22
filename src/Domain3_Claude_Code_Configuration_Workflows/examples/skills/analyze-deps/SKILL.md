---
description: Audit the dependency graph for cycles, unused packages, and version conflicts
argument-hint: "[package-name]"
context: fork
agent: Explore
background: true
disallowed-tools: Write, Edit, Bash
---

Analyze the dependency graph for $0.

Report, and nothing else:

1. Import cycles, as a path list.
2. Packages in package.json that nothing imports.
3. Version conflicts across workspaces.

Keep the report under 40 lines. Do not fix anything.

---

Why this skill is shaped this way:

`context: fork` — the work is hundreds of file reads producing a 40-line
answer. Forked, only the answer returns to the main conversation. The cost is
that this subagent CANNOT see the conversation, so every instruction it needs
is written above; "$0" carries the only variable input.

`agent: Explore` — a read-only search agent, which matches the task.

`disallowed-tools` — this is what actually makes the skill non-destructive.
It removes Write, Edit and Bash from the pool. Listing read tools under
`allowed-tools` instead would only have skipped their approval prompts and
left Write callable.
