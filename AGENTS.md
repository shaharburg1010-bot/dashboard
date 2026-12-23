# Working on this repo (for Claude and any other agent)

This is Shahar's personal dashboard: a web app on GitHub Pages
(https://shaharburg1010-bot.github.io/dashboard) plus a small sync service on his server.
You own both the data and the code. Shahar is not a programmer: explain changes to him in plain Hebrew.

## Two kinds of work
| Shahar asks for | What you change | How |
|---|---|---|
| A different number, task, debt, holding, plan | Data | HTTP calls to the sync service. Read `server/API.md` first |
| A different screen, order, label, new tile | Code | Edit files here, test, push. See below |

Showing something new always needs both: the data in the place the screen reads, and screen code that reads it.

## Every code task: goal, check, tools (Shahar, 5.12.2026)
Before a task that writes or changes code (not a data-only change), write Shahar three short lines in Hebrew and wait for his OK or correction:
- **Goal:** what works at the end, in a user's words.
- **How we check:** what counts as success (what he sees on the screen, no console errors, tests pass).
- **Tools:** what you will run to check it yourself (tests, a local run, a screenshot).

Do not say "done" before the check ran and passed; show him what ran and what came out. A short quality remark from Shahar ("confusing, make it simpler") is enough to improve on, without him explaining how.
Before a big change (rewrite, new library, new data shape, money or price logic), first save the current version's output on fixed inputs and check the new version returns exactly the same. Any difference: stop and explain it to Shahar; never edit the check to make it pass.

## The data-first rule (Shahar, 27.11.2026) — applies to EVERY dashboard change
Content must be data, never code. Every list on a page (items, names, schedules, groups, photos, texts that
Shahar may want to change) is read from the stored data, and adding, removing or editing an item is done with a
`dashboard-inbox` file (see `inbox.js`) or `POST /v1/set` — no edit in this repo, no Git, no push.
Code holds only behaviour and layout: how a field is shown, defaults for missing fields, validation.
Before you build or change a page, ask: "Could Shahar later ask to add/remove/change this without a code change?"
If the answer is no, move it into the data first. Example: the plants page (`plants.js` header).

## Hard rules
1. **The repo is public.** Never commit personal data: amounts, holdings quantities, names, keys, tokens, screenshots.
   Data lives only in the SQLite file on the server.
2. **Never push with failing tests.** `node --test tests/*.test.js` must end with `fail 0`.
3. **Never force-push, never rewrite history, never push to the `prices` branch** (a GitHub Action owns it).
4. **Do not edit `sync.js`, `serverdrive.js`, `server/store.mjs` or `server/app.mjs` without asking Shahar.**
   They decide how changes merge. A mistake there loses data on every device.
5. **Never write to the `dash_*` tables directly**, and never touch `dashboard-ai-keys.json`.
6. One change per commit, with a message saying what Shahar will see differently.
7. **Approvals (Shahar, 5.12.2026):** reading and editing files, tests and local commits need no approval.
   Since 23.12.2026 a normal push goes through on its own, with code too, once the tests pass. Only a force push, deleting
   a branch, or a change to `sync.js`, `serverdrive.js`, `server/store.mjs`, `server/app.mjs` asks. Sending and deleting also ask. Rules in `.claude/settings.json`, the push check in
   `.claude/hooks/push-guard.py`. Run `git push` as its own command, not chained.

## Where things are
| File | Role |
|---|---|
| `legacy.js` | All screens. `financePageHTML` builds the finance page; `shortTotal`, `mediumTotal`, `longTotal` at the top define the three ranges |
| `styles.css`, `finance.css` | Styling (finance page has its own file) |
| `model.js` | Maps screen state to stored items. `LISTS` = lists synced item by item; everything else is a block |
| `sections.js` | Which area (tasks, debts, finance, leisure, spending, diet) each piece of data belongs to |
| `prices.js`, `tools/`, `.github/workflows/prices.yml` | Prices without AI. Tickers to fetch: `prices.config.json` plus every paper in the data (`withDataTickers` in `tools/fetch-prices.mjs`, on the server) |
| `boot.js` | Connects screens to sync |
| `sw.js` | Offline copy of the app on each device |
| `server/` | The sync service. `README.md` (install), `API.md` (data contract) |
| `tests/` | Node tests |

`legacy.js` is plain old-style JavaScript (`var`, string-built HTML). Keep that style inside it.
Always pass user text through `esc()` when building HTML.

## One design for every page (Shahar, 23.12.2026)
Every page looks like the home page. A subject is one coloured area (`.panel` / `.fb-tile` / `.h-area`, colour from `PAGE_TINT`)
with a white box inside. What is long or rarely needed is folded (`foldAttr(key)`), adding is a closed "+ ..." line (`addFold`),
and drag handles and ✕ marks appear only after "עריכה" (`editBtn`). No stars, no "how to use" texts anywhere, no explanations under headings, no loud red.
The finance page is the exception to folding (Shahar, 23.12.2026): everything there is always open, each range appears once,
and there is no prose or principles, only what there is and the planned actions (`financePlanHTML`).
The price levels of a stock are part of its row in the portfolio (`holdRowFn`): one line per paper (today, total, price, value, share), and a tap opens the entry price, gain and levels. This is the only fold on the page.

## The home page (24.12.2026)
Order: היום (calendar + tasks), כדאי לטפל, מה מחכה לי, אנשים, ללמוד, גוף, פיננסים, גיחות, other pages. Finance is always an area of its own (Shahar).
An area with nothing in it is not drawn. A number that is not current says how old it is ("לשקול", "17 ימים בלי רישום"), never poses as today's.
The calendar comes from the `agenda` block (`homeAgenda` in `content.js`), copied by a service on the server; the app only reads it.
`agendaHide` = titles to leave out, `trips` = what is booked and what is open for the trip that starts on a date.

## Rules of use (user test of 24.12.2026)
- Nothing disappears without a way back: every delete, "done" or one-tap add goes through `removeWithUndo` or `toast(text, 'ביטול', fn)`.
  Undo puts back only that item, never a saved copy of the whole state (a sync may have brought newer data).
- A redraw never loses what is being typed: open "+ ..." forms and the fields in `KEEP_FIELDS` are restored by `render`. A commit on blur goes through `onLeave`,
  so the tap that left the field still works.
- After "הוסף" call `formDone`: the form stays open and empty. A missing field is marked with `badField`, never ignored silently.
- An item that lands on another page says so (`wentTo`).

## Changing a screen: the steps
1. `cd ~/dashboard && git pull`
2. Make the change. Keep it small.
3. **Bump `VERSION` in `sw.js`** (`dash-app-v21` -> `dash-app-v22`). Without this, phones keep showing the old screens.
   If you added a new file the app loads, add it to `FILES` there too.
4. If you changed logic (not only layout), add or update a test in `tests/`.
5. `node --test tests/*.test.js` -> must show `fail 0`.
6. `git add -A && git commit -m "..." && git push`
7. GitHub Pages publishes within a few minutes. Tell Shahar to close and reopen the app (twice if needed).
8. If you changed anything under `server/`: `systemctl --user restart dashboard-sync`, then
   `curl -s http://127.0.0.1:8787/v1/health`.

## If something breaks after a push
- `git revert <commit> && git push` (and bump `VERSION` in `sw.js` again). Do not try to patch forward under pressure.
- Data damaged: `GET /v1/history/<area>` keeps the last 30 writes. Show Shahar the old and the new before restoring.

## Checking your work without a phone
- Logic: the tests.
- A screen: `legacy.js` cannot be opened without a browser. If you have one, serve the folder
  (`npx serve .` or `python3 -m http.server`) and look. If not, say so to Shahar and ask him for a screenshot after the push.
