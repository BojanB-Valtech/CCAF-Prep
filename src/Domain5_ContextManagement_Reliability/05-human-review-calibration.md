# Task 5.5 — Human review workflows and confidence calibration

**Knowledge tested:** aggregate accuracy figures (e.g. "97% overall") that mask poor
performance on a specific document type or field; stratified random sampling as the
method for measuring error rates within high-confidence extractions and catching
error patterns aggregate metrics don't surface; field-level confidence scores, and
why they need to be calibrated against a labeled validation set before being trusted;
validating accuracy broken out by document type and by field before reducing human
review on the strength of a high-confidence score.

**Skills tested:** implementing stratified random sampling over high-confidence
extractions on an ongoing basis, not just at launch, to keep measuring error rate and
catch new failure patterns; breaking accuracy figures down by document type and by
field to confirm performance holds everywhere before trusting the aggregate;
generating field-level confidence scores from the model and calibrating the review
threshold against a labeled set rather than trusting the model's own scale; routing
low-confidence or internally-contradictory extractions to human review first, given
reviewer capacity is finite.

Like 5.2, this is a measurement-and-process design question, not something with SDK
behavior to run — so it's prose with a worked numeric example.

---

## 1. Why "97% accurate" can still be a bad system

A single aggregate accuracy number is an average, and an average hides variance. The
canonical failure: a document-extraction system reports 97% field accuracy overall,
which sounds safe to automate — but that 97% is a blend of near-100% on the document
type that makes up 90% of volume and a much worse number on a rarer type.

```
Aggregate:        97% (looks safe to automate)

By document type:
  Standard invoice  (90% of volume)   99.1%
  Foreign-currency invoice (7%)       94.0%
  Handwritten receipt (3%)            61.0%   <-- hidden by the aggregate
```

Automating on the strength of the 97% figure alone would mean the 61%-accurate
segment gets the *least* scrutiny, precisely because its poor performance is diluted
into a number that looks fine. The fix is refusing to trust an aggregate until it's
broken down by the dimensions that plausibly vary — document type here, but the same
applies to field: a field that's easy to extract (invoice total) can sit at 99% while
a field that's genuinely ambiguous (payment terms, freeform notes) sits much lower
inside the same aggregate.

## 2. Validate by document type and field before reducing review

Before cutting human review on the strength of a confidence threshold, confirm the
threshold performs consistently across every document type and field the system
actually sees in production — not just the types that dominate the sample used to
pick the threshold in the first place. A threshold tuned mostly on standard invoices
will look great and still miss the handwritten-receipt problem in §1, because that
segment barely influenced the tuning.

## 3. Stratified random sampling

Sampling *high-confidence* extractions specifically (not the whole population) and
stratifying the sample across document type and field is how the segment in §1 gets
caught in the first place, and how new failure patterns get caught as they emerge
after launch — this isn't a one-time validation step, it runs on an ongoing basis. A
plain random sample over all extractions would still be dominated by the 90%-volume
segment; stratifying guarantees the rare segment gets sampled at a rate proportional
to how much scrutiny it needs, not proportional to its share of volume.

```
Sampling plan (illustrative):
  Standard invoice          sample 1 in 200 high-confidence extractions
  Foreign-currency invoice  sample 1 in 50
  Handwritten receipt       sample 1 in 10   <-- smaller volume, higher sample rate
```

## 4. Field-level confidence, calibrated

A model can output a confidence score per extracted field, but that score is only
useful once it's been checked against a labeled validation set — i.e., does "0.9
confidence" actually correspond to ~90% correct on held-out labeled examples, or does
the model's scale run hot (0.9 really means 70% correct) or cold? Calibration is what
turns a self-reported number into a number you can set a review threshold against.
This is the same caution as task 5.2's point about self-reported confidence in a
conversational agent — the score is only trustworthy after external validation, never
on its own say-so.

Once calibrated, the review threshold is set per field, not globally, because
different fields calibrate differently (an amount field's 0.9 and a freeform-notes
field's 0.9 are not equally reliable even after calibration, since the underlying
extraction task is a different kind of hard).

## 5. Routing to review with finite reviewer capacity

Given reviewers can't check everything, route by:

1. **Low confidence** (below the calibrated threshold for that field).
2. **Internal contradiction** — e.g. a stated total that doesn't match the sum of
   line items, or two fields on the same document implying different values —
   regardless of each individual field's confidence score, since the contradiction
   itself is evidence something is wrong even if no single field looks uncertain.
3. Everything else (high confidence, internally consistent) proceeds automatically,
   subject to the ongoing stratified sampling in §3 catching drift.

The ordering matters: a document that is individually high-confidence on every field
but internally contradictory should still be routed to review, because per-field
confidence can't see across fields to notice the contradiction.
