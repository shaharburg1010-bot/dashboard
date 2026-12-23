#!/bin/bash
# Push guard. Runs before every Bash command that holds a "git push", also as "git -C <folder> push".
# Shahar, 23.12.2026: fixes go up without asking him. He is asked only about what can lose something:
# a force push or deleting a branch, and (in the dashboard) a change to the files that keep his data in sync.
# A push chained to other commands gets no decision here: the usual auto mode check looks at all of it.
ask(){ echo "{\"hookSpecificOutput\":{\"hookEventName\":\"PreToolUse\",\"permissionDecision\":\"ask\",\"permissionDecisionReason\":\"$1\"}}"; exit 0; }
allow(){ echo '{"hookSpecificOutput":{"hookEventName":"PreToolUse","permissionDecision":"allow","permissionDecisionReason":"Plain push (Shahar, 23.12.2026)"}}'; exit 0; }
dash=/home/shahar/code/dashboard-dev
risky='^(sync\.js|serverdrive\.js|server/store\.mjs|server/app\.mjs)$'
cmd=$(jq -r '.tool_input.command // empty')
# Join continued lines and drop "2>&1", so that each push is one piece up to ; & or |
flat=$(printf '%s' "$cmd" | sed -e ':a' -e '/\\$/{N;s/\\\n/ /;ba' -e '}' -e 's/[0-9]*>&[0-9]//g')
pushes=$(printf '%s\n' "$flat" | grep -oE 'git( -C [^ ;&|]+)? push[^;&|]*')
[ -n "$pushes" ] || exit 0
printf '%s\n' "$pushes" | grep -qE -- "push.*[[:space:]\"'](--force|--delete|--mirror|--prune|-[a-zA-Z]*[fd][a-zA-Z]*([[:space:]\"']|\$)|\+|:[^[:space:]])" \
  && ask "Force push or branch delete: Shahar approves"
# Which folder is pushed: the one after -C, or the project folder
dir=$(printf '%s\n' "$pushes" | head -1 | sed -nE 's/^git -C ([^ ]+) push.*/\1/p')
[ -n "$dir" ] || dir="${CLAUDE_PROJECT_DIR:-.}"
if [ "$(realpath -m "$dir")" = "$dash" ] || printf '%s' "$flat" | grep -q 'dashboard-dev'; then
  files=$(git -C "$dash" diff --name-only '@{u}..HEAD' 2>/dev/null) || ask "Cannot check the push"
  printf '%s\n' "$files" | grep -qE "$risky" && ask "The push changes how the dashboard data is saved: Shahar approves"
  printf '%s\n' "$pushes" | grep -q 'prices' && ask "The prices branch belongs to a GitHub Action"
  # One plain push, optionally with its output cut by tail or head
  plain='^git( -C [^ ;&|]+)? push( [A-Za-z0-9_./:=@-]+)*( 2>&1)?( \| (tail|head)( -n)?( -?[0-9]+)?)?$'
  [[ "$cmd" =~ $plain ]] && allow
fi
exit 0
