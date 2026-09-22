---
paths:
  - "**/*.test.ts"
  - "tests/**/*"
---

# Testing conventions

Loads only when Claude reads a test file, so the ~180 lines this stands in for
cost nothing during a session that never opens one.

- Vitest, not Jest. `describe` / `it`, never `test`.
- One assertion concept per `it`; name it after the behaviour, not the function.
- No snapshot tests for anything a human has to read.
- Fixtures go in `tests/fixtures/`, never inline in a spec over 20 lines.
