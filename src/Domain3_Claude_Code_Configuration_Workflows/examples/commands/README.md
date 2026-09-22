# Project-scoped command example

Real location: `.claude/commands/changelog-entry.md` → invoked as `/changelog-entry`.
Committed, so every teammate gets it on clone. The personal equivalent is
`~/.claude/commands/`, which reaches nobody else.

A subdirectory namespaces the command: `.claude/commands/frontend/component.md`
becomes `/frontend:component`.

Since v2.1.3 this file and `.claude/skills/changelog-entry/SKILL.md` are two
spellings of the same thing. Prefer the skill form when you need supporting
files, `paths:`, or `context: fork`; the command file is fine for a one-file
prompt.
