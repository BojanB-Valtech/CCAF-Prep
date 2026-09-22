# Task 3.3 — Path-specific rules for conditional convention loading

**Knowledge tested:** `.claude/rules/` files with YAML frontmatter `paths` fields
containing glob patterns for conditional activation; how path-scoped rules load only
when working with matching files, reducing irrelevant context and token usage; the
advantage of glob-pattern rules over directory-level CLAUDE.md files for conventions
that span multiple directories (e.g. test files spread throughout a codebase).

**Skills tested:** creating `.claude/rules/` files with `paths` scoping (e.g.
`paths: ["terraform/**/*"]`); using globs to apply conventions by file *type*
regardless of directory (e.g. `**/*.test.tsx`); choosing path-specific rules over
subdirectory CLAUDE.md when conventions apply to files spread across the codebase.

> **One correction.** The trigger is **reading** a matching file, not editing it (§2).
>
> §5 of [3.1](./01-claude-md-hierarchy.md) introduces `.claude/rules/` as one option
> for splitting a monolith. This file is about the `paths` field specifically: when it
> fires, how the globs behave, and when it beats a subdirectory CLAUDE.md.

Sample rules: [`examples/rules/`](./examples/rules).

---

## 1. The mechanism

A rule is a markdown file under `.claude/rules/`. Add a `paths` list in YAML
frontmatter and it becomes conditional:

```markdown
---
paths:
  - "terraform/**/*"
---

# Terraform conventions

- Never `-auto-approve`. Plans are reviewed by a second person.
- Every resource carries the standard tag block.
- State lives in the remote backend; no local state files.
```

| Frontmatter | Loads |
| --- | --- |
| no `paths` field | **at launch**, unconditionally, same priority as `.claude/CLAUDE.md` |
| `paths: [...]` | **only when Claude works with a matching file** |

All `.md` files under `.claude/rules/` are discovered **recursively**, so
`rules/backend/migrations.md` works. `~/.claude/rules/` is the user-level equivalent,
applying to every project on your machine; it loads before project rules, and neither
overrides the other.

---

## 2. When the rule actually fires

> ### ⚠ Correction — the trigger is reading, not editing
>
> The source notes say path-scoped rules "load only when **editing** matching files."
> The docs say:
>
> > Path-scoped rules trigger when Claude **reads** files matching the pattern, not on
> > every tool use.
>
> In practice the two usually coincide, because the `Edit` tool requires the file to
> have been Read earlier in the session. But they come apart in the case that matters
> most for a convention rule: **creating a new file.** Claude writing
> `terraform/vpc.tf` from scratch never reads it, so a rule scoped to
> `terraform/**/*` may not be in context for the very file it was written to govern.
> The docs are explicit about the parallel case for subdirectory CLAUDE.md — they load
> "when Claude reads a file in that directory with the Read tool, not at launch and
> **not when writing or creating files there**."
>
> **Practical consequence:** if a convention must hold for files that get *created*,
> don't rely on a path-scoped rule alone. Either keep a one-line pointer in CLAUDE.md
> ("Terraform conventions are in `.claude/rules/terraform.md` — read it before
> creating `.tf` files"), or have the workflow read a sibling file first.
>
> On the exam, "loads when you work with matching files" is the intended answer.

```
  session start
       │
       ├── CLAUDE.md                    ─┐
       ├── .claude/rules/code-style.md   │  in context immediately
       └── (no paths: field)            ─┘
       │
       │   ... Claude reads terraform/main.tf
       ▼
       └── .claude/rules/terraform.md   ◄── NOW enters context
```

---

## 3. Glob patterns

| Pattern | Matches |
| --- | --- |
| `**/*.ts` | all TypeScript files in any directory |
| `src/**/*` | everything under `src/` |
| `*.md` | markdown in the project **root only** |
| `src/components/*.tsx` | one directory, not nested |
| `**/*.test.tsx` | every React test file, wherever it lives |

`**` crosses directory separators; a single `*` does not. That difference is the whole
of §4: `*.md` catches root markdown only, `**/*.md` catches all of it.

### Brace expansion

```yaml
---
paths:
  - "src/**/*.{ts,tsx}"
  - "lib/**/*.ts"
  - "tests/**/*.test.ts"
---
```

Each brace group multiplies: `src/*.{ts,tsx}` expands to two patterns,
`{a,b}/{c,d}/*.{ts,tsx}` to eight. A rule's whole `paths` list shares one budget of
**1,000 expanded patterns and 4 MiB**; patterns without braces don't count against it.
A pattern that would exceed the budget is used **unexpanded**, and its literal braces
then match nothing. (Before v2.1.217 a `paths` value with many brace groups stalled or
crashed the CLI at startup.)

### The `[` gotcha

Glob syntax reads `[` as the start of a bracket expression like `[abc]`. A `[` that
can't be parsed that way — `photos [2024/**` — makes the pattern **invalid: it matches
nothing**, while the rule's other patterns keep working. Escape a literal bracket:
`photos \[2024/**`. (Before v2.1.207 one invalid pattern made the Read tool fail for
every file the rule was evaluated against, rather than just matching nothing.)

Matching also works through a symlinked path into the project directory, as of v2.1.198.

---

## 4. Why a glob beats a subdirectory CLAUDE.md

This is the heart of 3.3. The two mechanisms are both lazy, so the choice isn't about
token savings — it's about **the shape of the thing you're scoping to**.

A directory CLAUDE.md scopes by **location**. A path-scoped rule scopes by **pattern**.
When a convention follows a file *type* that is scattered across the tree, location is
the wrong axis:

```
  repo/
  ├── packages/api/src/handlers/user.test.ts        ← test
  ├── packages/api/src/handlers/user.ts
  ├── packages/web/src/components/Button.test.tsx   ← test
  ├── packages/web/src/components/Button.tsx
  ├── packages/shared/utils/date.test.ts            ← test
  └── e2e/checkout.test.ts                          ← test

  Subdirectory CLAUDE.md          Path-scoped rule
  ──────────────────────          ────────────────
  4 files, one per directory      1 file
  duplicated content              single source of truth
  drifts as they're edited        cannot drift
  misses the next new directory   matches it automatically
  also hits non-test files        hits only tests
    in the same directory
```

That last line matters and is easy to miss: a `packages/web/src/components/CLAUDE.md`
loads when Claude reads `Button.tsx` too, not just `Button.test.tsx`. Location-scoping
is coarser than it looks.

### Choosing

```
 Does the convention follow a file TYPE or PATTERN
 that appears in many directories?
        │
       yes ──────────►  .claude/rules/ with paths:
        │                 **/*.test.tsx, terraform/**/*, **/*.sql
        no
        │
 Is it about one PLACE — a package's architecture,
 its local commands, how that module is wired?
        │
       yes ──────────►  subdirectory CLAUDE.md
        │
        no ──────────►  root CLAUDE.md (if universal)
                        .claude/rules/ without paths: (if topical)
```

| | Scopes by | Best for | Loads when |
| --- | --- | --- | --- |
| Root `CLAUDE.md` | nothing — always on | universal standards, build commands | launch |
| Rule, no `paths` | nothing — always on | topical standards you want in their own file | launch |
| Rule with `paths` | **pattern** | conventions following a file type across the tree | a matching file is read |
| Subdirectory `CLAUDE.md` | **location** | one package's architecture and local quirks | a file there is read |

A useful test: *if someone adds a new package tomorrow, does my rule still apply?* A
glob says yes automatically. A subdirectory CLAUDE.md needs a new file nobody will
remember to write.

---

## 5. Worked examples

The exam names two. Both are in [`examples/rules/`](./examples/rules):

**`terraform/**/*` — scoping by directory subtree.** Everything under one root, so a
`terraform/CLAUDE.md` would also work. The rule wins on discoverability: all your
conventions sit together under `.claude/rules/` rather than scattered through the tree.

**`**/*.test.tsx` — scoping by type across directories.** No single directory contains
these. This is the case a subdirectory CLAUDE.md genuinely cannot express without
duplication.

---

## 6. Verifying

Path-scoped rules are the hardest config to debug, because "it didn't load" and "it
loaded but wasn't followed" look identical from the outside.

| Tool | Use |
| --- | --- |
| `/context` | Check **Memory files** *after* Claude has read a matching file. Before that, a correctly configured rule is legitimately absent. |
| `InstructionsLoaded` hook | The docs' recommended tool for this exact job: logs which CLAUDE.md and rules files loaded, when, and why. |
| `claudeMdExcludes` | If a rule loads that you don't want, this skips it by path or glob at any settings layer. Arrays merge across layers. |

Two things that silently disable a rule:

- An **invalid `[`** in one pattern — that pattern matches nothing (§3).
- Excluding `project` from `--setting-sources` skips project rules. (Before v2.1.211,
  on-demand rules loaded anyway even when `project` was excluded.)

And from 3.1's list of why behaviour differs between sessions, the most common cause is
this mechanism working exactly as designed: the rule loaded in the session where Claude
happened to read a matching file, and not in the one where it didn't.

---

## Corrections to the source notes

Verified against [code.claude.com/docs/en/memory](https://code.claude.com/docs/en/memory)
and `/debug-your-config`.

1. **The trigger is reading a matching file, not editing it.** "Path-scoped rules
   trigger when Claude reads files matching the pattern, not on every tool use." The
   gap that matters is file *creation*: a rule scoped to `terraform/**/*` may not be
   loaded when Claude writes a new `.tf` file, since nothing was read. Give the exam's
   "loads when working with matching files"; know that a convention governing *new*
   files needs a pointer from CLAUDE.md.

Confirmed as written: `paths` frontmatter with glob patterns for conditional
activation; conditional loading reducing context and token usage; and globs beating
directory-level CLAUDE.md for conventions spanning multiple directories — with the
extra reason the notes don't give, that a directory CLAUDE.md also fires for
*non-matching* files in the same directory.

Adjacent, not asked by 3.3: the brace-expansion budget (1,000 patterns / 4 MiB, used
unexpanded past it), the invalid-`[` rule that silently matches nothing, recursive
discovery of nested rule directories, and `~/.claude/rules/` as the user-level
equivalent.
