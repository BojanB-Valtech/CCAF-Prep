# Task 5.4 — Managing context in large codebase exploration

**Knowledge tested:** context degradation over a long session — the model starts
giving inconsistent answers and falls back to describing "typical patterns" instead
of the specific classes it actually found earlier; scratchpad files as a way to
persist findings across a context boundary (a summarization, a `/compact`, a crash);
subagent delegation for isolating verbose exploration output while the main agent
keeps only high-level understanding; structured state exports for crash recovery,
where each agent writes its state to a known location and a coordinator reads a
manifest on resume.

**Skills tested:** spawning subagents for narrow, answerable questions ("find all
test files for the billing module," "trace every caller of `refund()`") while the
coordinator holds only the summary; maintaining a scratchpad file of key findings and
re-reading it before answering later questions in the same session; summarizing one
exploration phase's findings before spawning subagents for the next phase, so the new
phase starts with a distilled brief instead of the raw transcript; designing crash
recovery so each agent's state export is discoverable through a manifest the
coordinator loads and re-injects on resume; reaching for `/compact` specifically when
context is full of verbose discovery output rather than load-bearing conclusions.

Like 3.4 (plan mode vs. direct execution), this is about working *with* Claude Code
during exploration, not about calling an SDK — so it's prose, with a worked scratchpad
and manifest under `examples/`.

---

## 1. Why long exploration sessions degrade

The failure mode named by the exam guide is specific: after enough turns of reading
files and running greps, the model stops citing what it actually found ("the
`OrderValidator` class at `src/billing/validate.ts:42` checks X") and starts
describing "typical patterns you'd expect in a billing module" — plausible-sounding,
generic, and not grounded in this codebase. This isn't the model forgetting outright;
it's the specific findings getting diluted as more exploration output accumulates
around them, so a summarization or attention shift loses the specific in favor of the
generic.

The countermeasure is not "explore less." It's keeping the specific findings in a form
that survives dilution — which is what the rest of this file is about.

## 2. Scratchpad files

A scratchpad is a plain file the agent writes key findings to during exploration and
re-reads before answering a later question, instead of relying on the finding still
being live in its own attention. Concretely:

```
scratchpad/refund-flow-findings.md

## Entry points
- POST /api/refunds -> src/api/refunds.ts:18 (handleRefundRequest)

## Call chain
handleRefundRequest -> RefundService.process (src/services/refund.ts:44)
  -> PaymentGateway.reverse (src/gateway/payment.ts:112)
  -> InventoryService.restock (src/services/inventory.ts:67)

## Open questions
- Does restock happen if PaymentGateway.reverse throws? Not yet traced.
```

The value isn't the file existing — it's that the agent is instructed to **write to
it as it finds things** and **read it back before continuing**, so a finding from
turn 4 is still available, verbatim, at turn 40, instead of being reconstructed from
memory (and possibly reconstructed wrong, per §1).

## 3. Subagent delegation to isolate verbose output

The same isolation Domain 3 covers for `Explore` (3.4) applies here at a coarser
grain: give a subagent a narrow, answerable question — "find all test files
exercising the refund flow," "list every caller of `PaymentGateway.reverse`" — and let
its search transcript (dozens of greps, false leads, file reads) stay in *its*
context. Only the answer returns to the coordinator.

```
  WITHOUT delegation                     WITH delegation
 coordinator context fills with         coordinator context holds only
 47 reads + 12 greps + 3 dead ends      the 5 relevant call sites the
 needed to find 5 call sites            subagent reported back
```

This is the same mechanism task 1.3 covers for coordinator/subagent context
isolation generally — the exploration-specific point is that a codebase search
produces disproportionately more noise-to-signal than most subagent tasks, which
makes delegation worth reaching for even for questions that feel small.

## 4. Summarize between phases, not just between agents

A multi-phase exploration ("first understand the auth module, then trace how it's
used by billing") should distill phase 1's findings into a short brief *before*
spawning phase-2 subagents — not hand phase 2 the raw phase-1 transcript. The brief
is what actually carries forward; the transcript that produced it doesn't need to.
This mirrors task 1.6's map-then-adapt decomposition, applied specifically to keeping
each phase's starting context small.

## 5. Crash recovery: manifests over hope

For an exploration session long enough that a crash or restart is a real risk, the
robust pattern is: each subagent, on finishing a unit of work, writes its findings to
a file at a known path, and also appends an entry to a shared **manifest** — a small
index of "what ran, what it wrote, where." On resume, the coordinator reads the
manifest first (not each individual finding file) to decide what's already done, then
loads only the specific finding files it still needs into the new context.

See `examples/manifest.json` for the shape. The manifest itself stays tiny even as the
underlying findings grow, because it holds pointers and status, not content — which
is exactly the same "keep it small, load detail on demand" idea as case facts (5.1)
and scoped rules (Domain 3, 3.3), applied to session-level state instead of
prompt-level state.

## 6. `/compact`

`/compact` is the built-in tool for the point where context is dominated by discovery
noise (file reads, grep output, abandoned search paths) rather than conclusions —
reach for it specifically at that point, not on a fixed schedule. Running it too early
compacts findings that are still being actively used; running it too late means the
context it's compacting is already close to full. A scratchpad file (§2) makes
`/compact` safer to use aggressively, since the load-bearing findings already live
outside the transcript being compacted.
