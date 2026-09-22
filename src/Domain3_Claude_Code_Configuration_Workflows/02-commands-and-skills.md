# Task 3.2 — Custom slash commands and skills

**Knowledge tested:** project-scoped commands in `.claude/commands/` (shared via version
control) vs. user-scoped in `~/.claude/commands/` (personal); skills in `.claude/skills/`
with `SKILL.md` frontmatter including `context: fork`, `allowed-tools`, and
`argument-hint`; `context: fork` for running a skill in an isolated subagent so its output
doesn't pollute the main conversation; personal skill variants in `~/.claude/skills/`
under a different name so teammates are unaffected.

**Skills tested:** creating project-scoped commands for team-wide availability; using
`context: fork` to isolate verbose output (codebase analysis) or exploratory context
(brainstorming); configuring `allowed-tools` to control tool access during a skill;
using `argument-hint` for expected parameters; choosing between skills (on-demand) and
CLAUDE.md (always-loaded).

> **Two claims in the source notes need correcting.** `allowed-tools` does not
> restrict (§5), and commands and skills merged in v2.1.3 (§1). A third needs only a
> clarification: `argument-hint` cues the developer but never collects the value (§6).
> All three are marked inline and summarized at the end.

Sample files: [`examples/commands/`](./examples/commands) and
[`examples/skills/`](./examples/skills) — deliberately *not* under a real `.claude/`,
so nothing here registers as a live command in this repo.

---

## 1. Two spellings, one mechanism

> ### ⚠ Correction — commands and skills have merged
>
> The exam frames `.claude/commands/` and `.claude/skills/` as two features to
> distinguish. As of **v2.1.3** — *"Merged slash commands and skills, simplifying the
> mental model with no change in behavior"* — they are one:
>
> > Custom commands have been merged into skills. A file at `.claude/commands/deploy.md`
> > and a skill at `.claude/skills/deploy/SKILL.md` both create `/deploy` and work the
> > same way. Your existing `.claude/commands/` files keep working.
>
> The **scoping** facts the exam states are still exactly right, and scoping is what it
> actually tests. Answer the scoping questions as written.

```
  .claude/commands/deploy.md          ─┐
                                       ├──►  /deploy
  .claude/skills/deploy/SKILL.md      ─┘
```

What the skill form adds over a bare command file: a **directory** for supporting
files, frontmatter controlling **who invokes it** (you, Claude, or both), and
automatic loading when Claude judges it relevant. A command file supports the same
frontmatter as a skill except `name` and `paths`.

Subdirectories namespace the command: `.claude/commands/frontend/component.md` → `/frontend:component`.

---

## 2. Scoping

| | Commands | Skills | Shared with |
| --- | --- | --- | --- |
| **Project** | `.claude/commands/<name>.md` | `.claude/skills/<name>/SKILL.md` | the team, via version control — commit it |
| **Personal** | `~/.claude/commands/<name>.md` | `~/.claude/skills/<name>/SKILL.md` | just you, every project |

Same rule as task 3.1, same failure mode: **anything under `~` cannot reach a
teammate**, because `git clone` doesn't deliver your home directory. A command your
team needs goes in `.claude/commands/` and gets committed.

### Personal variants without disturbing the team

To customize a project skill for yourself, copy it to `~/.claude/skills/` **under a
different name**. A same-named personal skill would collide with the project one;
a distinct name gives you both.

```
.claude/skills/review/SKILL.md           # the team's, committed
~/.claude/skills/review-strict/SKILL.md  # yours, invoked as /review-strict
```

Teammates never see `review-strict` — it isn't in the repo.

---

## 3. Anatomy of a SKILL.md

```
.claude/skills/
└── analyze-deps/
    ├── SKILL.md            # required — frontmatter + instructions
    ├── reference.md        # optional supporting files
    └── scripts/check.sh
```

```markdown
---
description: Audit the dependency graph for cycles and unused packages
argument-hint: "[package-name]"
context: fork
allowed-tools: Read, Grep, Glob
---

Analyze the dependency graph for $0 and report cycles, unused packages,
and version conflicts.
```

### Frontmatter reference

| Field | Values | Does |
| --- | --- | --- |
| `name` | string | Display name. Defaults to the directory name. Not valid in a command file. |
| `description` | string | What it does and when to use it — this is what Claude routes on. Falls back to the first non-empty content line. |
| `when_to_use` | string | Extra trigger phrases, appended to `description`. |
| `argument-hint` | string | Hint shown **during autocomplete**, e.g. `[issue-number]`. See §6. |
| `arguments` | string / YAML list | Named positional args for `$name` substitution. |
| `allowed-tools` | string / YAML list | **Pre-approves** tools for the invoking turn. Does *not* restrict. See §5. |
| `disallowed-tools` | string / YAML list | **Removes** tools from the pool while active. This is the restricting field. |
| `disable-model-invocation` | boolean | `true` = only you can invoke it, via `/name`. |
| `user-invocable` | boolean | `false` = only Claude can invoke it; no `/name`, absent from the `/` menu. |
| `model` | model name or `inherit` | Model while the skill is active. |
| `effort` | `low`…`max` | Effort level while active. |
| `context` | `fork` | Run in an isolated subagent. Only this one value. See §4. |
| `agent` | subagent type | Which subagent type `context: fork` uses. |
| `background` | boolean | Only with `context: fork`. `false` waits for the result in the invoking turn. Default `true`. v2.1.218+. |
| `paths` | string / YAML list | Globs limiting automatic activation. Not valid in a command file. |
| `hooks` | YAML map | Hooks registered on invocation, kept for the rest of the session. |
| `shell` | `bash` / `powershell` | Shell for `` !`cmd` `` blocks. |
| `metadata`, `license`, `compatibility` | — | Accepted, not acted on. |

---

## 4. `context: fork`

> Add `context: fork` to your frontmatter when you want a skill to run in isolation.
> Claude Code starts a new subagent of the type set in the `agent` field and gives it
> the skill content as its prompt. **The subagent doesn't see your conversation
> history**, so the skill's instructions have to stand on their own.

```
        WITHOUT fork                          WITH context: fork
  ┌──────────────────────────┐        ┌──────────────────────────┐
  │ main conversation        │        │ main conversation        │
  │                          │        │                          │
  │  skill instructions      │        │   ─── spawns ───┐        │
  │  every file it read      │        │                 ▼        │
  │  every grep result       │        │        ┌─────────────────┴──┐
  │  every dead end          │        │        │ subagent           │
  │  ...                     │        │        │  · no history      │
  │  the answer              │        │        │  · own context     │
  └──────────────────────────┘        │        │  · all the noise   │
   all of it stays in context         │        └─────────┬──────────┘
                                      │   result only ◄──┘        │
                                      └──────────────────────────┘
```

**Use it when** the skill's *process* is verbose but its *output* is small:

- codebase analysis — hundreds of file reads, one summary
- brainstorming alternatives — exploratory context you don't want anchoring later turns
- long test or build loops

**The trade-off:** the subagent starts blind. It has no conversation history, so
anything it needs must be in the skill body or passed as an argument. A skill that
says "fix the bug we just discussed" breaks under `context: fork`.

`agent` picks the subagent type. `background: true` (the default) lets you keep
working while it runs, with the result arriving when it completes; `background: false`
waits in the invoking turn.

---

## 5. `allowed-tools` vs `disallowed-tools`

> ### ⚠ Correction — `allowed-tools` does not restrict anything
>
> The exam says to configure `allowed-tools` "to restrict tool access during skill
> execution (e.g., limiting to file write operations to prevent destructive actions)."
> The docs say the opposite, in as many words:
>
> > The `allowed-tools` field grants permission for the listed tools during the turn
> > that invokes the skill, so Claude can use them without prompting you for approval.
> > The grant clears when you send your next message […] **It does not restrict which
> > tools are available: every tool remains callable**, and your permission settings
> > still govern tools that are not listed.
>
> So `allowed-tools: Write` does not prevent destructive actions. It *removes the
> approval prompt* for writes and leaves `Bash`, `Edit` and everything else callable
> exactly as before — the opposite of the stated intent.
>
> The field that restricts is **`disallowed-tools`**: "Tools removed from Claude's
> available pool while this skill is active."

| Field | Effect | Mental model |
| --- | --- | --- |
| `allowed-tools` | Listed tools run **without an approval prompt** this turn. Everything else stays callable. | an allow-list for *prompting* |
| `disallowed-tools` | Listed tools are **removed from the pool** while the skill is active. | a gate on *availability* |

Both clear when you send your next message, even though the skill content stays in
context. Invoking the skill again re-applies them. `disallowed-tools` can't remove
`EndConversation` while any other tool remains.

### "But unlisted tools don't get auto-approved — isn't that a restriction?"

No, and the reason is worth being precise about: **`allowed-tools` only ever adds.
It never subtracts.**

"Restrict" implies a baseline of *everything runs freely* that then gets narrowed.
That baseline doesn't exist. The real baseline is your permission configuration —
*"your permission settings still govern tools that are not listed"* — and the field
layers a temporary allow on top of it for the listed tools only.

| Tool | Without the skill | With `allowed-tools: Write, Read, Glob` |
| --- | --- | --- |
| `Write` | prompts | **runs, no prompt** |
| `Glob` | prompts | **runs, no prompt** |
| `Bash` | prompts | prompts — *unchanged* |
| `Bash`, with an allow rule in settings | runs silently | runs silently — *unchanged* |

Nothing in the right-hand column is more restricted than the left. `Bash` is not
gated *by the skill*; it is gated by whatever gated it already.

Which is why "it would still prompt" is not prevention:

1. **The gate isn't new.** Omitting `Bash` doesn't create a prompt, it just declines
   to remove one.
2. **A prompt can be approved.** That's a speed bump, not a block.
3. **It may not prompt at all** — with an allow rule, in `acceptEdits` mode, or in a
   headless `-p` run, nobody is there to say no.
4. **The tool stays in Claude's pool**, so it remains something Claude reaches for.

`disallowed-tools` differs in kind, not degree: the tool leaves the available pool,
so it is never chosen.

Scope, if you want the effect to outlast one turn: allow rules in your permission
settings pre-approve for the whole session, and deny rules block across all skills
and prompts.

> **Security note.** Workspace trust does *not* gate `allowed-tools`. A project skill's
> grant applies whenever the skill is invoked, "including in a `-p` run in a folder
> you've never trusted" — so a skill checked into a repository can grant itself broad
> tool access. Review the `allowed-tools` of any skill you pull from a repo before
> running Claude Code there.

### This is the same trap as Domain 1

[Domain 1 notes](../../README.md#verified-behaviour-notes--domain-1-sdk-03278), verified
against SDK 0.3.278:

> **`allowedTools` does not gate spawning.** A coordinator whose `allowedTools` omitted
> `Task`/`Agent` still spawned subagents. `allowedTools` is an auto-approve list; it
> controls permission prompts, not availability. **`disallowedTools: ["Agent"]` does
> gate it.**

Same semantics, two surfaces — the Agent SDK's `allowedTools`/`disallowedTools` options
and a skill's `allowed-tools`/`disallowed-tools` frontmatter. **Allow-lists pre-approve;
deny-lists gate.** If a question pairs "restrict", "prevent", or "block" with an
allow-list, the allow-list is the wrong instrument.

Where the two surfaces stop matching: the Agent SDK has a third option, `tools`, which
*is* a positive availability list (`[]` disables every built-in). Skill frontmatter has
no equivalent — `disallowed-tools` is its only gate. So "use an allow-list to restrict"
is wrong for a skill unconditionally, and wrong for the SDK only if the allow-list in
question is `allowedTools`.

> **Why the exam says otherwise:** this isn't out-of-date material. Anthropic's own
> `plugin-dev` frontmatter reference still describes `allowed-tools` as
> *"Restrict or specify which tools command can use"* with the advice to *"be as
> restrictive as possible"*, and the original slash-command docs said *"List of tools
> the command can use."* The restrictive reading is baked into Anthropic's secondary
> docs; the main docs site is explicit that it's wrong.
>
> **On the exam**, a question phrased "which frontmatter field limits the tools a skill
> can use?" almost certainly wants `allowed-tools`. Know the real behaviour; expect the
> exam to want the documented-elsewhere answer.

---

## 6. Arguments

> ### Clarification — `argument-hint` cues, it doesn't collect
>
> The exam says `argument-hint` "prompts developers for required parameters when they
> invoke the skill without arguments." Read "prompts" in the ordinary sense — *cues*,
> *tells the developer what's expected* — and that is exactly right. Both the docs site
> and the `plugin-dev` reference describe it that way:
>
> > Hint shown during autocomplete indicating expected arguments. Example:
> > `[issue-number]` or `[filename] [format]`.
>
> The one thing to keep straight is that it is a *display string*, not an input
> mechanism. It renders in the `/` autocomplete menu as you type, and it never
> collects anything: invoke with no arguments and execution proceeds regardless, with
> indexed placeholders left as literal text and named placeholders expanded to an
> empty string. Nothing halts to ask you.
>
> To actually gather a missing argument, call `AskUserQuestion` from the skill body,
> or instruct the body to ask when the argument is empty.

| Placeholder | Expands to |
| --- | --- |
| `$ARGUMENTS` | everything passed. If no placeholder consumed them, appended as `ARGUMENTS: <value>` |
| `$ARGUMENTS[N]` | argument at **0-based** index N |
| `$N` | shorthand for `$ARGUMENTS[N]` — so **`$0` is the first argument**, `$1` the second |
| `$name` | named argument from the `arguments:` frontmatter list, mapped by position |

**`$N` is zero-based.** Worth committing to memory: shell and most templating languages
make `$1` the first argument, and here it is the second.

```yaml
---
name: migrate-component
description: Migrate a component from one language to another
---

Migrate the $0 component from $1 to $2.
```

`/migrate-component SearchBar JavaScript TypeScript` → "Migrate the SearchBar component
from JavaScript to TypeScript."

Escape a literal `$` before a digit with a backslash: `\$1.00`. Argument values
containing `$` are inserted literally and not re-expanded.

---

## 7. Skill, CLAUDE.md, or rule?

The exam asks skills vs. CLAUDE.md. Rules are the third option and the distinction is
the same axis — **when does it enter context?**

| | Enters context | Use for |
| --- | --- | --- |
| **CLAUDE.md** | every session, always | universal standards: build commands, conventions, architecture |
| **`.claude/rules/*.md`** | at launch, or when a `paths:` glob matches | standards that only apply to part of the tree |
| **Skill** | on invocation — by you with `/name`, or by Claude when the description matches | a repeatable *procedure*: multi-step workflows, task-specific playbooks |

The docs' own rule of thumb: if an entry is a multi-step procedure, or only matters for
one part of the codebase, it does **not** belong in CLAUDE.md. A skill costs nothing
until invoked; a CLAUDE.md line costs tokens on every turn forever.

```
 Is it a multi-step procedure?  ──yes──►  skill
              │no
 Does it apply to the whole repo? ──no──►  .claude/rules/ with paths:
              │yes
           CLAUDE.md
```

---

## Corrections to the source notes

Verified against [code.claude.com/docs/en/skills](https://code.claude.com/docs/en/skills),
[/slash-commands](https://code.claude.com/docs/en/slash-commands), and the
`plugin-dev` frontmatter reference in `anthropics/claude-code`.

1. **`allowed-tools` does not restrict tool access** — it pre-approves listed tools for
   one turn and leaves every other tool callable. `disallowed-tools` is the restricting
   field. Identical to the Domain 1 `allowedTools` / `disallowedTools` finding. Note
   this one is a *live inconsistency in Anthropic's own docs*, not stale exam material.
2. **Commands merged into skills in v2.1.3** — `.claude/commands/x.md` and
   `.claude/skills/x/SKILL.md` both produce `/x`. The scoping facts the exam states
   remain correct.

Clarified rather than corrected:

- **`argument-hint`** — the exam's "prompts developers for required parameters" is
  accurate with "prompts" read as *cues*. It is a display string in the `/`
  autocomplete menu. It does not *collect* the argument: invoking without one
  proceeds anyway, leaving indexed placeholders literal and named ones empty.

Confirmed as written: `argument-hint` as the field that tells a developer which
arguments a skill expects; project vs. user scoping for both commands and skills;
`context: fork` isolating into a subagent that cannot see conversation history;
personal variants under `~/.claude/skills/` with a different name; skills as
on-demand vs. CLAUDE.md as always-loaded.

Adjacent, not asked: `$N` is **zero-based**, so `$0` is the first argument.
