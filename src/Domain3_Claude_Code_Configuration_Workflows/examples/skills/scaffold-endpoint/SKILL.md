---
description: Scaffold a REST endpoint with handler, schema, and test
argument-hint: "[resource] [method]"
arguments: [resource, method]
allowed-tools: Write, Read, Glob
---

Scaffold a $method endpoint for $resource.

Create three files, following the conventions already in src/api/:

- `src/api/$resource.ts` — the handler
- `src/schemas/$resource.ts` — the request/response schema
- `tests/api/$resource.test.ts` — one happy path, one validation failure

Read an existing endpoint first and match its structure.

If $resource or $method is empty, ask which to scaffold before writing
anything — `argument-hint` only shows a hint during autocomplete, it does
not collect missing arguments for you.

---

Two things to notice:

`arguments: [resource, method]` declares names, so `$resource` and `$method`
map to the first and second argument. Without it you would write `$0` and
`$1` — and note `$0` is the FIRST argument, unlike shell.

`allowed-tools: Write, Read, Glob` pre-approves those three so scaffolding
runs without an approval prompt per file. It does not prevent this skill from
running Bash. Add `disallowed-tools` for that.
