# Skill examples

Real locations:

```
.claude/skills/analyze-deps/SKILL.md        # project, committed
~/.claude/skills/analyze-deps-mine/SKILL.md # personal variant, different name
```

Nothing here is live: these sit in a plain `skills/` directory rather than
under a real `.claude/skills/`, so Claude Code never registers them. Copy a
directory into `.claude/skills/` to try it, then run `/skills` to confirm it
loaded and `/context` to see what it costs.

| Example | Demonstrates |
| --- | --- |
| `analyze-deps/` | `context: fork` + `agent` + `background`, and `disallowed-tools` as the field that actually prevents destructive actions |
| `scaffold-endpoint/` | named `arguments:`, `allowed-tools` as pre-approval, and asking for missing arguments in the body since `argument-hint` doesn't |

## Personal variants

To customize a team skill for yourself, copy it to `~/.claude/skills/` under a
**different name** — `analyze-deps-mine`, not `analyze-deps`. A same-named
personal skill collides with the project one; a distinct name gives you both,
and teammates never see yours because it isn't in the repo.
