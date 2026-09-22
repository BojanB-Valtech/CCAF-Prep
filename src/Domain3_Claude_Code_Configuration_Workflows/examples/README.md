# Sample configuration for task 3.1

A worked example of the split described in
[`../01-claude-md-hierarchy.md`](../01-claude-md-hierarchy.md) §5.

**Nothing here is live, on purpose.** Two different mechanisms had to be defused,
and defusing them is itself a demonstration of §1 and §5:

- `rules/*.md` would load into every session if they sat under a real
  `.claude/rules/`. They sit in a plain `rules/` directory instead, so nothing
  discovers them.
- The two CLAUDE.md files carry a `.example` suffix. A subdirectory `CLAUDE.md`
  loads **on demand** — the moment Claude reads any file beside it — so an
  unsuffixed one here would become real instructions for anyone studying this
  directory. Drop the suffix when you copy them somewhere.

```
examples/
├── CLAUDE.md.example          # the trimmed root file (was 640 lines)
├── rules/
│   ├── code-style.md          # no paths:  → loads at launch
│   ├── testing.md             # paths:     → loads on match
│   ├── api-conventions.md     # paths:     → loads on match
│   └── deployment.md          # paths:     → loads on match
└── packages/api/
    └── CLAUDE.md.example      # subdirectory file: lazy, and uses @import
```

To see the real mechanism, copy `rules/` to `.claude/rules/` in a scratch project,
open a file that matches one of the `paths:` globs, and run `/context`.
