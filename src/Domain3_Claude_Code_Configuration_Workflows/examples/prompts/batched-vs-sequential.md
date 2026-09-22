# One message or several?

## Interacting — send them together

Fixing one changes the right answer for another, so a sequence decides each
question on incomplete information.

```text
Three issues in the upload handler, and they interact — please read all three
before changing anything:

1. Retries have no backoff, so a failing S3 endpoint gets hammered.
2. The 30s timeout is shorter than the p99 upload, so slow uploads are retried
   rather than allowed to finish.
3. Partial uploads aren't cleaned up, so retries leave orphaned objects.

Fixing (1) alone changes what timeout is correct in (2), and any retry design
determines what (3) has to clean up. Propose one design covering all three,
then implement it.
```

Fix the retries first in isolation and you may pick a backoff the timeout change
then has to undo.

## Independent — one at a time

No interaction, so batching only makes a bigger diff to review and gives each fix
less attention.

```text
Fix the typo in the error message on line 42 of src/upload.ts.
```

…then the next one, in its own turn.

## The documented hard stop

The exam's batch-vs-sequential rule isn't in the docs, but this is:

> If you've corrected Claude more than twice on the same issue in one session, the
> context is cluttered with failed approaches. Run `/clear` and start fresh with a
> more specific prompt that incorporates what you learned. A clean session with a
> better prompt almost always outperforms a long session with accumulated
> corrections.

So sequential correction has a limit of **two attempts**. A third correction is
the wrong move; `/clear` plus one consolidated prompt is the right one. Two
failures usually mean the problems were interacting after all.
