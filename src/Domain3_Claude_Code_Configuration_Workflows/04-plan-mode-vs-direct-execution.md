# Task 3.4 — Plan mode vs. direct execution

**Knowledge tested:** plan mode for complex tasks — large-scale changes, multiple valid
approaches, architectural decisions, multi-file modifications; direct execution for
simple well-scoped changes; plan mode enabling safe exploration and design before
committing, preventing costly rework; the Explore subagent for isolating verbose
discovery output and returning summaries.

**Skills tested:** selecting plan mode for architectural work (microservice
restructuring, a migration touching 45+ files, choosing between integration
approaches); selecting direct execution for well-understood changes (a single-file fix
with a clear stack trace, adding a validation conditional); using Explore to prevent
context exhaustion during multi-phase tasks; combining plan mode for investigation with
direct execution for implementation.

> **One correction.** Plan mode is not strictly read-only (§1). Also worth knowing
> before you rely on Explore: it and Plan **skip your CLAUDE.md files** (§4), so none
> of the conventions from 3.1 and 3.3 reach them.

---

## 1. What plan mode actually does

> Plan mode tells Claude to research and propose changes without making them. Claude
> reads files, runs shell commands to explore, and writes a plan, but does not edit
> your source.

It is a **permission mode**, one of six. That framing is the useful one: plan mode is
not a separate feature, it is a setting on what runs without asking.

| Mode | What runs without asking |
| --- | --- |
| `default` (Manual) | reads only |
| `acceptEdits` | reads, file edits, common filesystem commands |
| **`plan`** | **reads, plus classifier-approved commands when auto mode is available** |
| `auto` | everything, with background safety checks |
| `dontAsk` | reads and pre-approved tools; anything that would prompt is denied |
| `bypassPermissions` | everything |

> ### ⚠ Correction — plan mode is not "read-only"
>
> It is natural to read "safe codebase exploration" as *nothing can happen*. Two things
> qualify that:
>
> 1. **Plan mode runs shell commands.** Claude "runs shell commands to explore". When
>    auto mode is available and `useAutoModeDuringPlan` is on — the default — the
>    **classifier** approves those commands instead of prompting you. Otherwise,
>    commands outside the built-in read-only set prompt for approval. Either way,
>    commands execute during planning.
> 2. **Edits are not universally blocked.** The docs hedge precisely: *"Except in
>    interactive terminal sessions with bypass permissions available, edits stay
>    blocked until you approve the plan."* In a session started with bypass permissions
>    in the mode cycle, plan mode does not hold edits back, and writes to protected
>    paths can be auto-approved.
>
> What plan mode reliably gives you in an ordinary session is **no source edits until
> you approve a plan**. That is the exam's point and it is true. Just don't carry away
> "plan mode is a sandbox" — it isn't one. For a real guarantee use
> [sandboxing](https://code.claude.com/docs/en/sandboxing) or deny rules, which apply
> in every mode.

---

## 2. Entering and leaving

| Action | How |
| --- | --- |
| Enter, for the session | `Shift+Tab` to cycle — `default` → `acceptEdits` → `plan` |
| Enter, for one prompt | prefix it with `/plan` |
| Enter, at launch | `claude --permission-mode plan` |
| Enter, by default for a project | `"defaultMode": "plan"` in `.claude/settings.json` |
| Leave without approving | `Shift+Tab` again |
| Edit the plan before approving | `Ctrl+G` — opens it in your editor |

The status bar shows `⏸ plan mode on`.

### Approving

Claude presents the plan and asks how to proceed:

- **Yes, and use auto mode** — approve, then run with the classifier reviewing actions.
- **Yes, manually approve edits** — approve, then review each edit yourself.
- **No, keep planning** — stay in plan mode and say what to change.

> Approving a plan exits plan mode and switches the session to the permission mode
> each approve option describes, so Claude starts editing.

That sentence is the whole of the exam's "combine plan mode for investigation with
direct execution for implementation" — it isn't a workflow you assemble, it's the
built-in transition. §5.

---

## 3. Choosing

The exam's criteria, as a single question: **is there more than one reasonable way to
do this?** If yes, the cost of deciding wrong exceeds the cost of planning. If no,
planning is ceremony.

```
 Is the approach already obvious?
        │
       yes ──►  Is the blast radius one file / one function?
        │              │
        │             yes ──────────────►  DIRECT EXECUTION
        │              │
        │             no ───────────────►  direct, but review the diff
        no
        │
 ┌──────┴───────────────────────────────┐
 │ · multiple valid approaches          │
 │ · architectural implications         │
 │ · many files                          │  ──►  PLAN MODE
 │ · unfamiliar area of the codebase    │
 │ · infrastructure or dependency shift │
 └──────────────────────────────────────┘
```

| | Plan mode | Direct execution |
| --- | --- | --- |
| Scope | many files, cross-cutting | one file, one function |
| Approach | several defensible options | one obvious way |
| Knowledge | you're exploring | you already know the fix |
| Failure cost | rework, wasted implementation | re-edit a few lines |
| Exam examples | microservice restructuring; a library migration touching 45+ files; choosing between integration approaches with different infrastructure requirements | a single-file bug fix with a clear stack trace; adding a date-validation conditional |

The asymmetry is the argument. Planning a one-line fix wastes a few minutes. Executing
a 45-file migration down the wrong path wastes the migration — and you often can't tell
it was wrong until it's mostly done. **Plan when the work is expensive to undo, not
when it's large.**

A useful secondary signal: if you'd want a colleague to review the approach before you
started, that's plan mode. If you'd only want them to review the diff, that's direct.

---

## 4. The read-only researchers: Explore and Plan

Explore is the one the exam names, and the mechanism it describes — isolating verbose
discovery so only a summary returns — is exactly right. It has a sibling worth knowing,
because **plan mode delegates to `Plan`, not to Explore**:

| | Explore | Plan |
| --- | --- | --- |
| Purpose | "file discovery, code search, codebase exploration" | "codebase research for planning" |
| Tools | read-only; **Write and Edit are denied** | read-only; **Write and Edit are denied** |
| Model | inherits from the conversation, **capped at Opus** on the Claude API | inherits from the conversation |
| Invoked | when Claude needs to search or understand code without changing it | by plan mode, to research before presenting a plan |

> When you're in plan mode and Claude needs to understand your codebase, it delegates
> research to the **Plan** subagent so that exploration output stays in a separate
> context window while the main conversation remains read-only.

The Opus cap is on Explore only — "so Explore never runs on a more expensive model than
the one you already chose for the session". Both are among several built-ins; the
others (`general-purpose`, `claude`, `statusline-setup`, `claude-code-guide`) are not
read-only and aren't part of this task statement.

### Why delegate at all

> One of the most effective uses for subagents is isolating operations that produce
> large amounts of output. […] By delegating these to a subagent, the verbose output
> stays in the subagent's context while only the relevant summary returns to your main
> conversation.

```
   WITHOUT delegation                    WITH Explore
  ┌────────────────────────┐        ┌────────────────────────┐
  │ main conversation      │        │ main conversation      │
  │  47 file reads         │        │   ─── delegates ──┐    │
  │  12 grep sweeps        │        │                   ▼    │
  │  3 wrong directions    │        │        ┌───────────────┴──┐
  │  ...                   │        │        │ Explore          │
  │  the 5 relevant files  │        │        │  47 reads        │
  └────────────────────────┘        │        │  12 greps        │
   context spent on the search      │        │  3 wrong turns   │
                                    │        └────────┬─────────┘
                                    │   summary ◄─────┘         │
                                    └────────────────────────────┘
```

Claude specifies a **thoroughness level** when invoking Explore: `quick` for targeted
lookups, `medium` for balanced exploration, `very thorough` for comprehensive analysis.

### The catch worth knowing

> **Explore and Plan skip your CLAUDE.md files** and the git status snapshot to keep
> research fast and inexpensive.

Everything in tasks 3.1 and 3.3 — your scope hierarchy, your `.claude/rules/`, your
conventions — **does not reach these two agents.** A rule saying "we use Vitest, never
Jest" won't stop Explore reporting the Jest config as authoritative, because it never
read the rule.

The docs' fix: *"For Explore or Plan, restate the instruction in your delegating
prompt."* Custom subagents are different — they load CLAUDE.md the same way the main
conversation does, unless the definition sets `omitClaudeMd`.

---

## 5. Combining the two

The exam's final skill — plan for investigation, execute directly — is the product's
default path, not something you assemble:

```
  Shift+Tab ──► ⏸ plan mode
                    │
                    │  Claude delegates research to the Plan subagent
                    │  (separate context, read-only, no CLAUDE.md)
                    ▼
              plan presented
                    │
        ┌───────────┼────────────────┐
        │           │                │
  Ctrl+G to    "No, keep      "Yes, manually
  edit it       planning"      approve edits"
        │           │                │
        └───────────┘                ▼
                            plan mode exits, session
                            switches permission mode,
                            Claude implements
```

Two details worth carrying:

- The plan is **editable before you accept it** (`Ctrl+G`). Correcting a plan is much
  cheaper than correcting an implementation — this is where the rework saving actually
  comes from.
- With `showClearContextOnPlanAccept` enabled, you get an extra option that approves
  the plan **and clears the planning context**, so implementation starts on a clean
  window carrying only the plan. Useful exactly in the 45-file-migration case, where
  investigation was expensive.

Accepting a plan also names the session after it, unless you named it already.

---

## Corrections to the source notes

Verified against `code.claude.com/docs/en/permission-modes` and `/sub-agents`.

1. **Plan mode is not strictly read-only.** It runs shell commands during planning —
   classifier-approved when auto mode is available, otherwise prompting for anything
   outside the read-only set — and edits stay blocked *"except in interactive terminal
   sessions with bypass permissions available"*. The reliable guarantee is "no source
   edits before you approve a plan", not "nothing can happen". For a hard guarantee,
   use sandboxing or deny rules.
Confirmed as written: plan mode for large-scale, multi-approach, architectural and
multi-file work; direct execution for simple well-scoped changes; plan mode preventing
costly rework; and Explore isolating verbose discovery so only a summary returns to the
main conversation — "read-only tools; Write and Edit are denied", purpose "file
discovery, code search, codebase exploration".

Worth adding rather than correcting: plan mode's own researcher is the **Plan**
subagent, a second read-only built-in with the same tool restrictions and the purpose
"codebase research for planning".

Adjacent, not asked by 3.4, and the most practically important thing here: **Explore
and Plan skip your CLAUDE.md files and the git status snapshot.** Conventions from
tasks 3.1 and 3.3 do not reach them — restate anything critical in the delegating
prompt. Custom subagents *do* load CLAUDE.md unless they set `omitClaudeMd`.

Also adjacent: Explore's model is capped at Opus on the Claude API so research never
costs more than the session model; Claude picks a thoroughness level of `quick`,
`medium`, or `very thorough`; `Ctrl+G` edits a plan before acceptance; and
`showClearContextOnPlanAccept` adds an approve-and-clear-context option.
