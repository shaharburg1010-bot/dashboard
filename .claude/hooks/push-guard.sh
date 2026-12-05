#!/bin/bash
# Push guard (Shahar, 5.12.2026). Runs before every "git push".
# Only docs in the push -> allow without asking.
# Anything else (code, settings, force, other branch, chained command) -> ALWAYS ask Shahar,
# even in auto mode. Argument 1: regex of the paths that count as docs in this project.
docs_pattern="${1:-^(docs/.*|CLAUDE\.md)$}"
ask(){ echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"ask\",\"permissionDecisionReason\":\"$1\"}}"; exit 0; }
allow(){ echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"Push carries only docs files"}}'; exit 0; }
cmd=$(jq -r '.tool_input.command // empty')
echo "$cmd" | grep -q 'git push' || exit 0
echo "$cmd" | grep -qE '^git push( |$)' || ask "Push inside a longer command: Shahar approves"
echo "$cmd" | grep -qE '&&|\|\||;|\||--force|-f( |$)|--delete|\+|prices' && ask "Unusual push: Shahar approves"
cd "${CLAUDE_PROJECT_DIR:-.}" || ask "Cannot check the push"
upstream=$(git rev-parse --abbrev-ref '@{u}' 2>/dev/null) || ask "Cannot check the push"
files=$(git diff --name-only "$upstream"..HEAD)
[ -z "$files" ] && allow
echo "$files" | grep -qvE "$docs_pattern" && ask "Push includes code: Shahar approves"
allow
