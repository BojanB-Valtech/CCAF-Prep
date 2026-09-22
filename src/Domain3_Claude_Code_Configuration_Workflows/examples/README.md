# Sample configuration for Domain 3

Worked examples for [3.1](../01-claude-md-hierarchy.md) (memory files),
[3.2](../02-commands-and-skills.md) (commands and skills),
[3.3](../03-path-scoped-rules.md) (path-scoped rules), and
[3.4](../04-plan-mode-vs-direct-execution.md) (plan mode settings), and
[3.5](../05-iterative-refinement.md) (prompt patterns), and
[3.6](../06-cicd-integration.md) (CI scripts and workflow).

**Nothing here is live, on purpose.** Two different mechanisms had to be defused,
and defusing them is itself a demonstration of §1 and §5:

- `rules/*.md` would load into every session if they sat under a real
  `.claude/rules/`. They sit in a plain `rules/` directory instead, so nothing
  discovers them.
- The two CLAUDE.md files carry a `.example` suffix. A subdirectory `CLAUDE.md`
  loads **on demand** — the moment Claude reads any file beside it — so an
  unsuffixed one here would become real instructions for anyone studying this
  directory. Drop the suffix when you copy them somewhere.
- `ci/github-actions.yml` is not under `.github/workflows/`, so this repo never
  runs it. `review.sh` is executable and syntax-checked but expects `gh` and a
  real PR number.
- `settings/settings.json.example` carries a `.example` suffix for the same
  reason as the CLAUDE.md files: `.claude/settings.json` is live configuration,
  and `defaultMode: "plan"` would silently change how sessions in this repo
  start. JSON has no comment syntax, so the annotations are `"//"`-prefixed
  keys — valid JSON, ignored as unknown settings.
- `commands/` and `skills/` keep their real filenames, which is safe for the
  same reason as the rules: discovery requires `.claude/commands/` and
  `.claude/skills/`. A `SKILL.md` outside those paths registers nothing — run
  `/skills` to confirm none of these appear.

```
examples/
├── CLAUDE.md.example          # the trimmed root file (was 640 lines)
├── rules/
│   ├── code-style.md          # no paths:  → loads at launch
│   ├── testing.md             # paths:     → loads on match
│   ├── api-conventions.md     # paths:     → loads on match
│   └── deployment.md          # paths:     → loads on match
├── packages/api/
│   └── CLAUDE.md.example      # subdirectory file: lazy, and uses @import
├── ci/                        # 3.6 — review script, JSON Schema, workflow
├── prompts/                   # 3.5 — prompt patterns, not config; nothing loads these
│   ├── examples-over-prose.md
│   ├── interview.md
│   └── batched-vs-sequential.md
├── settings/
│   └── settings.json.example  # 3.4 — defaultMode: plan and its companions
├── rules/                     # 3.1, 3.3 — see the table below
├── commands/                  # 3.2 — a project-scoped slash command
│   └── changelog-entry.md
└── skills/                    # 3.2 — SKILL.md frontmatter in practice
    ├── analyze-deps/SKILL.md      # context: fork + disallowed-tools
    └── scaffold-endpoint/SKILL.md # named arguments + allowed-tools
```

## The rule files

| File | `paths:` | Demonstrates |
| --- | --- | --- |
| `code-style.md` | *none* | unconditional — loads at launch, same priority as `.claude/CLAUDE.md` |
| `testing.md` | `**/*.test.ts`, `tests/**/*` | two patterns on one rule |
| `api-conventions.md` | `src/api/**/*.ts`, `packages/api/src/**/*.{ts,tsx}` | brace expansion |
| `deployment.md` | `infra/**/*`, `*.Dockerfile` | subtree plus a root-only pattern |
| `terraform.md` | `terraform/**/*` | task 3.3's worked example — scoping by subtree |
| `react-tests.md` | `**/*.test.tsx` | task 3.3's other example — scoping by *type*, across every directory |

To see the real mechanism, copy `rules/` to `.claude/rules/` in a scratch project,
open a file that matches one of the `paths:` globs, and run `/context`. The rule is
legitimately absent until Claude reads a matching file — that is the feature, and it
is why `/context` before reading anything proves nothing.
