# Task 3.1 — CLAUDE.md hierarchy, scoping, and modular organization

**Knowledge tested:** the configuration hierarchy — user-level (`~/.claude/CLAUDE.md`),
project-level (`./CLAUDE.md` or `./.claude/CLAUDE.md`), directory-level (subdirectory
`CLAUDE.md`); that user-level instructions are **not** shared with teammates through
version control; the `@import` syntax for keeping CLAUDE.md modular; `.claude/rules/`
as an alternative to one monolithic file.

**Skills tested:** diagnosing hierarchy problems (a new teammate not receiving
instructions that live in someone's user-level config); using `@import` to pull the
standards files each package actually needs; splitting a large CLAUDE.md into topic
files under `.claude/rules/`; using `/memory` to see which memory files are loaded
when behaviour differs between sessions.

Sample config files referenced below live in [`examples/`](./examples) — a plain
directory, deliberately **not** a real `.claude/`, so they don't load into sessions
working on this repo.

---

## 1. The scopes

Four scopes, listed broadest to narrowest. This is also **load order**, so the most
specific instruction is the last thing Claude reads.

```
  ┌──────────────────────────────────────────────────────────────┐
  │ MANAGED POLICY        deployed by IT — cannot be excluded     │
  │   macOS    /Library/Application Support/ClaudeCode/CLAUDE.md  │
  │   Linux    /etc/claude-code/CLAUDE.md                         │
  │   Windows  C:\Program Files\ClaudeCode\CLAUDE.md              │
  ├──────────────────────────────────────────────────────────────┤
  │ USER                  ~/.claude/CLAUDE.md                     │
  │                       you, every project · NOT in any repo    │
  ├──────────────────────────────────────────────────────────────┤
  │ PROJECT               ./CLAUDE.md  or  ./.claude/CLAUDE.md    │
  │                       the team, via version control           │
  ├──────────────────────────────────────────────────────────────┤
  │ LOCAL                 ./CLAUDE.local.md                       │
  │                       you, this project · gitignored          │
  └──────────────────────────────────────────────────────────────┘
            ▼  loaded at launch, all of the above
  ┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄
  │ SUBDIRECTORY          packages/api/CLAUDE.md                  │
  │                       loaded ON DEMAND, when Claude reads a   │
  │                       file in that directory                  │
  └──────────────────────────────────────────────────────────────┘
```

The table as the docs give it:

| Scope | Location | Purpose | Use case examples | Shared with |
| --- | --- | --- | --- | --- |
| **Managed policy** | • macOS: `/Library/Application Support/ClaudeCode/CLAUDE.md`<br>• Linux and WSL: `/etc/claude-code/CLAUDE.md`<br>• Windows: `C:\Program Files\ClaudeCode\CLAUDE.md` | Organization-wide instructions managed by IT/DevOps | Company coding standards, security policies, compliance requirements | All users in organization |
| **User instructions** | `~/.claude/CLAUDE.md` | Personal preferences for all projects | Code styling preferences, personal tooling shortcuts | Just you (all projects) |
| **Project instructions** | `./CLAUDE.md` or `./.claude/CLAUDE.md`. See [AGENTS.md](#adjacent-not-asked-by-31) for when `./AGENTS.md` loads instead of or alongside them | Team-shared instructions for the project | Project architecture, coding standards, common workflows | Team members via source control |
| **Local instructions** | `./CLAUDE.local.md` | Personal project-specific preferences; add to `.gitignore` | Your sandbox URLs, preferred test data | Just you (current project) |

Managed policy is the only one `claudeMdExcludes` cannot skip.

### Load timing

All four rows above load **at launch**. A fifth kind of file does not:

| | Location | Shared with | Loads |
| --- | --- | --- | --- |
| **Subdirectory** | `<pkg>/CLAUDE.md`, `<pkg>/.claude/CLAUDE.md`, `<pkg>/CLAUDE.local.md` | the team, via source control | **on demand** — when Claude reads a file in that directory |

> **Subdirectory is not a fifth scope.** It's the same project (or local) scope with
> different load *timing*. That timing is the whole point — see §5. Note the trigger
> is the **Read tool**, not writing or creating a file there.

---

## 2. "Hierarchy" does not mean override

This is the single most correctable intuition in 3.1. Every discovered file is
**concatenated** into context, ordered from the filesystem root down to the working
directory. Within each directory, `CLAUDE.local.md` is appended after `CLAUDE.md`.

Running Claude in `/repo/packages/api`:

```
/repo/CLAUDE.md                      ①  ─┐
/repo/CLAUDE.local.md                ②   │  root → cwd
/repo/packages/CLAUDE.md             ③   │
/repo/packages/api/CLAUDE.md         ④  ─┘  read last
─────────────────────────────────────────────────────────────
/repo/packages/web/CLAUDE.md         ✗  below cwd, not read yet
```

Sibling packages cost nothing until Claude opens a file in them.

Nothing here shadows anything. If ① says "use tabs" and ④ says "use spaces", **both
are in context** and Claude may follow either. There is no precedence rule to appeal
to — the fix is to delete the contradiction.

Everything above loads whether or not the files agree, which is why
`claudeMdExcludes` exists for monorepos where another team's ancestor CLAUDE.md keeps
getting picked up:

```json
// .claude/settings.local.json — arrays merge across settings layers
{ "claudeMdExcludes": ["**/monorepo/other-team/.claude/rules/**"] }
```

### Precedence: three systems, and `~` is last in all of them

Some practice material claims user-level config has the *highest* priority, then
project, then project-local. That is backwards. Three different systems are in play
and only two of them have precedence at all:

| System | Precedence, highest → lowest |
| --- | --- |
| **Settings** `settings.json` | managed → `--settings` → `.claude/settings.local.json` → `.claude/settings.json` → `~/.claude/settings.json` |
| **MCP servers** | managed → local → project → user → plugin → claude.ai connectors |
| **CLAUDE.md memory** | none — concatenated, nothing overrides anything |

```
   SETTINGS + MCP                        CLAUDE.md MEMORY
   ───────────────────────────           ───────────────────────────
   managed            ▲ highest          managed        ┐
   (--settings)       │                  user           │  all concatenated,
   local              │                  project        │  root → cwd,
   project            │                  local          │  no winner
   user               ▼ lowest           subdirectory   ┘
```

The docs are explicit: *"the closer scope overrides the broader one in the order
local, then project, then user."* For MCP, *"the entire server entry from that
source is used; fields are not merged across scopes."*

**Where the confusion comes from:** the memory scope table in §1 is ordered
"broadest to most specific", which puts user *before* project. That is **load
order**, not priority — and for memory, load order runs the opposite way to
specificity anyway, since the last file read is the most specific one. Misread the
table as a ranking and you land exactly on the wrong answer.

The one true statement about high-priority config living outside the repo is
**managed policy**, which is IT-deployed, not your home directory.

---

## 3. Diagnosing "it works for me"

The exam scenario: an instruction is obeyed for the person who wrote it and ignored
for everyone else. The tell is always the same — **the file is not in the repository,
so `git clone` cannot deliver it.**

```
        Does every teammate need this instruction?
                    │
        ┌───────────┴───────────┐
       NO                      YES
        │                       │
  ~/.claude/CLAUDE.md     Is it specific to one package?
  (correct — personal)          │
                    ┌───────────┴───────────┐
                   NO                      YES
                    │                       │
              ./CLAUDE.md           packages/<pkg>/CLAUDE.md
              (commit it)           (commit it — loads on demand)
```

Three placements that never travel with the repo:

- `~/.claude/CLAUDE.md` — your home directory
- `./CLAUDE.local.md` — gitignored by design
- the managed policy path — outside any checkout

A personal preference in a personal file is **correct, not a bug**. "Prefer vim
keybindings" belongs in `~/.claude/CLAUDE.md`. "Run `npm run typecheck` before
committing" does not.

---

## 4. `@import`

```markdown
See @README.md for the overview and @docs/testing-standards.md for tests.
Shared across worktrees: @~/.claude/my-project-instructions.md

To mention a path without importing it, wrap it in backticks: `@package.json`
```

| Rule | Detail |
| --- | --- |
| Paths | relative or absolute; relative resolves against the **importing file**, not the cwd |
| Recursion | imported files may import others, to a maximum of **four hops** |
| Code | parsing skips code spans and fenced blocks — `` `@README` `` stays literal |
| External | a path resolving outside the working directory prompts for approval **once per project** |

```
CLAUDE.md                          depth 0
├── docs/a.md                      depth 1  ✓
│   └── docs/a1.md                 depth 2  ✓
│       └── docs/a2.md             depth 3  ✓
│           └── docs/a3.md         depth 4  ✓
│               └── docs/a4.md     depth 5  ✗  beyond the 4-hop limit
└── docs/b.md                      depth 1  ✓
```

### `@import` does not save context

Imported files are **expanded at launch**. A 400-line CLAUDE.md split into four
imports is still 400 lines in the context window. The docs state this directly:
splitting into imports "helps organization but doesn't reduce context."

The exam's per-package-`@import` skill is still real and worth knowing — but the
saving comes from the package CLAUDE.md sitting in a **subdirectory** (§5), not from
the import:

```
packages/api/CLAUDE.md          ← lazy: loads only when Claude opens a file here
  @../../standards/rest.md      ← expands when the above loads
  @../../standards/postgres.md
```

---

## 5. What actually reduces the launch payload

Two mechanisms, both lazy:

1. **Subdirectory `CLAUDE.md`** — loads when Claude reads a file in that directory.
2. **Path-scoped rules** — `.claude/rules/*.md` with a `paths:` glob in frontmatter.

### `.claude/rules/`

```
your-project/
├── .claude/
│   ├── CLAUDE.md              # main project instructions
│   └── rules/
│       ├── code-style.md      # no paths: → loads at launch
│       ├── testing.md         # paths: → loads on match
│       ├── api-conventions.md
│       └── backend/           # discovered recursively
│           └── migrations.md
└── src/
```

All `.md` files are discovered **recursively**. A rule with no `paths:` frontmatter
loads at launch with the same priority as `.claude/CLAUDE.md`. A rule with `paths:`
loads only when Claude reads a matching file.

```markdown
---
paths:
  - "src/api/**/*.ts"
---

# API conventions
- Every endpoint validates its input.
- Use the standard error envelope.
```

| Pattern | Matches |
| --- | --- |
| `**/*.ts` | all TypeScript files, any directory |
| `src/**/*` | everything under `src/` |
| `*.md` | markdown in the project root only |
| `src/**/*.{ts,tsx}` | brace expansion — two patterns |

`~/.claude/rules/` is the user-level equivalent, applying to every project on your
machine. It loads before project rules; neither overrides the other.

### Splitting a monolith

A 640-line root CLAUDE.md, sorted by what it actually applies to:

```
BEFORE                             AFTER
────────────────────────────       ──────────────────────────────────────────
CLAUDE.md               640        CLAUDE.md                             75
  Project overview       40          Project overview                    40
  Build & test cmds      35          Build & test commands               35
  Testing               180        .claude/rules/testing.md             180  ← paths:
  API conventions       210        .claude/rules/api-conventions.md     210  ← paths:
  Deployment            175        .claude/rules/deployment.md          175  ← paths:
────────────────────────────       ──────────────────────────────────────────
launch payload:         640        launch payload:                       75
```

Sample files: [`examples/rules/`](./examples/rules).

Two numbers to memorize: the docs **target under 200 lines** per CLAUDE.md, and a
file over **4 MiB** is skipped entirely.

---

## 6. Verifying what loaded

| Command | What it answers | Caveat |
| --- | --- | --- |
| `/memory` | Lists memory file **locations** across user and project scope; toggles auto memory; opens the one you pick in `$EDITOR` | An interactive picker, not a report. It lists locations *including files that don't exist yet* (selecting one creates it), so an entry is not proof anything loaded |
| `/context` | Shows what **actually loaded** into this session, under "Memory files" | — |
| `InstructionsLoaded` hook | Logs which CLAUDE.md and rules files loaded, when, and why | The right tool for debugging path-scoped rules |

The exam bullet says "use `/memory` to verify which memory files are loaded" — give
`/memory` as the answer. Both commands are about memory files; the difference is
**locations vs. loaded-in-this-session**, and the docs point at `/context` for the
second.

Run in this repo, `/memory` opened `./CLAUDE.md` in the editor, while `/context`
reported:

```
Memory files · 2 files · 2.6k tokens
  Project  /Users/.../claude-cert/CLAUDE.md          2.5k
  AutoMem  .../memory/MEMORY.md                        63
```

The useful part is what is *missing*: no `~/.claude/CLAUDE.md` (none exists) and no
subdirectory file (nothing under `examples/` had been read). `/memory` would still
have offered the user-level path as a location to open. That gap is the whole
diagnostic value of `/context`.

### "It behaves differently between sessions"

Ordered by how often each turns out to be the cause:

1. A subdirectory CLAUDE.md or path-scoped rule loaded in one session and not the
   other — Claude only read files in that subtree in one of them.
2. The instruction was given in chat and never written down, so it vanished at
   `/compact`. Project-root CLAUDE.md is re-read from disk after compaction; a chat
   message is not.
3. Two files in context contradict each other, and nothing decides between them.
4. The instruction lives in `~/.claude/CLAUDE.md` — your sessions only.
5. `claudeMdExcludes` in some settings layer is skipping the file. Arrays merge
   across layers, so check all of them.

---

## Corrections to the source notes

Verified against [code.claude.com/docs/en/memory](https://code.claude.com/docs/en/memory).

1. **Four scopes, not three.** Managed policy sits above user-level and cannot be
   excluded; `CLAUDE.local.md` sits below project-level. Subdirectory files are a
   load-timing distinction, not a separate scope.
2. **"Hierarchy" is concatenation, not override.** Root → cwd, `CLAUDE.local.md`
   after `CLAUDE.md` at each level. Nothing shadows anything.
3. **`@import` does not reduce context.** Imports expand at launch. Lazy loading
   (subdirectory files, `paths:` rules) is what reduces the launch payload.
4. **`/memory` lists locations; `/context` shows what loaded.**

Confirmed as written: user-level `~/.claude/CLAUDE.md` is not shared through version
control; `@path` takes relative or absolute paths, recurses four hops, and skips code
spans; `.claude/rules/` works as described.

## Adjacent, not asked by 3.1

A repository's `AGENTS.md` can stand in for CLAUDE.md. By default Claude reads it
**only** when there is no `CLAUDE.md` or `CLAUDE.local.md` in the working directory or
above it. `~/.claude/CLAUDE.md`, the managed file, and `.claude/rules/` do not count
for that check. Change the behaviour with **Project instructions** in `/config`:
`claude-md-or-agents-md` (default), `claude-md-and-agents-md`, `claude-md`,
`managed-only`.
