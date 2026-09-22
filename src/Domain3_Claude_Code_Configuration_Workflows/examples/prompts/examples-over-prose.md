# Examples instead of prose

## The problem

> clean up the phone numbers in the import script

Interpreted three different ways across three sessions: stripped punctuation
once, converted to E.164 once, and rejected malformed rows once.

## The fix

Same request, with the transformation demonstrated:

```text
Normalize phone numbers in the import script. Expected transformations:

  <examples>
  <example>+1 (555) 123-4567   →  +15551234567</example>
  <example>555.123.4567        →  +15551234567</example>
  <example>(555) 123-4567 x9   →  +15551234567;ext=9</example>
  <example>""                  →  null</example>
  <example>"not a number"      →  null, and log a warning</example>
  </examples>

Write these as test cases first, then implement until they pass.
```

Five examples, deliberately diverse: two happy paths in different input formats,
an extension, an empty string, and unparseable input. The docs' three criteria
are relevant, diverse, structured — `<example>` tags are the structured part, so
Claude can tell examples from instructions.

The last line folds in task 3.5 §2: the examples double as the test suite, so
the loop closes without you.

## The edge-case variant

When a specific bug needs fixing, the bug report *is* the example set:

```text
The migration drops rows where legacy_id is null. It should keep them.

  { id: 1, legacy_id: 42 }    →  { id: 1, legacy_id: 42 }
  { id: 2, legacy_id: null }  →  { id: 2, legacy_id: null }
  { id: 3 }                   →  { id: 3, legacy_id: null }

Add these three as test cases, confirm the middle two fail, then fix.
```

The third row carries the real information: a missing key and an explicit null
have to converge. "Handle nulls properly" never says that.
