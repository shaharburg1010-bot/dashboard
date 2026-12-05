#!/bin/bash
# Push guard (Shahar, 5.12.2026):
# A push that carries only docs goes through without asking.
# Anything else (app code, dashboard, settings) falls back to the normal
# permission prompt. When in doubt, this script stays silent, and silence = ask.
#
# Argument 1: regex of the paths that count as docs in this project.
docs_pattern="${1:-^(docs/.*|CLAUDE\.md)$}"

cmd=$(jq -r '.tool_input.command // empty')

# Only a plain, single "git push" (no chaining, no force, no other branch tricks).
echo "$cmd" | grep -qE '^git push( |$)' || exit 0
echo "$cmd" | grep -qE '&&|\|\||;|\||--force|-f( |$)|--delete|\+|prices' && exit 0

cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
upstream=$(git rev-parse --abbrev-ref '@{u}' 2>/dev/null) || exit 0
files=$(git diff --name-only "$upstream"..HEAD)
[ -z "$files" ] && exit 0

# Any file outside the docs list -> ask.
echo "$files" | grep -qvE "$docs_pattern" && exit 0

echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"Push carries only docs files"}}'
