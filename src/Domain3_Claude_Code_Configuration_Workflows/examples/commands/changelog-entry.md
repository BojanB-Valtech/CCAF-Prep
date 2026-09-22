---
description: Draft a CHANGELOG entry from the staged diff
argument-hint: "[version]"
allowed-tools: Bash(git diff:*), Bash(git log:*), Read
---

Draft a CHANGELOG entry for version $0 from the staged changes.

Current staged diff: !`git diff --cached --stat`

Group by Added / Changed / Fixed. One line per user-visible change; skip
refactors nobody outside the repo would notice.

Note on `allowed-tools` above: it removes the approval prompt for those git
reads. It does NOT stop this command from using Write or Bash(rm). See §5 of
../../02-commands-and-skills.md.
