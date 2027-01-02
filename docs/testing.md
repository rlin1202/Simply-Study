# How the app is tested

What each layer catches, how testing changed on 2026-12-29 and 2026-12-30, and why. Follow this for new work.

## The layers

| Layer | When | What it catches |
| :--- | :--- | :--- |
| `verify` (lint, types, Vitest, build, browser tests) | Every pull request | Known mistakes: rules in the code, data access, dates, and the main flows in a real browser |
| `every-screen.e2e.ts`, part of `verify` | Every pull request | Cut-off text, words broken in the middle, labels that point nowhere, a window that scrolls sideways, and a keyboard focus that something covers, on every page at six sizes, one of them a Galaxy S23 |
| Checks for a whole kind of bug (see below), part of `verify` | Every pull request | The same mistake in a place that nobody looked at |
| Codex review | Every pull request | Problems in the code that was changed: a missing user check, a missing lock, a missing test |
| Testers | Before each release | What nobody thought of: odd steps, long texts, outages, how it feels to use |
| Live check | After each deploy | Wrong settings, or a database the live app can't reach |

## What changed, and why

### 2026-12-29

On 2026-12-29 every check was green, and testers still found 57 problems. Codex and the tests had reported none of them. The tests were not wrong. They only answered the questions someone had thought of, one bug at a time.

| Change | Why | Trade-off |
| :--- | :--- | :--- |
| **No test may fail at random.** The Tasks test now waits for the save. | A red check that means nothing teaches everyone to ignore red checks. | Finding the cause takes longer than running it again. |
| **One check visits every screen.** | Layout and focus bugs came back on another page each time. axe can't see them. | About 30 seconds more per run, and each new page has to be listed. |
| **Failure tests.** Code that uses the database, email or another service gets a test in which that service fails. | Most serious findings were about something outside the app being slow or down, and every test assumed that it worked. | One or two more tests per feature. |
| **Plant bugs in risky code.** | It is the only way to see what a green run misses. 30 planted bugs showed three gaps. | It takes time, so it is done once for risky code, not on every pull request. |
| **Testers before each release.** | They find what no test asks. | It is slow and costs usage, so it happens once per release. A bug can stay in `dev` for a few days. |

### 2026-12-30

Codex approved several pull requests of version 3.0 that had serious bugs, and every test passed. Testers found them later. There were two reasons:

- **Codex reads the changed lines.** It found that one form can be edited while it saves, and the pull request fixed that form. Four other forms had the same bug, and nobody looked at them.
- **Many tests had a single row.** "Delete the calendar" can't show that all calendars are deleted when there is only one.

To see what the tests miss, all 259 filters and locks in `db/queries` were taken out one at a time, and the tests ran each time. 103 of these bugs went unnoticed. 62 of them are caught now. The other 41 do no harm, because another condition covers them. One of the 62 deleted all of a student's calendars instead of one.

| Change | Why | Trade-off |
| :--- | :--- | :--- |
| **`tests/db/only-what-was-asked.test.ts`** gives two students two of everything and compares every row before and after each query that writes. | A forgotten filter does what was asked, and more. | A new column or query that writes needs a line there. |
| **`tests/db/at-the-same-time.test.ts`** makes two requests collide on purpose, with `collide` from `tests/db/race.ts`. | `Promise.all` rarely collides. The test for the limit on reminders passed with its lock removed. | The test has to know what the other request does. |
| **`tests/e2e/forms-while-saving.e2e.ts`** holds the server's answer back and looks for fields that still take a change. | What is typed while saving was lost in four forms. | About a second per form. |
| **`tests/e2e/right-to-left.e2e.ts`** (2026-12-31) opens the month and a note with Arabic and Hebrew text and measures where it starts. | A long Arabic title showed only its end, and lists had their marks on the wrong side. | Two tests. |
| **`tests/e2e/full-account.e2e.ts`** opens every page with as much of everything as the limits allow. | A full calendar held up the server for up to 99 seconds. That was found three times, in three places. | The limit is 5 seconds, so a page that is only a little slow passes. |
| **`tests/e2e/leave-document.e2e.ts`** (2026-12-31) leaves notes and entries: after an edit, untouched, typed offline, on a shared computer, in two browsers, on a full account, and deleted during the first save. | The list jumped to its top, and blank ones stayed behind. | 20 tests. |
| **`tests/e2e/back-with-a-form.e2e.ts`** (2026-12-31) presses Back in every form in a dialog, untouched, filled in and twice in a row, and reloads. | Back is how a phone closes things, and it dropped what was typed. | Five tests per form. |
| **`tests/e2e/translated.e2e.ts`** (2026-12-31) translates a page the way Chrome does, then types a note, runs a session and moves a task. | The live app crashed as soon as something was typed on a translated page. | Three tests. It copies the translator, so try a real one before a release that changes `lib/translated-page.ts` or React. |
| **`tests/e2e/messages.e2e.ts`** (2026-12-31) goes through a page with Tab while a reminder's message is open, and checks larger text and high contrast. | The message hid the focused button, and axe doesn't see that. | Three tests. The contrast is Chromium's imitation. |
| **`tests/e2e/text-selection.e2e.ts`** (2027-01-01) drags out of the text in every editor, to both sides, and out of a field in a dialog. | "Intel" lost its "I", and the first fix broke lists. | Four tests, with Chromium's mouse only. |
| **Weak tests went away or became strict.** Tests that repeat what the types or another test say are deleted. Those that waited a tenth of a second now wait until the other request is blocked. | A test that can't fail costs time and looks like safety. | None found. |

The first three and the one for Back fail when a new query or form isn't listed, and the fourth when a new limit has no rows.

## Rules for new tests

1. **See it fail first.** Undo the fix, or plant the bug, and watch the test turn red. A test that was never red proves nothing.
2. **Wait for what matters, never for time.** After a change, wait until the database has it before a reload. The screen shows many changes before they are saved.
3. **Force the bad timing.** Two calls in `Promise.all` rarely collide. Use `collide` from `tests/db/race.ts`, which fails if nothing had to wait.
4. **Make a refusal possible to break.** "User B can't restore the task" only counts when the task is archived and could be restored.
5. **A test that fails at random is a bug.** Find the cause. Don't run it again, skip it or add retries.
6. **Test the outage.** Examples: `tests/db/lost-connection.test.ts`, `tests/e2e/database-down.e2e.ts`. Check that nothing typed is lost and that the message says what happened.
7. **Add a new page to `tests/e2e/every-screen.e2e.ts`,** with its open dialogs or states if they have a layout of their own. The check fails until the page is listed.

8. **Give a query neighbours.** Next to the row it should find or change, add one that it should not: another of the same student, one just outside the range, and one of another student.
9. **Fix the kind of bug, not the place.** Search for the same mistake elsewhere before the fix is done. If it was in two places or more, write a check that goes through all of them and fails for a new one that isn't listed.
10. **Don't test what can't fail.** A test that repeats the types, a constant or its own mock proves nothing. Ask which change to the code would turn it red.

11. **Never weaken a test to get a green check.** If a test is wrong, say why. A pull request that deletes, skips or loosens an existing test waits for Ryan and lists each one under "Weaker tests". This was added on 2026-12-30, because the same agent can write the code, change its tests and turn on the merge. The trade-off is that a few more pull requests wait.

12. **Give "today" one timezone.** `userPage` is a student in New York, like its browser, so rows about today use `now() AT TIME ZONE 'America/New_York'`. Until 2026-12-31 the account was in UTC, and tests about today failed from 7 PM to midnight in New York.

### Taking out filters and locks

Repeat this for new queries that are risky: replace one `eq(...)` in a `where` with `undefined`, or delete one lock, and run the tests that use the file. If they pass, a test is missing, or the condition isn't needed. Conditions on `user_id` stay even if nothing notices them, because they are the second lock on the door.

It isn't part of `verify`, because 259 test runs take about half an hour.

## Test accounts on your computer

`pnpm db:seed` fills the local Docker database with three students, so that nobody has to sign up and type data in before trying something. Run it again at any time to get the same accounts back. Log in with the username. The password is `simply-study-test` for all of them.

| Username | What the account has | Use it to |
| :--- | :--- | :--- |
| `maya_test` | Something in every part of the app: late, planned and finished tasks, imported and own events, notes, journal, focus sessions, reminders | Try a feature with data around it |
| `ben_test` | A few rows of the same kinds, named "Ben's ...", in another timezone | Check that Maya never sees them, and that Ben never sees Maya's |
| `nia_test` | Nothing | See the empty pages of a new student |

**It is only for this computer.** The live site has no test accounts, so that they don't use up the free limits of Supabase and Vercel.

How it works: `db/seed/students.ts` turns the current time into rows, `db/seed/index.ts` saves them, and `scripts/seed.ts` reads the settings and prints the logins. In one transaction it deletes the three accounts by their ids and creates them again. That is O(n) time and space for n rows.

| Decision | Why | Trade-off |
| :--- | :--- | :--- |
| Delete and create again, instead of changing what is there | The result is the same whatever was clicked before | Changes in these accounts are lost, and you are logged out of them |
| Dates count from today | "Due today" is still true next month | Two runs on different days differ in their dates |
| Ids are made from names | The address of a note stays the same after another run | None found |
| Rows are inserted directly, not through `db/queries` | Those functions can't create the past, such as a task finished last week | The seed has to follow the rules of the app itself. The database checks part of them |
| A password that everyone can read | Nothing to set up | It is only safe because the script refuses a database on another computer. The emails end in `.test`, where no email arrives, so nobody can confirm them on the live site |
| Emails are off in all of them | With Gmail settings, your computer would really send them | Turn them on under Settings or in a reminder to try them |

If the database is off or misses a migration, the script says so and what to run. `pnpm db:migrate` does the same: it prints the message of Postgres and the statement that failed. It uses the same function as `drizzle-kit migrate`, which hides the error. All new migrations run in one transaction, so a failure changes no table. `pnpm db:migrate:live` uses it too. *Trade-off:* one more small file, `db/migrate.ts`, to keep.

A forwarded port, such as an SSH tunnel from `localhost` to a live database, looks like a local one. Don't run it with one open.

A new table with a `user_id` needs rows for Maya and Ben. `tests/db/seed.test.ts` fails until it has some.

## The tester round before a release

Before the pull request from `dev` to `main`:

1. Start a local copy of `dev` and fill it with `pnpm db:seed`. Never use the live database.
2. Three testers look at it, each with one area: layout and touch, keyboard and accessibility, and outages and odd steps. New features come first.
3. They check each other's findings, so that only what can be repeated stays on the list.
4. Fix what is clear, in `dev`, each with a test that fails without the fix. Put larger or unclear findings in `scope_release_plan.md` with a short trade-off. Security problems stay out of this public repository until they are fixed.
5. Ask what kind of check would have caught each finding. If one check covers several, add it here.

### The test sweep before a release

Also before that pull request, go through the tests that changed since the last release:

1. List them with `git diff origin/main...origin/dev -- tests`, with deleted ones and removed lines.
2. For each one, ask which change to the code would turn it red. If there is none, rewrite or delete it.
3. Look for tests that became weaker: a removed or looser assertion, a longer time limit, a skip, a retry, a new exception on a list, or a mock in place of the real thing. Put back what had no good reason.
4. Plant a bug or two in the riskiest new code, and take out filters and locks in new queries, as described above.
5. Fix what you find in pull requests into `dev`, before the release. One that deletes or loosens a test waits for Ryan there too.
6. Write in the release pull request what was changed or deleted. As always, Ryan reviews and merges that one.

This started on 2026-12-30. A rule can't fully stop an agent from weakening a test to get a green check, so the sweep makes it likely that someone notices. It covers only what changed, because going through all tests takes much longer. The trade-off is that a weak test can stay in `dev` until the next release.

### The round for 3.0

On 2026-12-30 three testers tried all of 3.0 in Chromium and reported 29 findings, one of them serious. Clear ones were fixed, most with a test that failed before. The rest is in `missing_and_nice_to_have.md`. Not tried: a real phone, a screen reader, Safari and Firefox.

The same day, two testers tried reminders and looked for exposed keys: in the whole git history, pull requests, CI logs, the JavaScript sent to the browser, answers, errors and the server's log. They found none. To repeat it, scan the history with [gitleaks](https://github.com/gitleaks/gitleaks), and build and run the app with made-up values such as `CANARY_1` for every secret setting, then search for that word everywhere the app writes.

Many of them had a few causes in common, so check these for every new form or list:

- **Where is the focus after each way out?** Saved, refused, closed, Undo, and Back. A button that is disabled while saving loses it.
- **Can the message be seen from where the button is?** An error at the top of a long page is as good as none, and a form that is gone can't show one.
- **Does an old form know about everything it would overwrite?** The version it sends has to cover all of it, not only its own row.
- **What happens on the two nights when the clocks change,** and in a time zone other than the event's?

### The round for reminders in the calendar

On 2026-12-31, before the release after 3.0, the round was small on purpose: one tester instead of three, and only the new parts. That is reminders in the calendar, the "New" menu, planned times on cards and the layout of Upcoming. *Trade-off:* nobody checked the findings a second time, but it used far less.

- **Tried:** only the keyboard, a lost connection while saving, a change to something that another tab deleted, Back with an open form, titles of 160 letters, a phone of 320 pixels in the dark, axe on every new view, and accounts in two timezones. No bug in the app was found.
- **The test sweep** found no test that became weaker. One check was missing: that a reminder marked as done just before its email goes out is left out.
- **Not tried:** a real phone, a screen reader, Safari, Firefox and a real email.

### The round for UI bugs

Later on 2026-12-31, three testers looked at the whole app instead of what was new: everyday use, text and other languages, and accessibility. They found 24 bugs, and 22 were fixed. The rest is in `missing_and_nice_to_have.md`.

- **Why the checks had missed them:** they only see the state that they open, in English, without a translation and without a message over the page. The checks from 2026-12-31 in the table above now open such pages too.
- **Before the release,** three reviewers read all changes together, and a fourth checked the fixes of what they found. Ryan tried a real translator.
- **Not tried:** a real phone, a screen reader, Safari and Firefox.

### The round for the Focus features of 3.1

On 2027-01-01 three testers tried everything new since the last release and reported 16 findings, one of them serious: a tap on a reminder's message went through it while a dialog was open, and ended a session. 13 were fixed, one is only in the docs (a device whose clock is wrong), and two are left: larger text on a phone, and the dots in high contrast.

- **What the checks had missed:** two tabs of the same session, where only one knows of a pause or a new phase. Every test had one tab, or an answer that said "changed" by itself. For a dialog that promises a number, test that the number is what gets saved when another tab was faster.
- **The test sweep** found no test that became weaker. Of 20 bugs planted in the new queries and rules, 18 were noticed. One was harmless, and the other now has a test.
- **Not tried:** a real phone, a screen reader, Safari, Firefox, and a real notification.

### The round for Notes and Journal of 3.1

On 2027-01-01 three testers tried everything new since the last release, all of it together before it was merged, and reported 23 findings, none of them serious. No saved text was lost, and no student could reach another one's rows. 20 were fixed, each with a test that failed before. The rest is small and in `missing_and_nice_to_have.md`.

- **What the checks had missed:** the keyboard focus after something failed or was undone away from the list, answers that got lost after the server had done the work, and a page that Next.js builds again from old data on the way back. `tests/e2e/focus-back.e2e.ts` and `tests/e2e/undo-delete.e2e.ts` go through these now, and `tests/lint/menu-names.test.ts` checks the name of every menu.
- **Codex found one that the testers had missed:** the answer to a save closed a form that had been opened again meanwhile. It was the same in every form in a dialog, so `forms-while-saving.e2e.ts` now opens each of them again while it saves.
- **Not tried:** a real phone, a screen reader, Safari and Firefox.

### The round for flashcards and quizzes

On 2027-01-02, before the pull requests were opened, three testers tried all of 3.2 and a reviewer read its code. They reported about 30 different findings. None lets a student see what belongs to another. Nearly all were fixed, most with a test that failed before, and the rest is in `missing_and_nice_to_have.md`.

- **What the checks had missed:** a long name on a small screen, a text longer than the screen (is its start in view after a press?), a key that is held, the second time a form opens, and a page that is shown again after Back. Each test had used short texts, single presses and the first visit.
- **A click while the app waits for an answer** did nothing until the answer came, and then the app opened its own page. `leave-while-waiting.e2e.ts` covers what ends by opening another page. Add a new action of that kind to its list.
- **Not tried:** a real phone, a screen reader, Safari and Firefox.
