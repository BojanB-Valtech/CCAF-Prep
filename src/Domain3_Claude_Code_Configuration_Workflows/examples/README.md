# Sample configuration for Domain 3

Worked examples for [3.1](../01-claude-md-hierarchy.md) (memory files and rules)
and [3.2](../02-commands-and-skills.md) (commands and skills).

**Nothing here is live, on purpose.** Two different mechanisms had to be defused,
and defusing them is itself a demonstration of §1 and §5:

- `rules/*.md` would load into every session if they sat under a real
  `.claude/rules/`. They sit in a plain `rules/` directory instead, so nothing
  discovers them.
- The two CLAUDE.md files carry a `.example` suffix. A subdirectory `CLAUDE.md`
  loads **on demand** — the moment Claude reads any file beside it — so an
  unsuffixed one here would become real instructions for anyone studying this
  directory. Drop the suffix when you copy them somewhere.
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
├── commands/                  # 3.2 — a project-scoped slash command
│   └── changelog-entry.md
└── skills/                    # 3.2 — SKILL.md frontmatter in practice
    ├── analyze-deps/SKILL.md      # context: fork + disallowed-tools
    └── scaffold-endpoint/SKILL.md # named arguments + allowed-tools
```

To see the real mechanism, copy `rules/` to `.claude/rules/` in a scratch project,
open a file that matches one of the `paths:` globs, and run `/context`.
