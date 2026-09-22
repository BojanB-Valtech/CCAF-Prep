# Task 3.5 — Iterative refinement techniques

**Knowledge tested:** concrete input/output examples as the most effective way to
communicate expected transformations when prose is interpreted inconsistently;
test-driven iteration — writing tests first, then iterating by sharing failures; the
interview pattern, having Claude ask questions to surface considerations the developer
hasn't anticipated; when to give all issues in a single message (interacting problems)
versus fixing them sequentially (independent problems).

**Skills tested:** providing 2–3 concrete input/output examples; writing test suites
covering behavior, edge cases and performance before implementation, then iterating on
failures; using the interview pattern in unfamiliar domains (cache invalidation
strategies, failure modes); giving specific test cases to fix edge-case handling (null
values in migration scripts); batching interacting issues versus sequential iteration
for independent ones.

> **A note on sourcing.** Unlike 3.1–3.4, most of this task statement is *technique*,
> not product mechanics, so much of it can't be checked against a spec. Three of the
> four items are documented and are quoted below. The fourth — batching versus
> sequential fixes — has **no primary source**, and §4 says so rather than dressing up
> a plausible rationale as a verified one.
>
> One checkable number differs: the exam says 2–3 examples, the docs say **3–5** (§1).

Prompt patterns: [`examples/prompts/`](./examples/prompts).

---

## 1. Examples beat prose

> Examples are one of the most reliable ways to steer Claude's output format, tone, and
> structure. A few well-crafted examples (known as few-shot or multishot prompting)
> improve accuracy and consistency.

Prose describes a transformation; an example *demonstrates* it. "Normalize the phone
numbers" has a dozen readings. Three input/output pairs have one.

```
  PROSE                              EXAMPLES
  ─────                              ────────
  "normalize phone numbers to a      +1 (555) 123-4567  →  +15551234567
   consistent format"                 555.123.4567      →  +15551234567
                                      (555) 123-4567 x9 →  +15551234567;ext=9
                                      ""                →  null

  reader must infer:                 all four questions answered by
   · which format wins?              construction, and the fourth pair
   · keep the country code?          settles the edge case that prose
   · what about extensions?          would have left open
   · empty string → null or ""?
```

### What makes an example set good

| Quality | Meaning |
| --- | --- |
| **Relevant** | mirrors your actual use case closely |
| **Diverse** | covers edge cases and varies enough that Claude doesn't pick up unintended patterns |
| **Structured** | wrapped in `<example>` tags — `<examples>` for several — so Claude can tell them from instructions |

*Diverse* is the one that does the work. Three examples that are all the same shape
teach a narrower rule than you meant. Deliberately include the null, the empty string,
the already-correct input.

> ### ⚠ The counts differ
>
> The exam says **2–3** examples. The docs say:
>
> > **Include 3–5 examples for best results.** You can also ask Claude to evaluate your
> > examples for relevance and diversity, or to generate additional ones based on your
> > initial set.
>
> Give **2–3** on the exam — it is what the guide asks for, and the ranges overlap at
> 3. In practice reach for 3–5, and lean on the documented trick of asking Claude to
> critique your set for relevance and diversity, or to generate more from your seeds.

Applied to the exam's migration-script case, a bug report becomes a specification:

```
the migration drops rows where legacy_id is null. it should keep them.

  input                                  expected output
  { id: 1, legacy_id: 42 }      →        { id: 1, legacy_id: 42 }
  { id: 2, legacy_id: null }    →        { id: 2, legacy_id: null }
  { id: 3 }                     →        { id: 3, legacy_id: null }
```

Row three is the point. "Handle nulls properly" would not have told Claude that a
*missing* key and an *explicit* null must converge.

---

## 2. Test-driven iteration

> Claude stops when the work looks done. Without a check it can run, "looks done" is
> the only signal available, and you become the verification loop: every mistake waits
> for you to notice it. Give Claude something that produces a pass or fail, and the
> loop closes on its own.

That is the whole argument for tests-first, and it is about **autonomy**, not rigor.
A test suite converts you from the error detector into the person who reads the result.

The docs' before/after is the exam's skill in one line:

| | Before | After |
| --- | --- | --- |
| Provide verification criteria | *"implement a function that validates email addresses"* | *"write a validateEmail function. example test cases: user@example.com is true, invalid is false, user@.com is false. run the tests after implementing"* |

Note that the "after" is simultaneously §1 and §2 — the test cases *are* the
input/output examples. The two techniques are one technique when the transformation is
testable.

### How hard the check gates

Four levels, increasing setup for decreasing attention:

| Level | Mechanism | Gets you |
| --- | --- | --- |
| In one prompt | "run the tests and fix failures" | works today, on any task |
| Across a session | a `/goal` condition | a separate evaluator re-checks after every turn |
| Deterministic | a `Stop` hook running your check | blocks the turn from ending until it passes |
| Second opinion | a verification subagent | a fresh model tries to refute the result |

> Have Claude show evidence rather than asserting success: the test output, the command
> it ran and what it returned, or a screenshot of the result.

For the exam's "write tests covering expected behavior, edge cases, **and performance
requirements**" — a performance requirement only works as a gate if it is expressed as
a pass/fail assertion, not a note. `assert p99 < 200ms` closes the loop; "should be
fast" does not.

### The matching failure pattern

> **The trust-then-verify gap.** Claude produces a plausible-looking implementation
> that doesn't handle edge cases.
> **Fix**: Always provide verification (tests, scripts, screenshots). If you can't
> verify it, don't ship it.

---

## 3. The interview pattern

The documented version, verbatim:

```text
I want to build [brief description]. Interview me in detail using the
AskUserQuestion tool.

Ask about technical implementation, UI/UX, edge cases, concerns, and tradeoffs.
Don't ask obvious questions, dig into the hard parts I might not have considered.

Keep interviewing until we've covered everything, then write a complete spec to
SPEC.md.
```

> Claude asks about things you might not have considered yet, including technical
> implementation, UI/UX, edge cases, and tradeoffs.

Three details in that template are load-bearing and easy to drop:

1. **"using the AskUserQuestion tool"** — makes it a structured interview rather than a
   wall of prose questions.
2. **"Don't ask obvious questions, dig into the hard parts"** — without it you get
   questions you could have answered yourself, which is the pattern's usual failure.
3. **"write a complete spec to SPEC.md"** — the interview produces an *artifact*. An
   interview whose output evaporates into conversation has bought you nothing.

> Once the spec is complete, **start a fresh session to execute it.** The new session
> has clean context focused entirely on implementation, and you have a written spec to
> reference.

This is the same move as `context: fork` in 3.2 and Explore in 3.4 — expensive
deliberation happens somewhere that doesn't have to stay in the implementation's
context.

> The most useful specs are self-contained: they name the files and interfaces
> involved, state what is out of scope, and end with an end-to-end verification step
> that proves the feature works. Time spent making the spec precise pays off more than
> time spent watching the implementation.

**When it's worth it:** the exam names unfamiliar domains — cache invalidation
strategies, failure modes. The pattern's value scales with *what you don't know you
don't know*. In a domain you know well you can write the spec faster than you can be
interviewed about it.

---

## 4. One message or several?

**The exam's rule:**

| Problems | Approach |
| --- | --- |
| **Interacting** — fixing one changes the right answer for another | one detailed message listing all of them |
| **Independent** — fixes don't touch each other | sequential, one at a time |

The reasoning is sound. Interacting fixes applied one at a time make each decision on
incomplete information: fix the retry logic first and you may pick a design the
timeout fix then has to undo. Whereas batching independent issues just makes a larger
diff to review, with no compensating benefit — and each fix lands with less attention.

> **This is the one item in 3.5 with no primary source.** It isn't in the best-practices
> guide or the prompting reference. It's reasonable and it is what the exam asks for —
> give it as the answer — but it is received wisdom rather than a documented behaviour,
> and this file flags it as such rather than inventing a citation.

What *is* documented points the same direction, from the other end:

> **Correcting over and over.** Claude does something wrong, you correct it, it's still
> wrong, you correct again. Context is polluted with failed approaches.
> **Fix**: After two failed corrections, `/clear` and write a better initial prompt
> incorporating what you learned.

And:

> If you've corrected Claude more than twice on the same issue in one session, the
> context is cluttered with failed approaches. […] **A clean session with a better
> prompt almost always outperforms a long session with accumulated corrections.**

So the documented principle is stronger than the exam's: sequential correction has a
**hard stop at two attempts**, after which the right move isn't a third correction but
`/clear` plus one consolidated prompt. Two failures are evidence the problems were
interacting after all.

```
 problem reported
       │
 do the fixes interact? ──yes──►  one detailed message, all of them
       │no
       ▼
 fix sequentially
       │
 still wrong after 2 corrections? ──yes──►  /clear, then ONE better prompt
       │                                     carrying what you learned
       no ──► done
```

---

## 5. The through-line

All four techniques are the same move: **spend effort on the specification, not on the
correction.**

| Technique | Moves effort from | To |
| --- | --- | --- |
| Examples over prose | correcting a misread transformation | three input/output pairs |
| Tests first | noticing failures yourself | a check Claude runs |
| Interview | discovering a missed requirement late | questions asked before coding |
| Batching interacting fixes | a sequence of partial decisions | one informed decision |

And the corresponding failure modes the docs name: *the trust-then-verify gap*,
*correcting over and over*, and *the infinite exploration*.

---

## Notes on the source material

Verified against `code.claude.com/docs/en/best-practices` and the prompting reference
at `platform.claude.com/docs/en/build-with-claude/prompt-engineering/`.

1. **The example count differs.** The exam says 2–3 concrete examples; the docs say
   *"Include 3–5 examples for best results."* Answer 2–3; use 3–5. The docs add three
   qualities — relevant, diverse, structured in `<example>` tags — and the tip that you
   can ask Claude to critique your set for relevance and diversity or generate more.
2. **Batching vs. sequential has no primary source** and is flagged in §4 as received
   wisdom. The documented adjacent rule is firmer and worth knowing: after **two**
   failed corrections, `/clear` and write one better prompt rather than correcting a
   third time.

Confirmed as written: examples as the most reliable way to communicate a
transformation; tests-first so Claude has a check it can run, then iterating on
failures; the interview pattern, which is documented as a named practice ("Let Claude
interview you") with a verbatim prompt template using `AskUserQuestion` and a `SPEC.md`
artifact.

Adjacent, not asked by 3.5: the interview's spec should be executed in a **fresh
session**; a good spec names files and interfaces, states what is out of scope, and
ends with an end-to-end verification step; verification can be escalated from a prompt
to a `/goal` condition to a `Stop` hook to an adversarial review subagent; and a
reviewer asked to find gaps will find some even when the work is sound, so scope it to
correctness rather than style.
