# How the app is tested

What each layer catches, how testing changed on 2026-12-29, and why. Follow this for new work.

## The layers

| Layer | When | What it catches |
| :--- | :--- | :--- |
| `verify` (lint, types, Vitest, build, browser tests) | Every pull request | Known mistakes: rules in the code, data access, dates, and the main flows in a real browser |
| `every-screen.e2e.ts`, part of `verify` | Every pull request | Cut-off text, words broken in the middle, labels that point nowhere, a window that scrolls sideways, and a keyboard focus that something covers, on every page at six sizes, one of them a Galaxy S23 |
| Codex review | Every pull request | Problems in the code that was changed: a missing user check, a missing lock, a missing test |
| Testers | Before each release | What nobody thought of: odd steps, long texts, outages, how it feels to use |
| Live check | After each deploy | Wrong settings, or a database the live app can't reach |

## What changed, and why

On 2026-12-29 every check was green, and testers still found 57 problems. Codex and the tests had reported none of them. The tests were not wrong. They only answered the questions someone had thought of, one bug at a time.

| Change | Why | Trade-off |
| :--- | :--- | :--- |
| **No test may fail at random.** The Tasks test now waits for the save. | A red check that means nothing teaches everyone to ignore red checks. | Finding the cause takes longer than running it again. |
| **One check visits every screen.** | Layout and focus bugs came back on another page each time. axe can't see them. | About 30 seconds more per run, and each new page has to be listed. |
| **Failure tests.** Code that uses the database, email or another service gets a test in which that service fails. | Most serious findings were about something outside the app being slow or down, and every test assumed that it worked. | One or two more tests per feature. |
| **Plant bugs in risky code.** | It is the only way to see what a green run misses. 30 planted bugs showed three gaps. | It takes time, so it is done once for risky code, not on every pull request. |
| **Testers before each release.** | They find what no test asks. | It is slow and costs usage, so it happens once per release. A bug can stay in `dev` for a few days. |

## Rules for new tests

1. **See it fail first.** Undo the fix, or plant the bug, and watch the test turn red. A test that was never red proves nothing.
2. **Wait for what matters, never for time.** After a change, wait until the database has it before a reload. The screen shows many changes before they are saved.
3. **Force the bad timing.** Two calls in `Promise.all` rarely collide. For locks, hold the row or the lock in a transaction (`tests/focus/queries.test.ts`, `tests/calendar/import-queries.test.ts`).
4. **Make a refusal possible to break.** "User B can't restore the task" only counts when the task is archived and could be restored.
5. **A test that fails at random is a bug.** Find the cause. Don't run it again, skip it or add retries.
6. **Test the outage.** Examples: `tests/db/lost-connection.test.ts`, `tests/e2e/database-down.e2e.ts`. Check that nothing typed is lost and that the message says what happened.
7. **Add a new page to `tests/e2e/every-screen.e2e.ts`,** with its open dialogs or states if they have a layout of their own. The check fails until the page is listed.

## The tester round before a release

Before the pull request from `dev` to `main`:

1. Start a local copy of `dev` with made-up data, never the live database.
2. Three testers look at it, each with one area: layout and touch, keyboard and accessibility, and outages and odd steps. New features come first.
3. They check each other's findings, so that only what can be repeated stays on the list.
4. Fix what is clear, in `dev`, each with a test that fails without the fix. Put larger or unclear findings in `scope_release_plan.md` with a short trade-off. Security problems stay out of this public repository until they are fixed.
5. Ask what kind of check would have caught each finding. If one check covers several, add it here.

### The round for 3.0

On 2026-12-30 three testers tried all of 3.0 in Chromium and reported 29 findings, one of them serious. Clear ones were fixed, most with a test that failed before. The rest is in `missing_and_nice_to_have.md`. Not tried: a real phone, a screen reader, Safari and Firefox.

The same day, two testers tried reminders and looked for exposed keys: in the whole git history, pull requests, CI logs, the JavaScript sent to the browser, answers, errors and the server's log. They found none. To repeat it, scan the history with [gitleaks](https://github.com/gitleaks/gitleaks), and build and run the app with made-up values such as `CANARY_1` for every secret setting, then search for that word everywhere the app writes.

Many of them had a few causes in common, so check these for every new form or list:

- **Where is the focus after each way out?** Saved, refused, closed, Undo, and Back. A button that is disabled while saving loses it.
- **Can the message be seen from where the button is?** An error at the top of a long page is as good as none, and a form that is gone can't show one.
- **Does an old form know about everything it would overwrite?** The version it sends has to cover all of it, not only its own row.
- **What happens on the two nights when the clocks change,** and in a time zone other than the event's?
