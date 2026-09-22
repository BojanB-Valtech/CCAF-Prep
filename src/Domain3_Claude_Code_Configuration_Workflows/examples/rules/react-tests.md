---
paths:
  - "**/*.test.tsx"
---

# React component tests

The case a subdirectory CLAUDE.md cannot express. These files live in every
package — `packages/web/src/components/`, `packages/admin/src/views/`, and
whatever package gets added next month. Scoping by location would mean one
CLAUDE.md per directory, duplicated and drifting, plus a new one every time
someone adds a folder. One glob covers all of it and keeps covering it.

Note `**/` at the front: a bare `*.test.tsx` would match the project root only.

- Testing Library, never Enzyme. Query by role or label, never by test id.
- No shallow rendering. Render the component with its real children.
- Assert on what the user sees, not on component internals or state.
- One `await findBy*` beats a `waitFor` wrapping a `getBy*`.
