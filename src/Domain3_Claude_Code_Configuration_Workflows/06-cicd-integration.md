# Task 3.6 — Integrating Claude Code into CI/CD pipelines

**Knowledge tested:** the `-p` / `--print` flag for non-interactive mode;
`--output-format json` and `--json-schema` for structured output in CI; CLAUDE.md as
the mechanism for giving CI-invoked Claude Code project context (testing standards,
fixture conventions, review criteria); session context isolation — why the session that
wrote the code is worse at reviewing it than an independent instance.

**Skills tested:** running with `-p` to prevent interactive hangs; combining
`--output-format json` with `--json-schema` to produce machine-parseable findings for
inline PR comments; including prior review findings so a re-run reports only new or
unaddressed issues; providing existing test files so generation avoids duplicates;
documenting testing standards, valuable-test criteria and fixtures in CLAUDE.md.

> **One correction, and it's a live tension.** The docs recommend `--bare` for CI — and
> `--bare` **skips CLAUDE.md** (§3). Verified against the installed CLI, not just the
> docs.

Working examples: [`examples/ci/`](./examples/ci).

*Verified against `claude --help` on **v2.1.268** (the installed build) plus
`code.claude.com/docs/en/headless` and `/best-practices`.*

---

## 1. `-p` / `--print`

> Add the `-p` (or `--print`) flag to any `claude` command to run it
> non-interactively.

```bash
claude -p "Find and fix the bug in auth.py" --allowedTools "Read,Edit,Bash"
```

The exam's framing — "to prevent interactive input hangs" — is right about the
consequence. What matters operationally:

| Behaviour | Detail |
| --- | --- |
| Exit codes | `0` on success, non-zero on failure, so scripts branch on status. SIGTERM exits **143**. |
| stdin | `-p` reads it, so `cat build-error.txt \| claude -p "explain this"` works. Capped at **10 MB**. |
| Errors | An invalid flag goes to **stderr before the run**; a failure inside the run prints as the result on **stdout**. |
| Permission mode | For `-p` the starting mode is **Manual on every plan** — so pass one explicitly. |

Nothing prompts you in `-p`, but things can still *block*. Two flags matter for
unattended runs:

- `--permission-mode dontAsk` — "Claude Code denies every call that would otherwise
  prompt, which is useful for locked-down CI runs."
- `--permission-prompts none` — anything that would prompt is denied, Claude is told
  nobody can approve and not to retry, and the run continues. Requires v2.1.259+.

---

## 2. Structured output

Three formats: `text` (default), `json`, `stream-json`.

`--json-schema` takes a JSON Schema and is what turns a review into something a script
can post as inline comments:

```bash
claude -p "Extract the main function names from auth.py" \
  --output-format json \
  --json-schema '{"type":"object","properties":{"functions":{"type":"array","items":{"type":"string"}}},"required":["functions"]}'
```

> ### The field you will get wrong once
>
> `--json-schema` output does **not** land in `.result`. The docs: *"The response
> includes metadata about the request (session ID, usage, etc.) with the structured
> output in the **`structured_output`** field."*
>
> ```bash
> ... | jq -r '.result'             # the text response
> ... | jq   '.structured_output'   # the schema-conforming object
> ```

Other details worth having:

- `--json-schema` **only works with `--print`**, per `claude --help`, and pairs with
  `--output-format json`.
- An invalid schema fails loudly: `Error: --json-schema is not a valid JSON Schema`
  plus the validator's diagnostic. *Before v2.1.205 an invalid schema was silently
  ignored and you got unstructured text* — a nasty failure mode in CI.
- `format` (e.g. `"format": "email"`) is **accepted but not enforced** — it's an
  annotation. Validate formats yourself.
- With `--output-format json` the payload carries `total_cost_usd` and a per-model
  breakdown, so CI can track spend. Client-side estimates, so they can differ from the
  bill.

---

## 3. CLAUDE.md in CI — and the flag that removes it

> ### ⚠ Correction — the recommended CI flag disables CLAUDE.md
>
> The exam presents CLAUDE.md as *the* mechanism for giving CI-invoked Claude Code its
> project context. In an ordinary `-p` run that is true:
>
> > Without it, `claude -p` loads the same context an interactive session would,
> > including anything configured in the working directory or `~/.claude`.
>
> But the docs' CI advice is the opposite flag:
>
> > In CI or other scripted environments, add `--bare` so Claude Code starts without
> > loading the host's hooks, plugins, auto memory, or **`CLAUDE.md`**.
>
> And `claude --help` on v2.1.268 confirms it: `--bare  Minimal mode: skip hooks, LSP,
> plugin sync, attribution, auto-memory, background prefetches, keychain reads, and
> **CLAUDE.md auto-discovery**.`
>
> The docs also say: *"`--bare` is the **recommended mode** for scripted and SDK calls,
> and **will become the default for `-p`** in a future release."*
>
> **So the two bullets in this task statement pull against each other.** The reason
> `--bare` exists is reproducibility: *"A hook in a teammate's `~/.claude` or an MCP
> server in the project's `.mcp.json` won't run, because bare mode never reads them."*
>
> **Answer the exam with CLAUDE.md** — it is the mechanism, and today it loads in a
> plain `-p` run. Then know the three ways to reconcile them:

| Approach | Trade-off |
| --- | --- |
| No `--bare` | CLAUDE.md loads as the exam describes. You also inherit hooks, MCP servers, plugins and auto memory from the host — non-reproducible, and a supply-chain surface (§6). |
| `--bare` + `--append-system-prompt-file ci-context.md` | Reproducible, explicit, and the context is version-controlled. The extra work is keeping that file in step with CLAUDE.md. |
| `--bare` + `--settings` / `--mcp-config` / `--agents` | Load exactly the pieces you want back, named on the command line. |

In bare mode Claude still has Bash, file read, and file edit; you re-add context with
flags, and `--bare` doesn't read OAuth credentials or the keychain, so set
`ANTHROPIC_API_KEY`.

### What to put there, either way

The exam's list is the right one, and the reason is token economy: generic test
generation produces low-value tests because the model has to guess.

```markdown
## Testing standards
- Vitest. `describe`/`it`, never `test`. No snapshot tests.
- A test is valuable if it fails when behaviour regresses. Tests that assert
  a mock was called are not.

## Fixtures
- `tests/fixtures/users.ts` — seeded users; use `makeUser({...})`, never literals.
- `tests/fixtures/db.ts` — `withTestDb()` wraps a transaction and rolls back.

## Review criteria
- Flag: correctness bugs, missing error handling, N+1 queries, unhandled nulls.
- Don't flag: formatting, naming preferences, or anything Prettier owns.
```

That last section is what stops a reviewer bot producing forty style comments — the
docs make the same point about adversarial reviewers: *"Tell the reviewer to flag only
gaps that affect correctness or the stated requirements."*

---

## 4. Why a second instance reviews better

> Beyond parallelizing work, multiple sessions enable quality-focused workflows.
> **A fresh context improves code review since Claude won't be biased toward code it
> just wrote.**

The mechanism is that the authoring session's context contains the *reasoning that
produced the change* — every assumption, and every dead end it already rejected. Asking
it to review is asking it to find a flaw in an argument it is still holding.

> A reviewer running in a fresh subagent context sees only the diff and the criteria
> you give it, not the reasoning that produced the change, so it **evaluates the result
> on its own terms.**

```
   SAME SESSION                          SEPARATE INSTANCE
  ┌────────────────────────┐        ┌──────────────┐   ┌──────────────┐
  │ wrote the code         │        │ wrote it     │   │ reviews it   │
  │ holds the assumptions  │        │              │   │  sees: diff  │
  │ rejected alternatives  │        │              │   │  + criteria  │
  │ ↓                      │        └──────────────┘   │  nothing else│
  │ "looks right to me"    │                           └──────────────┘
  └────────────────────────┘
```

In CI this is free — the review job is a new process, so it is structurally
independent. Inside one session, get the same effect with a review subagent or
`/code-review`, which runs in a fresh subagent.

And the caveat that keeps a review bot tolerable:

> A reviewer prompted to find gaps will usually report some, even when the work is
> sound, because that is what it was asked to do. Chasing every finding leads to
> over-engineering.

---

## 5. Re-running a review without duplicate comments

Two instances of one idea: **a fresh context can't know what it already said.** Context
isolation is the feature in §4 and the problem here.

### Prior findings on re-review

Pass the previous findings in and scope the task to the delta:

```bash
gh pr view "$PR" --json comments --jq '[.comments[] | select(.author.login=="github-actions")] | map(.body)' > prior.json

gh pr diff "$PR" | claude -p --bare \
  --append-system-prompt-file .github/review-criteria.md \
  --output-format json --json-schema "$(cat .github/finding-schema.json)" \
  "Review this diff. Previously reported findings are in prior.json — read it first.
   Report ONLY findings that are new, or previously reported and still unaddressed.
   If a prior finding is now fixed, omit it entirely." \
  --allowedTools "Read"
```

### Existing tests on test generation

Same shape, different artifact — without it you get duplicates of what's already
covered:

```
Generate tests for src/checkout.ts. Existing coverage is in
tests/checkout.test.ts — read it first and do not duplicate any scenario it
already covers. List the scenarios you are adding and why each is not
redundant.
```

Asking it to *justify non-redundancy* is what makes this work; without it, "don't
duplicate" is a request the model can satisfy by renaming a test.

---

## 6. A security note on `-p` in CI

Not asked by 3.6, but it belongs in any CI conversation:

> Without `--bare`, a `-p` session runs the hooks in a project's `.claude/settings.json`
> and connects the servers in its `.mcp.json`, **even in a folder you've never trusted**.
> A `-p` session shows **no workspace trust dialog and no per-server approval prompt.**

So a CI job checking out an untrusted branch — a fork PR, say — executes that branch's
hook configuration. Combine with the 3.2 finding that a checked-in skill's
`allowed-tools` grant also ignores workspace trust, and the rule is:

**In CI, run untrusted code with `--bare`, and add back only what you name yourself.**

`--permission-mode dontAsk` and least-privilege `--allowedTools` are the other half.
The fan-out example in the docs makes the same point: *"The `--allowedTools` flag
restricts what Claude can do, which matters when you're running unattended."*

---

## Notes on the source material

Verified against `claude --help` on the installed **v2.1.268**,
`code.claude.com/docs/en/headless`, and `/best-practices`.

1. **CLAUDE.md is the mechanism, but the recommended CI flag turns it off.** `--bare`
   skips "CLAUDE.md auto-discovery" (confirmed in `--help`), the docs advise it for CI
   and scripted runs, and it "will become the default for `-p` in a future release."
   Give CLAUDE.md as the exam answer. In a real pipeline, either drop `--bare` and
   accept host-config leakage, or keep it and pass context with
   `--append-system-prompt-file`.

Confirmed as written: `-p` / `--print` for non-interactive runs;
`--output-format json` with `--json-schema` for machine-parseable findings — both
flags exist on v2.1.268, and `--json-schema` is documented as `-p`-only; CLAUDE.md
carrying testing standards, fixtures, and review criteria; and independent review
beating self-review — *"A fresh context improves code review since Claude won't be
biased toward code it just wrote."*

Adjacent, not asked by 3.6: schema output lands in **`structured_output`**, not
`result`. An invalid schema now errors out, but **before v2.1.205 it was silently
ignored and you got unstructured text**. The `format` keyword is accepted but not
enforced. `-p` exits 0 / non-zero and 143 on SIGTERM, reads stdin up to 10 MB, and
starts in Manual permission mode on every plan — use `--permission-mode dontAsk` and
`--permission-prompts none` for locked-down runs. And without `--bare`, a `-p` run
executes a repository's hooks and MCP servers **with no workspace-trust dialog**,
which matters when CI checks out a fork.
