# CI examples for task 3.6

Nothing here is live: the workflow is `github-actions.yml` rather than sitting
in `.github/workflows/`, so this repo never runs it.

| File | Purpose |
| --- | --- |
| `review.sh` | `-p` + `--bare` + `--json-schema`, with prior findings passed in so re-runs don't duplicate comments |
| `finding-schema.json` | the JSON Schema that makes findings machine-parseable; `status` distinguishes new from still-unaddressed |
| `review-criteria.md` | passed with `--append-system-prompt-file` — the context `--bare` would otherwise have loaded from CLAUDE.md |
| `github-actions.yml` | reference workflow with least-privilege token scopes |

## Three things these encode

**Structured output is in `.structured_output`.** `.result` holds the text
response. Reading the wrong field is the most common `--json-schema` mistake.

**`--bare` skips CLAUDE.md.** That is the point — a CI run shouldn't depend on
whose machine it's on, and shouldn't execute a fork's committed hooks. The cost
is that project context has to come back explicitly, which is what
`--append-system-prompt-file review-criteria.md` is doing.

**The review job is a separate process from anything that wrote the code**, so
independence is structural rather than something you ask for.
