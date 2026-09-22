---
paths:
  - "terraform/**/*"
---

# Terraform conventions

Scoped to a subtree, so a `terraform/CLAUDE.md` would also work. The rule form
wins on discoverability — every convention in the repo sits under
`.claude/rules/` instead of being scattered through the tree — and on
precision: a `terraform/CLAUDE.md` would also load for a README or a shell
script in that directory.

- Never `-auto-approve`. Every plan is reviewed by a second person.
- Every resource carries the standard tag block: `owner`, `cost-center`, `env`.
- State lives in the remote backend. No local `.tfstate`, ever.
- Module versions are pinned to an exact version, not a range.
