# The interview pattern

The documented prompt, verbatim from the best-practices guide:

```text
I want to build [brief description]. Interview me in detail using the
AskUserQuestion tool.

Ask about technical implementation, UI/UX, edge cases, concerns, and tradeoffs.
Don't ask obvious questions, dig into the hard parts I might not have considered.

Keep interviewing until we've covered everything, then write a complete spec to
SPEC.md.
```

## What each clause buys

| Clause | Without it |
| --- | --- |
| "using the AskUserQuestion tool" | a wall of prose questions you answer in one lump, losing the structure |
| "Don't ask obvious questions, dig into the hard parts" | questions you could have answered yourself — the pattern's usual failure |
| "write a complete spec to SPEC.md" | the interview's output evaporates into conversation |

## Then start a fresh session

> Once the spec is complete, start a fresh session to execute it. The new session
> has clean context focused entirely on implementation, and you have a written
> spec to reference.

A good spec is self-contained: it names the files and interfaces involved, states
what is out of scope, and ends with an end-to-end verification step.

## When it pays

Scale the pattern to what you don't know you don't know. Worth it for cache
invalidation strategy, failure modes, anything in an unfamiliar domain. Skip it
where you could write the spec faster than you could be interviewed about it.
