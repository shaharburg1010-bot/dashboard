#!/usr/bin/env python3
"""Push guard. Runs before every Bash command that holds a "git push", also as "git -C <folder> push".

Shahar, 23.12.2026: updates of the DASHBOARD go up without asking him. Only the dashboard: a push of any other
repo from here asks him, as since 5.12.2026. In the dashboard he is still asked about what can lose something:
a force push, deleting a branch, the prices branch, or a change to the files that keep his data in sync.
A dashboard push chained to other commands gets no decision here: the usual auto mode check looks at all of it.
"""
import json, os, re, subprocess, sys

DASH = "/home/shahar/code/dashboard-dev"
RISKY = {"sync.js", "serverdrive.js", "server/store.mjs", "server/app.mjs"}
PUSH = re.compile(r"\bgit((?:\s+-\S+(?:\s+[^\s;&|-][^\s;&|]*)?)*)\s+push\b([^;&|\n]*)")


def say(decision, reason):
    print(json.dumps({"hookSpecificOutput": {"hookEventName": "PreToolUse", "permissionDecision": decision,
                                             "permissionDecisionReason": reason}}))
    sys.exit(0)


def folder_of(m, cmd, cwd):
    """The folder a push runs in: the current one, then any "cd" before it, then "-C"."""
    here = cwd
    steps = re.findall(r"(?:^|[;&|(\n])\s*cd\s+([^\s;&|)]+)", cmd[:m.start()]) + re.findall(r"-C\s+(\S+)", m.group(1))
    for s in steps:
        here = os.path.join(here, os.path.expanduser(s.strip("\"'")))
    return os.path.realpath(here)


def main():
    data = json.load(sys.stdin)
    cmd = re.sub(r"\\\n", " ", (data.get("tool_input") or {}).get("command", ""))
    cmd = re.sub(r"\s*\d*>&\d", "", cmd)
    if not re.search(r"\bgit\b[^;&|\n]*\bpush\b", cmd):
        return
    pushes = list(PUSH.finditer(cmd))
    cwd = data.get("cwd") or os.environ.get("CLAUDE_PROJECT_DIR") or os.getcwd()
    if not pushes:
        if re.search(r"\bgit\s+(-\S+\s+\S+\s+)*(commit|log|grep|add|stash)\b", cmd):
            return
        say("ask", "Cannot check the push: Shahar approves")
    if any(folder_of(m, cmd, cwd) != DASH for m in pushes):
        say("ask", "Push outside the dashboard: Shahar approves")
    for m in pushes:
        if re.search(r"(^|[\s\"'])(--force\S*|--delete|--mirror|--prune|-[a-zA-Z]*[fd][a-zA-Z]*(?=[\s\"']|$)|\+\S|\S*:\S)", m.group(2)):
            say("ask", "Force push or branch delete: Shahar approves")
        if "prices" in m.group(2):
            say("ask", "The prices branch belongs to a GitHub Action")
    r = subprocess.run(["git", "-C", DASH, "diff", "--name-only", "@{u}..HEAD"], capture_output=True, text=True)
    if r.returncode:
        say("ask", "Cannot check the push: Shahar approves")
    if RISKY & set(r.stdout.split()):
        say("ask", "The push changes how the dashboard data is saved: Shahar approves")
    if re.fullmatch(r"git( +-C +[^\s;&|]+)? +push( +[\w./=@-]+)*( *\| *(tail|head)( +-n)?( +-?\d+)?)?", cmd.strip()):
        say("allow", "Plain dashboard push (Shahar, 23.12.2026)")


try:
    main()
except SystemExit:
    raise
except Exception as e:
    say("ask", "The push guard failed: " + type(e).__name__)
