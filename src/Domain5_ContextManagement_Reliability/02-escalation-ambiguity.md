# Task 5.2 — Escalation and ambiguity resolution patterns

**Knowledge tested:** appropriate escalation triggers — an explicit customer request
for a human, a policy exception or a gap in policy (not "this looks complex"), and
inability to make meaningful progress; the difference between honoring an explicit
demand for escalation immediately and offering to resolve a straightforward issue
first; why sentiment analysis and a model's own confidence score are unreliable
proxies for actual case complexity; why several customer matches call for asking a
clarifying question rather than picking one heuristically.

**Skills tested:** encoding escalation criteria as few-shot examples in the system
prompt, showing escalate-vs-resolve side by side; honoring an explicit request for a
human immediately, without investigating first; acknowledging frustration while still
offering resolution when the issue is within scope, escalating only if the customer
repeats the request; escalating when policy is silent on the specific case (a
competitor price match when the policy only covers same-site adjustments); asking for
an additional identifier when a lookup returns multiple matches.

This domain is about a judgment call an agent makes at run time, not an SDK
mechanism — there's no API surface to demonstrate, so this is prose plus a worked
system-prompt fragment (`examples/escalation-criteria.md`) rather than TypeScript.

---

## 1. What actually triggers escalation

Three triggers, and only three, are legitimate on their own:

| Trigger | Why it's sufficient alone |
| --- | --- |
| **Explicit request for a human** | The customer's stated preference overrides the agent's assessment of whether it could solve the issue. |
| **Policy exception or gap** | The agent has no authority to invent a rule. If the policy is silent, escalating is the only correct move — proceeding is a guess dressed up as a decision. |
| **No meaningful progress possible** | Not "this is hard" — this is "another attempt will not produce a better outcome" (missing data, a dependency that's down, a contradiction the agent can't resolve). |

What is **not** on this list, deliberately: "the case seems complex," "the customer
seems upset," "my confidence is low." Complexity alone is not a trigger — a complex
case within policy and with available data is exactly the kind of case an agent
should resolve. Escalation is about **authority and information**, not difficulty.

## 2. Immediate escalation vs. offering to resolve first

Two situations look similar and are handled oppositely:

- **The customer explicitly asks for a human.** Escalate immediately. Do not run an
  investigation first "to be helpful" — that delays the thing they asked for and can
  read as ignoring the request.
- **The issue looks resolvable and the customer hasn't asked for a human**, even if
  they're frustrated. Acknowledge the frustration, then offer to resolve it. If the
  customer says (again) that they want a person, escalate at that point — the second
  request is the trigger, not the first sign of frustration.

```
customer message
      │
      ├─ explicit "I want to talk to a person" ──────────► escalate now
      │
      └─ frustrated, but issue is in-scope
             │
             ├─ agent offers to resolve, does so ─────────► done, no escalation
             │
             └─ customer repeats the request for a human ─► escalate now
```

The distinguishing signal is **what the customer asked for**, not how the message
reads emotionally.

## 3. Why sentiment and self-reported confidence are bad proxies

Two measurements that sound like they should predict when to escalate, and don't:

- **Sentiment.** An angry customer with a simple, in-policy request (a duplicate
  charge, refundable by the letter of policy) does not need escalation — they need a
  fast resolution, which the agent can provide. A calm customer asking something the
  policy never anticipated does need escalation, regardless of tone. Sentiment tracks
  the customer's emotional state, not whether the agent has the authority and data to
  act.
- **Self-reported confidence.** Asking a model "how confident are you?" measures how
  fluent the model's own answer sounds to itself, not whether the underlying case is
  actually simple or the policy actually covers it. A model can be highly "confident"
  about an answer to a question the policy never addressed — confidence and
  authorization are different axes entirely. (Task 5.5 covers where calibrated
  confidence *does* work: field-level scores checked against a labeled validation
  set, which is a different measurement from a self-report during the conversation.)

The reliable proxies are structural: is there an explicit request, is there a policy
gap, is there a data or capability blocker. Those can be checked; sentiment and
self-confidence can only be estimated.

## 4. Multiple matches: ask, don't guess

If a customer lookup returns more than one plausible match — same name, nearby
account IDs, two orders placed the same week — the agent should ask for an
additional identifier (order number, email, ZIP code) rather than picking the "most
likely" one by a heuristic (most recent order, first alphabetically, highest value).
Acting on the wrong match risks taking an action — a refund, a cancellation, an
account change — against the wrong customer's record, which is a worse failure mode
than a single clarifying question.

## 5. Policy gaps vs. policy exceptions

Both escalate, but for different reasons worth telling apart:

- **Policy exception**: the policy covers this situation and says no, but there's a
  case for making an exception (goodwill, a service failure on the company's side).
  The agent doesn't have standing to grant exceptions to a stated rule.
- **Policy gap**: the policy doesn't address this situation at all. The textbook exam
  example is a competitor price-match request when the written policy only covers
  price adjustments *within* the company's own site. Silence is not permission — the
  agent should escalate rather than extrapolate a rule that was never written.

## 6. Encoding this in the system prompt

Few-shot examples in the system prompt work better here than a rule list, because
escalate-vs-resolve is a judgment call and examples pin down the boundary better than
prose. See `examples/escalation-criteria.md` for a worked system-prompt fragment with
paired examples (escalate / resolve) for each of the four triggers above, plus the
multiple-matches case.
