#!/usr/bin/env bash
# Task 3.6 — PR review producing machine-parseable findings.
#
#   ./review.sh 123
#
# Note --bare: the run loads none of the host's hooks, MCP servers, plugins or
# CLAUDE.md, so it behaves the same on every machine and a fork's committed
# .claude/settings.json is not executed. Context comes back in explicitly via
# --append-system-prompt-file. See section 3 of ../../06-cicd-integration.md
# for why that is a trade-off rather than a free win.
set -euo pipefail

PR="$1"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Prior findings so a re-run after new commits doesn't repeat itself.
gh pr view "$PR" --json comments \
  --jq '[.comments[] | select(.author.login == "github-actions")] | map(.body)' \
  > prior-findings.json

gh pr diff "$PR" | claude -p --bare \
  --permission-mode dontAsk \
  --allowedTools "Read" \
  --append-system-prompt-file "$HERE/review-criteria.md" \
  --output-format json \
  --json-schema "$(cat "$HERE/finding-schema.json")" \
  "Review this diff against the criteria in your system prompt.

   Findings reported on earlier runs are in ./prior-findings.json. Read it
   first. Report ONLY findings that are new, or that were reported before and
   are still unaddressed — mark which with the status field. If a prior
   finding has been fixed in this diff, omit it entirely." \
  > result.json

# Structured output is in .structured_output, NOT .result.
jq '.structured_output.findings' result.json > findings.json

# Cost tracking comes free with --output-format json.
echo "review cost: \$$(jq -r '.total_cost_usd' result.json)"

# Fail the job on blockers; post the rest as comments.
if [ "$(jq '[.[] | select(.severity == "blocker")] | length' findings.json)" -gt 0 ]; then
  echo "blocking findings:" && jq -r '.[] | select(.severity=="blocker")
    | "\(.file):\(.line) [\(.category)] \(.summary)"' findings.json
  exit 1
fi
