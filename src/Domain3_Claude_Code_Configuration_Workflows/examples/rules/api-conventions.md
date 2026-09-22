---
paths:
  - "src/api/**/*.ts"
  - "packages/api/src/**/*.{ts,tsx}"
---

# API conventions

Note the brace group in the second pattern: `{ts,tsx}` expands to two patterns.
A rule's whole `paths` list shares a budget of 1,000 expanded patterns.

- Every endpoint validates input with a Zod schema before touching the DB.
- Errors use the standard envelope: `{ error: { code, message, requestId } }`.
- Handlers stay thin — business logic lives in `src/services/`.
- Every route carries an OpenAPI doc comment.
