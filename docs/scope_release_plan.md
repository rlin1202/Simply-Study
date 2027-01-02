# Simply Study — Scope & Release Plan

**Goal:** Study web app that any student can sign up for, with no community features: everyone sees only their own data. Use it to track deadlines, plan days, manage tasks, set reminders, focus, take notes, and journal.  
**Budget:** $0/month on permanent free tiers, plus a domain name if email moves to Resend.

## Hard Engineering Guardrails
- **Data Access:** All Drizzle queries live in `db/queries/` and require `userId`. ESLint blocks raw `db` imports outside `db/**` and `tests/**`.
- **Supabase Lockdown:** Never use `@supabase/supabase-js` for DB queries (`auth.uid()` is empty with Better Auth). Enable RLS with zero public policies on all `public` tables. *(The only exception, if files are ever added: one server-only module strictly for Supabase Storage.)*
- **Isolation Tests:** Every API route and Server Action must have a test verifying User B cannot read or mutate User A's rows.
- **Migrations & CI:** Use versioned migrations (`drizzle-kit generate` + `migrate`), never `drizzle-kit push`. CI must pass `typecheck`, `lint`, `test`, and Playwright E2E against Docker Postgres. Agents never receive production DB credentials.

---

## v1 — Barebones Test (Released)
*Ship a reliable daily loop: import deadlines → manage tasks → focus → take notes/journal.*

- **Auth:** Self-hosted Better Auth (`@better-auth/drizzle-adapter`), lazy `user_profiles` upsert. Anyone can sign up.
  - Google, GitHub, or email and password. Signing in with a password takes the username or the email.
  - Everyone has a first name, last name and unique username. Google and GitHub users choose theirs at `/welcome` after their first sign-in.
  - No account works before its email is verified. Unverified sign-ups are deleted after 24 hours or when the same email signs up again.
  - The answers to sign-up and "Forgot password?" are the same for every email, with or without an account. Attempts are limited per network, account and inbox, and counted in Postgres.
- **Home:** The start page. Shows the focus session or the last Ready-to-Resume note, past due tasks, today and those of the next 7 days that have something on them, the 3 newest notes and the newest journal entry. Since 3.0 it also lists the reminders of today. It only reads, except for Done on a reminder, and Done and New date on late tasks.
  - **Done and New date (added 2026-12-29):** each past due task has both. New date offers today, tomorrow, next week or any day from today on. The menu of a late card on the Taskboard has the three quick dates too. Everything can be undone for 10 seconds. The app never moves, archives or deletes a late task by itself.
    - *Trade-off:* Home now changes data, so it needs error messages, Undo and tests of its own.
    - *Trade-off:* a new date has no time. The old time belonged to the old deadline and could make "Today" past due again at once. Whoever needs a time sets it with Edit on the Taskboard.
    - *Trade-off:* a finished task goes to the top of Complete, and Undo puts it at the top of its old column, because its old place isn't kept.
    - *Two open tabs:* the update only runs while the task is open and its deadline is still the one the student saw, and says so otherwise. *Trade-off:* Done doesn't check what another tab did. Its Undo does since 2026-12-31, and is refused if the task has left Complete.
- **Taskboard:** Cards (title, Markdown description, color-token tags, optional `due_date`/`due_at`), `todo` → `in_progress` → `done` workflow, optional sub-task checklists.
- **Calendar & `.ics` Upload:**
  - Pulls dated tasks + one-time `.ics` file upload with preview checklist.
  - **Upcoming (added 2026-12-29):** the days from today to 30 days ahead that have an event or an open task, whichever month is open. Empty days, finished tasks and what is already over are left out.
    - *Trade-off:* 30 days covers about a month of deadlines and keeps the list short, but an exam further away only shows in the month. A longer view would mostly repeat weekly lectures.
    - *Trade-off:* an event over several days is listed once, on its first day still ahead, with its last day. A long break would otherwise push the deadlines out of the first five days.
    - *Trade-off:* each visit to the page, and each change of month, runs three more small queries.
    - Home shows the same list with 7 days, also without an empty Today, so both pages always look and work the same. *Trade-off:* clicking a task there opens its day in the calendar and no longer the Taskboard, which is one click further.
  - **Past due and over (added 2026-12-29):** an open task whose deadline has passed says "Past due" here too, as on every other screen, and one line above Upcoming counts all of them. An event that has passed turns grey and says "Over".
    - *Trade-off:* only tasks can be past due. An event has no "done", so the app can't know whether anything was left to do. A deadline from Canvas that was never added to the tasks still passes quietly.
    - *Trade-off:* over events lose the color of their calendar in the month. The day's list still shows it.
    - *Trade-off:* on a phone the bars in the month don't show what is past due, because a color alone must not say it. The day's list and the line above Upcoming do.
    - Home and Focus list the most recently late task first. *Trade-off:* on Home very old tasks end up behind "more past due", but they no longer hide what became late today.
  - Dedupe key: `(user_id, calendar_source_id, ics_uid, recurrence_id)` (`recurrence_id` defaults to `''`).
  - Imported events are **read-only**; edits happen on the linked `tasks` row.
  - Re-upload prompts **"Update existing calendar"** or **"Import as new calendar"**. Updating compares the event's old date to the task's due date: untouched tasks move, user-edited tasks stay put, soft-deleted events stay deleted unless toggled.
  - **Hide rule:** Hide an imported event *only* if its linked task is unarchived AND has the same deadline as the event. With another date, both show: the event is the teacher's deadline and the task is the student's plan. *Trade-off:* one piece of work can appear twice, but the original deadline is never lost, and no new column is needed. (Changed 2026-12-29. Before, any due date hid the event.)
  - **v1 restriction:** Disallow converting recurring events or modified occurrences (`rrule IS NOT NULL OR recurrence_id <> '' OR master_event_id IS NOT NULL`) into tasks.
  - Note in UI: raw Canvas `.ics` feeds can lag up to 24h and omit ungraded To-Do items.
- **Notes (Minimal):** Flat notes, stored as Markdown and written with formatting buttons (headings, bold, italic, underline, lists, checklists, links), with debounced autosave ("Saving…" / "Saved") and `localStorage` backup (`content_version` optimistic concurrency).
- **Journal (Minimal):** Auto-dated, auto-numbered entries (`Entry #1, #2, …`), total count via `COUNT(*)`, optional `entry_type` and `1–5` mood tag, reusing Notes' autosave + `localStorage` backup.
- **Focus / Study Session:** Modifiable Pomodoro timer, in-session scratchpad, Ready-to-Resume exit prompt (*Where did you stop?* + *Exact next step?*). A running session is a distraction-free mode without the app's navigation: the timer, an optional task, an optional page from Notes that can be edited, and the scratchpad. Tasks due within 7 days show before starting and on breaks, and stay behind a button during work. Returning to an active session prompts **"Resume or end?"**. "Finish early" and "Back to work" move on before the time is up. A phase counts as far as it got, up to its planned length, and the End dialog says how much is saved. 12-hour rule is strictly automatic stale-session cleanup (`abandoned`): a phase that was left running is discarded, and a paused one counts until the pause. Since the Focus part of 3.1 there are also Flowtime, long breaks, an alert at the end of a phase and a history by week.

---

## v1.1 — Settings & Tags (Released)
*Built as four small pull requests without a migration.*

1. **Settings with tabs, Profile and Account.** Each tab has its own address, so the back button, refresh and links work and a tab loads only its own data. `/settings` opens `/settings/profile`.
   - **Profile:** first name, last name and username, with the same rules as at sign-up. A unique index decides who gets a username.
   - **Account:** shows the email. "Send link" emails the same link as "Forgot password?", which also lets Google and GitHub users set a first password. "Sign out all" ends every session, including this one.
2. **Tags tab:** rename, recolor and delete.
   - Tasks store a tag's id, so a rename updates one row, O(log n), and every card shows it.
   - A name that is taken in any letter case is refused. The unique index decides. Changing only the case of the tag's own name works.
   - Deleting first says how many tasks use the tag, then removes it from them, O(k) for k tasks. The tasks stay.
3. **Preferences tab:** the timezone, used by both the Calendar and the Taskboard. Offer to switch when the device is in another one. A change never edits a deadline: `due_at` is a moment and is only shown differently, and `due_date` stays the same day.
4. **Storage limits per user:** refuse a new task, note, journal entry, tag or calendar past a generous limit, because everyone shares one 500 MB database. Never delete existing data. Counting before the insert can let two requests at once go one over, which is harmless, so it needs no lock. Since 3.0 there are limits for own events, planned times and reminders too. Own events and reminders do take a lock, because pages work through all of them. The numbers are in `lib/storage-limits.ts`.

**Before sharing the app widely:** download all your data as one file, then delete your own account. Both go under Account.

---

## v2 — Reliability & First Impression (Released)
*Released on 2026-12-29. Items marked "suggested" still need a yes. A second release that day added the typed and scrolling time of a deadline, notes as documents with formatting buttons, the Journal as an open book, Upcoming, and Done and New date for late tasks. They are described under v1, in the findings below and in `design_system_specification.md`.*

- **Production checks:** some bugs only appear on the live app. With wrong database settings the build passed and `/login` returned 200, but nobody could sign up.
  - **Live check after every deploy (built):** `.github/workflows/live-check.yml` and `/api/health` ask the live app to run a real database query, and report a failure. A page that loads proves nothing, because some pages never touch the database. The answer says only whether it worked, never the host or the error.
    - *Trade-off:* it finds a bad release only once it is live, but it is the only check that uses the real settings. Instant Rollback on Vercel undoes the release. Anyone can open its address, so the query must stay tiny.
  - **A test for every production-only bug (first cases built, in `tests/db/live-settings.test.ts`):** reproduce it in a test that fails without the fix. The first cases are a wrong database host, a malformed or wrong database certificate, and a database connection that times out.
    - *Trade-off:* a local stand-in never behaves exactly like Vercel and Supabase, so these tests stop known bugs from coming back and the live check catches new ones.
  - **Fix the live database timeouts (built):** a prefetch no longer opens the database. See "Live database timeouts" below.
- **Landing page:** shows signed-out visitors the app's goal and its features. Design chosen: "The desk", where each tool is an object on a desk and then gets its own color block.
  - *Trade-off:* it explains the features most clearly of the three mockups, but it is the loudest and needs new drawings. "A study day" would have reused the art from Home.
- **New browser tab icon:** replaces the Next.js default. Chosen: the book roof, a house with an open book as its roof.
  - *Trade-off:* it matches the house in the emails, but a lit window would have been clearer at tab size.
- **Better looking emails:** design chosen: "The view", with the house from Home on top at a different time of day in each email. Each email is sent as HTML with the plain text next to it, and still works when a mail app blocks the picture.
  - *Trade-off:* every email then has two versions to keep in step, and the pictures must be hosted, because many mail apps don't show SVG.
- **"Your password was changed" email:** sent right after a new password is saved. It says when that happened and links to "Set a new password" in case it was someone else. It uses the same design.
  - *Trade-off:* it uses up part of the daily email limit. If it can't be sent, the new password must still count.
- **Show password button:** on sign-up, login and "Set a new password". Hidden by default, works with the keyboard, and says "Show password" or "Hide password" to screen readers.
  - *Trade-off:* fewer typos and no need for a second "repeat password" field, but anyone looking at the screen can read it. The field must be hidden again before the form is sent, or the browser may save the password as ordinary text for autofill.
- **"Remember me" at login:** a checkbox for signing in with a password. Ticked keeps today's fixed 30 days. Unticked uses Better Auth's `rememberMe: false`: the cookie goes when the browser closes, and the session ends after 24 hours at most.
  - *Trade-off:* safer on shared computers, but whoever leaves it unticked signs in at least once a day, even in the middle of work. The 24 hours are fixed in Better Auth, and browsers that reopen the last tabs may keep the cookie.
  - *Works with* `disableSessionRefresh`: neither kind of login gets longer while it is used.
  - *Google and GitHub* logins have no such option in Better Auth, so they stay at 30 days.
  - *Starts ticked,* because that changes nothing for people who ignore it.

**Suggested, not decided:**
- Tell server errors apart from a lost connection. Both now say "Check your connection and try again", which hides the real cause.
- **Pinging the live app on a schedule,** most likely with UptimeRobot.
  - *Would help with:* telling Ryan by email when the app is down, and keeping the free Supabase project from pausing after about a week with little use.
  - *Would not fix:* the database timeouts. Vercel can pause a server right after it answers, even if it was pinged a minute ago, and busy times start extra servers that a ping never reaches.
  - *UptimeRobot:* needs no code. The free plan checks every 5 minutes and can look for a word in the answer. That is about 8,600 requests a month, of Vercel's free 1,000,000. But it is one more outside account, and it checks from one place only.
  - *A scheduled GitHub Action:* needs no new account, but it may start late, and GitHub turns it off in a public repository after 60 days without activity.
  - *What to ping:* an address that queries the database, because `/login` loads even when the database is down. `/api/auth/ok` works today (look for `"ok":true`), but it only reaches the database through its rate limit. `/api/health` was added for the live check after each deploy, and answers 503 when the database is down.

### Live database timeouts

**What happens:** Vercel's log shows page loads failing with "Connection terminated due to connection timeout" or "timeout exceeded when trying to connect", within about 0.1 seconds, although the limit in `db/index.ts` is 10 seconds.

**Cause:** a signed-in page prefetches the other sections in the background. Next.js answers a prefetch as soon as the part without uncached data is ready, but `getSession()` has already started its query by then. Nothing is left to answer, so Vercel pauses the server while the connection is still opening. `attachDatabasePool` doesn't prevent this, because it only starts to hold the server awake once a connection is released. When the next request wakes the server, the 10-second timer has already run out.

**Evidence**
- Live: a request to `/login` without any cookie logged a failed session lookup, so that lookup belonged to an earlier request on the same server.
- Local: a production build that is paused whenever it has no work, with a slow connection to the database, gave the same messages in every run once the connection was slow enough to still be open at the pause.
- Not seen directly: Vercel's pause itself. The local copy imitates it, and which earlier request was cut off on the live app is inferred.

**What a visitor sees:** usually nothing, because the leftover error is logged under their request while their own page loads. In the local copy it could be worse when the paused connections had gone silent: pages took 8 seconds, or parts of them failed after 10 seconds. No such failed page is confirmed on the live app.

**Options and trade-offs**

| Option | Local result | Cost |
| :--- | :--- | :--- |
| **A. `await io()` before the session lookup in `lib/auth/session.ts` (recommended)** | No errors in 12 of 12 runs. Prefetches no longer query the database. | 2 lines of code. Prefetches answer the same loading placeholders as today, within a few bytes. Any future query that doesn't go through the session lookup needs the same line. |
| B. Keep the server awake with `waitUntil` while a connection opens | No errors in 12 of 12 runs | About 15 lines that wrap `pg`'s `connect`. Prefetches still run queries whose results are thrown away, and the server stays awake longer, which uses more of the free plan. It would also cover causes other than prefetches. |
| C. Turn `partialPrefetching` off | Not tested for the timeout. A tester counted 8 queries instead of 59 for one visit to Home. | Changes how every link loads. Next.js plans to remove the option and always turn it on. |
| D. Retry a failed connection once | Not tested | Hides the error and doesn't stop the wasted queries. A silent connection still costs up to 10 seconds before the retry. |
| E. Longer timeout | Not tested | Doesn't help: the pause can last longer than any limit, and real outages would show later. |
| F. Request the live app on a schedule to keep it awake | Not tested | Vercel can still pause between requests and run several servers, so it can't guarantee anything. Uses the free plan all day. The ping above is for noticing outages, not for this. |

**Why A:** it removes the cause instead of the symptom, is the smallest change, and saves work: today each prefetch opens the database for a result that nobody uses. If timeouts still appear in the log afterwards, add B.

**Test that guards it:** a browser test sends each section's prefetch request with an *expired* session and checks that the session's row still exists. Better Auth deletes an expired session as soon as it looks it up, so a deleted row proves that the prefetch reached the database. A normal page load must delete it, which proves that the test can fail. Tried locally: today 10 of 11 prefetches reach the database, and none do with A.

**Status:** option A is live since version 2 (2026-12-29, 16:24 UTC), and `tests/e2e/prefetch.e2e.ts` guards it. Vercel recorded none of these messages from then until 2026-12-30, 05:00 UTC. The app had few visitors in that time, so this isn't proof yet. If they come back, add option B.

### Findings from the test of 2026-12-29

Three testers used a local copy of `main` with made-up data (responsiveness, accessibility, what can break in production) and then checked each other's findings. The main flows were also run on the live site: tasks, notes, journal, .ics import and focus all worked, and no page overflowed sideways at phone or desktop width. Only Chromium was used, without a screen reader or a real phone. Ryan decided on 2026-12-29 to fix all of them, the medium ones first. ✅ marks what is built. The most useful ones come first in each list.

**Can break in production**
- ✅ **Lost connections can block a server until it restarts (medium).** `db/transaction.ts` always gives the connection back and closes a broken one, every query has a limit of 15 seconds, and each connection has an error listener. `tests/db/lost-connection.test.ts` breaks connections on purpose.
  - *Trade-off:* a query that is healthy but takes longer than 15 seconds is now cut off. The slowest known one, in a large calendar import, takes about 2.
- ✅ **When the database is down, pages showed Next.js's bare error (medium).** The sign-in checks in the app's layout and on `/login` ignore database errors, because every page checks the session itself. Pages outside the app got `app/error.tsx`. `tests/e2e/database-down.e2e.ts` runs the app without a database.
  - *Trade-off:* these pages still answer with HTTP 200, because the answer has already started when the query fails. A monitor needs an address that asks the database.
- ✅ **The app said "We sent a message" when no email went out (medium).** While sending fails, everyone sees "Email isn't working right now". It goes away with the next email that gets through, or after an hour without a new failure. Failed attempts are given back.
  - *Trade-off:* the notice doesn't depend on the address, so it doesn't reveal who has an account. The first failed email of an outage does switch it on, and an unknown address sends none. That is one hint an hour at most, and only during an outage.
- ✅ **Missing or malformed settings were only noticed by visitors (medium).** On Vercel, the build stops and names each variable that is missing or malformed (`lib/live-settings.ts`). The version that is already live stays up.
  - *Trade-off:* it can't tell that a well-formed password or host is wrong. The live check does that. A new required variable must be added on Vercel before the release that needs it.
- ✅ **An open tab could stop saving after a deploy (low).** It now says "The app was updated. Copy any text you typed, then reload the page." instead of blaming the connection. Setting `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` on Vercel makes this rarer (`deployment.md`, step 3).
  - *Trade-off:* the key is one more secret to keep, and old tabs can then call newer actions, which must refuse input they don't know.
- ✅ **The board slowed down as finished tasks piled up (low).** Complete shows the 50 that were finished last, with "Show all". With 2,000 finished tasks and a processor slowed down 4 times, a move went from 2.9 to 5.6 seconds down to 0.4 to 0.7.
  - *Trade-off:* the server still sends all tasks, which keeps the count and the moves right. "Show all" is as slow as before.
- ✅ **A tab left open overnight still showed yesterday as "Today" (low).** Home, Calendar and Focus load the new day by themselves, at most once a day.
  - *Trade-off:* they wait while a text field has the focus or a dialog is open, so "Today" can stay old for that long.
- ✅ **Opening the app at another address blamed the password (low).** The login page now says that signing in doesn't work at this address.

**Phones, tablets and computers**
- ✅ **The chosen due date is cut off in the task form on phones (medium).** Also seen on the live site. At 320px only the icon shows, at 390px the date runs into the time field.
  - *Fix:* let the time field and its X wrap to the next line. *Trade-off:* the form gets one row taller on phones.
- ✅ **"Not saved" warnings are off screen in long notes and journal entries (medium).** Offline, signed out and changed in another tab: the warning sat 900 to 1,400px above the place where one types, in 12 of 12 tries.
  - *Fix:* keep the status row visible while scrolling. *Trade-off:* it takes height on phones, and focused fields must not end up behind it.
- ✅ **The date picker can't be reached fully on a phone on its side (medium).** At 667x375, 28 of 35 days were below the screen, with no way to scroll. *Fix:* open it as a dialog on short screens. *Trade-off:* a second layout to test.
- ✅ **Calendar entries are unreadable at 1024 to about 1280px (medium).** The sidebar and the day list appear at the same width, so a day shrinks from 139 to 56px. *Fix:* put the day list beside the month from 1280px only. *Trade-off:* tablets on their side must scroll to the day list, entries are still shortened, and the design spec has to change.
- ✅ **Past due titles on Home are squeezed on small phones (medium).** At 320px a title gets 61px and breaks inside words. *Fix:* put the date under the title. *Trade-off:* short titles take one more line.
- ✅ **Phones on their side and tablets get mouse-sized buttons (medium).** Buttons are 36px instead of 44px, and fields use 14px text, which iPhones probably zoom into (not tested). *Fix:* also use the touch sizes when the main pointer is a finger. *Trade-off:* less fits on a tablet.
- ✅ **Small ones (low):** the confirmation message covers three links in the bottom bar at 601 to 767px. The timezone list has 419 names and no search. Checkboxes are 2px smaller to hit than the design spec says. Cards on the board jump when their dates load. The Focus page jumps when a session is running.

**Accessibility (WCAG 2.2 AA)**

Automatic checks found nothing, and contrast, the Kanban moves by keyboard and the timer announcements held up. These need a fix:
- ✅ **The Focus timer card hides the focused task (medium, 2.4.11).** On screens under 1024px, going back up with the keyboard. *Fix:* reserve the card's height when the page scrolls to a task. *Trade-off:* the number must follow the card's height.
- ✅ **Keyboard users lose their place after following a link (medium on phones, 2.4.3).** After "Back" or "All notes", the next Tab lands in the bottom bar, past the whole page. *Fix:* move focus to the new page's content. *Trade-off:* it must not take focus from a field that already has it, and it needs a test with a screen reader.
- ✅ **"Undo" in the confirmation message has no visible focus in the dark theme (low, 2.4.7).** It also disappears after 4 seconds. *Fix:* the app's own focus ring and a longer time. *Trade-off:* the message covers the page for longer.
- ✅ **The import error for the calendar choice is linked to the wrong field (low, 1.3.1).** *Fix:* link it to the select.

Improvements, not failures:
- ✅ **Windows high contrast mode** hides which day, note or tab is chosen, and main buttons have no border.
- ✅ **Page names for screen readers:** opening a note announces "Notes", every note is titled "Edit note", and Settings titles lack the app's name.
- ✅ **Focus falls back to the page** when a save or an import fails, because the button is disabled while it works.
- ✅ **Small ones:** broken group labels under "This week", "Select all" shows a tick when only some events are chosen, moving a card up or down may not be announced (not proven), and long event descriptions are Tab stops without a name.

**Already covered elsewhere:** Home runs about 60 database queries instead of about 10, because of the prefetches. Option A under "Live database timeouts" fixes that too.

### Findings from the tester round before the release, 2026-12-29

Three testers tried version 2 on a local copy of `dev`, with the new features first (`testing.md` describes the round). None of the findings was serious. No typed text was lost while the database was cut off or silent. Each fix has a test that fails without it. Only Chromium was used, without a real phone, a screen reader or real mail apps.

**Phones, tablets and computers**
- ✅ **The line being typed went behind the bottom bar in long notes and entries (medium).** The page now leaves room for the bar when it follows the text cursor. *Trade-off:* it scrolls a little earlier.
- ✅ **The import preview scrolled far into blank space (medium).** Hidden inputs of the checkboxes stretched the dialog. *Trade-off:* none.
- ✅ **Lists of tasks and calendars were wider than a phone when a title was long (medium).** Long titles now wrap. *Trade-off:* such a list gets taller.
- ✅ **A focus session with a long task title scrolled sideways on phones (medium).** *Trade-off:* the title is shortened with "…" in the closed field.
- ✅ **Home jumped by about 280px on phones when something was past due (low).** Past due and the week now appear together. *Trade-off:* the heading of the week appears a moment later.
- ✅ **The confirmation email was wider than a small phone with a long username (low).** *Trade-off:* a very long username breaks in the middle.
- ✅ **Days in the date picker were 36px on touch screens (low).** They are 44px now, and 36px wide only below 360px, where seven larger days don't fit. *Trade-off:* the picker is taller.

**Messages and sign-in**
- ✅ **Settings said "The link is on its way" when no email was sent (medium).** After five emails in an hour it now says so. *Trade-off:* one more small query per click. The login and "Forgot password?" pages only name the limit, because an answer about one address would show whether it has an account.
- ✅ **Signing out while the database is down looked finished (low).** The browser is still signed out, and the login page now says that the server couldn't end the session. *Trade-off:* one more query for each sign-out. Keeping the student signed in would be worse on a shared computer.
- ✅ **"Sign out" in a tab from before an update ended on a general error (low).** It now says "You may still be signed in" and offers to reload. *Trade-off:* the message takes the place of the button.
- ✅ **"New note" and "New entry" lost the page when the server couldn't be reached (low).** A dialog now says that nothing was created and keeps the page. *Trade-off:* none, since the first save creates the note (2026-12-31).

**Accessibility (WCAG 2.2 AA)**
- ✅ **"Retry sync" dropped the keyboard focus when it worked (low, 2.4.3).** The focus goes to the text. *Trade-off:* on a phone this opens the keyboard.
- ✅ **The error of the field that already had the focus wasn't announced (low, 4.1.3).** It is an alert now, only for that one field, so an empty form doesn't read five errors at once. *Trade-off:* some screen readers may read that error twice.
- ✅ **"Undo" after archiving a task said nothing to a screen reader (low, 4.1.3).** *Trade-off:* one more text to maintain.

### Findings from the tester round before the third release, 2026-12-29

Three testers tried what was new since version 2 on a local copy of `dev`: the time of a deadline, documents with formatting buttons, the journal as a book, the upcoming days, and late tasks. One finding was serious, because it changed typed text. Nothing was lost during outages or with two tabs. Each fix has a test that fails without it. Only Chromium was used, without a real phone or a screen reader.

- ✅ **`2 * 3 * 4` lost its signs (high).** The editor read them as italics while typing and pasting. Stars now have to touch the text, as in the stored text, and `_` never formats. *Trade-off:* `__bold__` no longer works as a shortcut.
- ✅ **Lines and table cells from a web page ran together when pasted (medium).** *Trade-off:* a table becomes lines such as `Term | Meaning`, because notes have no tables.
- ✅ **Tab changed a list that someone only passed through (medium, WCAG 2.1.2).** Tab indents only after another key, a click or a change, and Escape lets it leave the text. *Trade-off:* right after coming in with Tab, indenting needs one other key first.
- ✅ **The formatting buttons couldn't be reached with the keyboard in small windows (medium, 2.1.1).** Shift+Tab from the text leads to them. *Trade-off:* none.
- ✅ **Beside the timer, typing could go on behind the bars (medium).** The page now scrolls the line below them. *Trade-off:* on a tablet that leaves less room for the text.
- ✅ **A failed Undo said nothing after going to another page (medium).** The answer now comes as a message at the bottom. *Trade-off:* it closes after 10 seconds.
- ✅ **Undo dropped the keyboard focus (medium, 2.4.3).** It goes to the task that came back.
- ✅ **Small ones:** on phones the Undo message covered the button in focus, checkboxes in a note were read twice and lost the focus, a wrong link address wasn't announced, a task that was finished in another tab could get a new date, and the days of the journal's month were 36px on touch screens.
- **Not changed:** a deadline at 2:30 AM on the day the clocks go forward is saved as 3:30 AM, because 2:30 doesn't exist on that day (low).

### Found after the release: the time of a deadline

**Reported by Ryan on 2026-12-29:** the time of a task's deadline can only be set to PM. Ryan's idea was to type the time as text, and then also to scroll to it like on an alarm clock. Ryan chose both.

**Status: ✅ built and live** as options A and E together. Ryan confirmed on 2026-12-30 that a task can be saved with an AM time. The analysis below describes the old field.

**A crash after that release, fixed on 2026-12-30:** closing the time columns showed the error page, because newer versions of Chrome return a promise from `scrollIntoView()` and React took it for a cleanup function. Saved data was not affected. The fix was released on its own, before v2.1.

**Cause: not proven.** The field in `app/(app)/tasks/due-field.tsx` is the browser's own `<input type="time">`. The app sets no limits on it and saves the time that the field reports, so nothing in our code prefers PM.
- **Tried in Chromium at computer size, on a local production build:** typing, the arrow keys, and clicking AM in the browser's list all gave AM.
- **At phone size:** typing and the arrow keys gave AM too. This only imitates a phone. A real Android phone shows its own time picker instead, which wasn't tested and which the app can't change. That is the most likely place for the problem.

**A second problem, reproduced:** typing `9:30` and leaving out AM or PM saves the task with the day only. The browser reports a half-filled time as empty, and the form doesn't check for that, so the time is lost without a message.

**Where else:** nowhere. This is the app's only time field. It serves both new and edited tasks. The focus lengths are plain numbers of minutes.

| Option | Good | Trade-off |
| :--- | :--- | :--- |
| **A. One text field (Ryan's idea, recommended)** | Works the same on every device and avoids the phone's picker. Can take `9:30 am`, `9am` and `21:30`, and can show an error instead of losing the time. | We must write and test the code that reads the time. Phones show the full keyboard, which is slower than a picker. `9:30` alone is unclear, so the form must ask for AM or PM instead of guessing. |
| B. Text field for the numbers, with AM and PM buttons | AM or PM is always visible and never has to be typed. | One more control in a narrow row on phones, and `21:30` needs a rule of its own. |
| C. A list of times, every 30 minutes | Nothing to type or misread. | 48 entries to scroll, and 11:59 PM, a common deadline, isn't one of them. |
| **E. Scrolling columns for hour, minute, and AM or PM (Ryan's idea, built with A)** | Quick with a thumb, looks the same on every phone, AM is always visible, and any minute such as 11:59 PM can be reached. | Slow with a mouse, and more code to make it work with a keyboard and a screen reader. |
| D. Keep the browser's field, and only add an error for a half-filled time | The smallest change, and it keeps the picker people know. | Doesn't fix what Ryan saw. |

**Why both:** neither depends on the unproven cause, because the phone's own picker is no longer used. Typing is quicker with a keyboard, and the columns are quicker with a thumb. Typing also makes up for the weak side of the columns.

**How it works**
- The text is the only copy of the time. The columns read it and write to it, so the two can't disagree.
- `9:30 am`, `9am`, `930p` and `21:30` are read. The field then shows the time as the rest of the app writes it, such as 9:30 PM.
- An hour from 1 to 12 without AM or PM isn't saved, and a message asks for it. *Trade-off:* one more step, also for someone who means 09:30 on the 24-hour clock, but never a deadline that is 12 hours off.
- The columns open with the clock button. *Trade-off:* one more tap, but the form stays short for everyone who types or sets no time. Opening them chooses nothing, so looking at them can't add a time.
- Not tested: a screen reader.

---

## v2.1 — Patch (Released)

*Released on 2026-12-30, together with the view of a task and custom tag colors below.*

A list for one patch release, separate from v3. Ryan asked for the list first on 2026-12-29, and for building it later that evening. What Ryan still finds goes to the next patch. **Everything on it is built,** except where an item says so. "Fix" and "Trade-off" below say what was done.

**How it was checked:** the released version, run locally with made-up data at the size of a Galaxy S23. That is 360px wide, and 660px high because the bars of the browser take about 120 of the 780px. Chromium imitated the phone. A real S23, Samsung Internet and the on-screen keyboard were not tried, so something that only happens there can still be missing. Every size below was measured there, unless the item says otherwise.

### Reported by Ryan

- **Upcoming on Home works differently from the calendar's.** The day cards, the rules for what is listed, and what a tap on a day opens are the same. These parts differ:

  | | Home | Calendar |
  | :--- | :--- | :--- |
  | Heading | "Today and the next 7 days", with a link to the calendar | "Upcoming", with "Next 30 days" |
  | Today without anything | Shown, with "Nothing today." | Left out |
  | Color of today | Pink | Like the other days |
  | Days at first | All of them | Five, then "Show N more days" |
  | Items per day | 8 today, 4 on other days | 4 |
  | Nothing ahead | Only the empty today | "Nothing coming up" |

  *Fix:* one list for both pages. Home keeps seven days, which Ryan chose, and its own Past due panel. *Trade-off:* Home loses the pink today and "Nothing today.", and can only differ again through an extra option.

- **Journal is missing from the bottom bar on phones: it stays that way.** Decided by Ryan on 2026-12-29. Journal is already in the side menu and on Home, and later features go into the side menu too, not into the bottom bar. So the five links keep their size. *Trade-off:* from any page but Home, Journal takes two taps on a phone, and so will every later feature. Nothing to build.

- **In Focus the timer stays in place while everything else scrolls, which feels cramped on a phone.** Seen by Ryan on a real S23. The measurements agree. With a note open, the top bar, the timer and the "Saved" row take 307 of the 660px, almost half. While writing, the formatting buttons take 56px more. The keyboard was only assumed to be 280px high, and then 17px are left for the text, less than one line. **Decided by Ryan on 2026-12-29: option B.**

  | Option | Room for text, without and with a keyboard | Good | Trade-off |
  | :--- | :--- | :--- | :--- |
  | A. As it is | 353px, 17px | The time, the task and every button are always there. | Hardly any room to write, on the page that is made for working. |
  | **B. The timer scrolls away, and the top bar then shows the time and "Pause" (chosen)** | 564px, 228px (9 lines) | As much room as C, and the time never disappears. | More to build. "Leave focus" and "This week" become icons while it shows, and the task and "End session" need a scroll to the top. |
  | C. The timer scrolls away | 564px, 228px (9 lines) | The smallest change. | No time and no "Pause" while writing. |

  B and C also solve the gap above the timer and the foldable on its side, both listed under "Focus" below.

### Found on the S23's screen size

- **The main button fills the top bar (medium).** "New task", "New note", "New entry", "Import" and "This week" in Focus are 44px high in a 48px bar, so 2px are left above and below. They also end 8px from the edge of the screen, while the page below ends at 16px. *Fix:* draw them 36px high, keep the 44px that a finger can hit, and line them up with the page. *Trade-off:* the area that reacts is larger than what is drawn.
- **"New date" with "Choose a day…" almost touches the sides (medium).** The dialog is 358px wide, so 1px is left on each side. Other dialogs leave 16px. *Fix:* less space inside it. *Trade-off:* at 360px it can leave about 9px, not 16px, because seven days of 44px need the room.
- **The month for a due date is off-center (low).** In a new task it leaves 18px on the left and 8px on the right. *Fix:* the same distance on both sides. *Trade-off:* none.
- **Archived tasks look broken (medium).** "Restore" is beside the title and "Delete" is alone on a line below it, on the other side. *Fix:* both under the title on phones. *Trade-off:* none, because the card already has that second line.
- **A gap under short titles on the board (low).** A title of one line has 22px before its tags, and a longer title has 8px, because the menu button is higher than one line. *Fix:* let the button reach over the space around it. *Trade-off:* its touch area lies 2px over the row of tags.
- **"Undo" doesn't look like the app's buttons (low).** It is a small black box with 12px text in another font. *Fix:* the look of the outline button. *Trade-off:* a few more styles that override the library's.
- **Recent notes on Home are cut off early (low).** The date takes the right side, so title and text get 163px. "Red-black trees: rotations, insertion and deletion cases" ends after "rotati…". *Fix:* the date below the text on phones. *Trade-off:* each row is one line higher.
- **Two pink lines beside the text while writing (low).** The edge of the paper turns pink to show the focus. In a long note only its left and right side are in view, which looks like a mistake. The Journal does the same. *Fix:* leave the edge as it is on phones, where the text cursor and the formatting buttons show the focus. *Trade-off:* a weaker sign for someone with a keyboard on a phone.
- **Extra space under "Open tasks" on a day in the calendar (low).** The 44px button makes the card of a task higher than its content. *Fix:* let the button reach into the space around it. *Trade-off:* none.
- **Long tag names are shortened in Settings (low).** "Introduction to Psychology" becomes "Introduction to Psyc…", because the number of tasks is on the same line. *Fix:* the number below the name on phones. *Trade-off:* higher rows.

### Found on other devices

On 2026-12-29 three testers opened every screen of the same version at about 25 more sizes: phones from 320 to 430px wide, phones on their side, foldables, tablets, computers up to 2560px, and 200% and 400% zoom. Claude measured each item below again before adding it, except where it says otherwise. Only Chromium was used, with imitated devices.

**Focus**
- **Formatting buttons are cut off on tablets (medium).** With a note and "This week" open, the row of buttons is wider than the note. At 1024px "Numbered list", "Checklist", "Link", "Undo" and "Redo" can't be reached, at 1180px "Undo" and "Redo". At 1280px all fit. A break opens the week by itself. *Fix:* let the row wrap. *Trade-off:* a second row of buttons takes height from the note.
- **The scratchpad is squashed on laptops (medium).** Without a note, and from 1024px wide, the page can't get higher than the window. At 1366 by 657 the card shows 117 of its 236px, and 53px on "Resume or end?", which is only the title. At 1440 by 789 it is 218px, and at 1920 by 970 all of it shows. *Fix:* let the page scroll in low windows. *Trade-off:* the timer can scroll out of view there.
- **Text shows through above the timer (medium, also on the S23).** Below 1024px the timer stays 16px under the top bar while the page scrolls, and what passes behind can be read in that gap. *Fix:* the timer scrolls away with the page (option B above). *Trade-off:* the one of option B.
- **"This week" seems to do nothing on a phone on its side (medium).** The list opens 345px down in a window of 300px, and the page doesn't move. *Fix:* scroll to it. *Trade-off:* the timer moves out of view.
- **Little room for a note on a foldable on its side (medium).** At 841 by 673 the text field starts below the window, so writing needs a scroll first. *Fix:* the timer scrolls away with the page (option B above), so the text gets the window after one scroll. *Trade-off:* that first scroll stays.
- **"Pause" moves the page (low, also on the S23).** The "Paused" badge takes a line of its own, and everything below moves down 30px. It fits from 393px. *Fix:* the badge is on the line that says how much is done. That line is now shorter, so both fit at 320px. *Trade-off:* the badge is less visible there.
- **Long note names are cut (low).** The list of notes shows 163px of the name at 360px, beside "New note". *Fix:* the button below the list on phones. *Trade-off:* one more row.

**Month and dates**
- **The month opens scrolled down on a phone on its side (medium).** At 780 by 300 "New date" and "Due date" hide their title, the close button, the month's name and its arrows. Late days are the worst, because the page scrolls to today. *Fix:* a lower month in low windows. *Trade-off:* days under 44px there, down to 24px at a height of 300px.
- **"New date" has an empty side on tablets and computers (low).** The dialog is 512px wide and the month 308px, with 25px on its left and 179px on its right. *Fix:* the same as on phones, a dialog as wide as the month. *Trade-off:* long task titles wrap sooner.

**Journal and calendar**
- **Mood faces touch each other in the month (medium).** At 768 to about 800px, and at 1024 to about 1055px, a day is 30 to 32px wide and a face is 32px. On most tablets the days are 30 to 39px wide, below the 44px for a finger. *Fix:* both pages of the list are equally wide up to 1280px, so a day gets 41px or more. *Trade-off:* the entries beside the month are narrower, and at 768px and 1024px a day is still a little under 44px.
- **Days in the calendar get narrower in a wider window (low).** A day is 141px wide at 1279px and 92px at 1280px, because the list moves beside the month, as the design spec says. Names then show only a few letters. *Fix:* move the list later, at 1440px, where a day gets about 115px. *Trade-off:* on small laptops the list stays below the month and needs a scroll. Claude's choice, because it is one number and easy to change.
- **"Imported calendars" is narrower than the panels above it (low).** It stops at 512px, for example beside 772px on an iPad. *Fix:* the same width. *Trade-off:* none.

**Small ones (low)**
- On a phone on its side, menus show 122px at a time, fewer than three items, so "Delete" needs a scroll. *Fix:* in low windows a menu opens beside its button and uses the whole height. *Trade-off:* it covers what is beside the button.
- Long titles in the list of notes get one line of 190px on a 1024px tablet. *Fix:* two lines. *Trade-off:* higher cards.
- The links to the sections in the landing page's top bar are 28px high on tablets, not 44px. *Fix:* 44px. *Trade-off:* none.
- At 320px "Today and the next 7 days" and "December 2026" wrap, and "No file chosen" is cut. *Fix:* the heading on Home is now "Upcoming", the month is short ("Dec 2026") below 360px, and the text is "No file yet". *Trade-off:* none.
- A tag of 30 very wide letters makes the task form scroll sideways on phones. Ordinary names fit. *Fix:* the name is shortened. *Trade-off:* none.
- At 400% zoom the two fixed bars take 41% of the window. Everything can still be reached. *Fix:* both scroll away in windows up to 400px high. The bar of an open note or entry stays, because it says whether the text is saved. *Trade-off:* the navigation is further away there, also on a phone on its side.

**Larger text on a phone.** Imitated by making the page's own text size 125% at 360px. Whether a real phone does the same depends on its browser, so **try it on the S23 before fixing it. Not built.** Ryan saw nothing cut off at "End session" there, but the text size of that phone isn't known. In the test, "End session" in Focus runs off the screen, the month for a due date is wider than the screen, "New date" is cut on both sides, and so is the last formatting button.

**To try on a real phone:** writing a note in Focus with the keyboard open. How much of the text can be seen depends on how high the keyboard is.

### Found by a test that failed at random

- **After "Undo" the keyboard focus went to the wrong task (medium).** On Home and the board, "Undo" gives the focus back to the task that returns. That only worked when the server answered before the message had closed, in 0.2 seconds. On a slower connection the focus stayed on the next task, so Enter would have finished that one. *Fixed:* a key or a click after "Undo" now decides whether someone has gone on, not the place of the focus.

### Checked and fine

No page scrolls sideways at any size with normal text. At the S23's size the bottom bar, the menu, sign-in, sign-up, the landing page, the month in the calendar, the import dialog, the time columns, and the dialogs for editing and deleting a task showed no problem. On the other devices every dialog that was opened scrolls to its last button, every link in the sidebar and the menu can be reached in low windows, and dark mode and an empty account showed nothing new. Not covered: Safari, Firefox and real devices.

### Found by testers before the release

Three testers tried what is new on 2026-12-30, on a local copy: layout and touch, keyboard, and outages. No crash and nothing high. All seven findings are fixed.

- **A long tag name made the color picker wider than its window on phones (medium).** The colors on the right were cut off. *Trade-off:* the example beside the hex code now shortens the name.
- **Steps ticked just before closing the tab were lost without a word (low).** The browser now asks first while something on the Taskboard is still being saved. *Trade-off:* one more question on a slow connection, and Safari on an iPhone never asks.
- **A task deleted in another tab was called "Archived" (low).** The view now asks the server what happened to it.
- **Back closed the view of a task, but not its question about deleting (low).**
- **A failed save in the view was announced twice to screen readers (low).**
- **Links took a closing bracket or curly quote of the sentence along (low),** in tasks and in notes.
- **In Focus, time and "Pause" could both be out of view (low),** when the time only just touched the top bar.

---

## View of a Task (Released with v2.1)

Ryan: "Task doesn't seem like it can be opened to see a view of the title, description, and checklist, and deadline". A click on a card did nothing. The description and the steps were only in the form behind `…` and `Edit`.

Ryan chose **a view to read, with an Edit button**, over opening the form at once (quick to build, but it is a form to scroll through) and over a page per task (more room, but it leaves the board).

- **Opening:** a click anywhere on a card, or Enter on its title. Past due tasks on Home and tasks in the calendar lead to the same view. In Focus a click still picks the task to work on. *Trade-off:* text on a card can't be selected with the mouse any more. In the view it can.
- **The open task is in the address** (`/tasks?task=…`), so Back closes it. *Trade-off:* after archiving or deleting from the view, one press of Back does nothing.
- **Ticking a step saves that step alone.** *Trade-off:* a form that is open in another tab is then out of date and has to be opened again, instead of undoing the tick.
- **Links:** web addresses in the description and the steps open in a new tab, `http` and `https` only. In the description, `[text](https://…)` works too, and so does an email address written that way. *Trade-off:* `www.example.com` without `https://` stays text.
- **Delete** is in the view and in the card's `…` menu, and always asks first, which Ryan asked for. *Trade-off:* one more click than an Undo message, but nothing is lost when the message goes unnoticed. Focus sessions, journal entries and the calendar event of a deleted task stay and only lose their link to it.

---

## Custom Tag Colors (Released with v2.1)
Ryan: "color for tags should be custom colors", with "a color graph that we commonly see" to click on, and hex codes.

- **Any color for a tag:** a color square, a hue slider and a hex field, on the Tags tab and beside "New tag" in a task. The five named colors stay as quick picks, and existing tags don't change.
  - *Trade-off:* the color goes into the existing `color_token` column, so there is no migration and nothing to run on the live database. The database itself doesn't check it, only the server does.
  - *Trade-off:* a color of its own looks the same in both themes, because it is what the student picked. The named colors still adapt to the theme.
  - *Trade-off:* the text on it is pure black or white and can't be chosen, so it is always readable.
  - *Trade-off:* the picker is our own, about 300 lines, instead of a package. It needs its own tests, but it adds no dependency and works with a keyboard and screen reader.
  - Imported calendars keep the five named colors.

---

## v3 — Refined Core (3.0 and the Focus Part of 3.1 Released)

Split on 2026-12-30 into three releases, because the list had grown too long for one. Ryan agreed to the split, the cuts below and what comes first. Items marked *(placed by Claude)* weren't discussed one by one. On 2026-12-30 Ryan left the open choices to Claude, as long as each is written down with its trade-offs.

*Trade-off:* something useful arrives sooner and each release is easier to test, but every release costs its own tester round and migration, and flashcards come later.

The tables of all three releases, why they look like that and what each choice costs are in `database_schema_reference.md`, "Version 3 Schema Plan". The tables of 3.0 and the Focus columns of 3.1 exist already. The rest comes with its release.

**What comes next** (Ryan, 2027-01-01):

1. **The rest of v3.1,** Notes and Journal.
2. **v3.2,** flashcards and quizzes, which completes version 3.
3. **A round of improving the workflow,** meaning how the app is planned, built, reviewed and tested. What it contains isn't decided yet. Ryan wants it because Claude's doubled usage over the holidays is ending. *Trade-off:* nothing new for students during that time, but version 4 should then take less usage.
4. **v4.**

*Trade-off:* Notes and Journal first finishes 3.1 and brings search and folders sooner, but flashcards and the workflow round come later.

### v3.0 — Planning Your Day (Released on 2026-12-30)

- **Your own events:** add, edit and delete them by hand. One-time events first, then repeating ones with the same form.
  - *Why first:* without them the calendar only shows what an .ics file brought in, so a day can't really be planned.
  - **One-time events (built):** a title, a start and an end or whole days, a description and a link. They are in one calendar per student, "My events", which is made with the first one. A unique index makes sure that there is only one.
    - *Times are typed on the clock of the student's timezone,* and the server turns them into moments. *Trade-off:* the event keeps its moment, so after a change of timezone it shows at another time. That is right for a call and odd for a habit. A time that the clock skips in spring is refused.
    - *Moving the start moves the end,* so the event keeps its length. *Trade-off:* whoever wants a longer event sets the end last.
    - *A task made from an own event doesn't hide it.* Imported events are hidden, because the task is the same deadline. *Trade-off:* the same title can show twice on a day, but a task has no end, and a hidden event couldn't be edited any more. The task moves along with the event unless the student gave it another date.
    - *Deleting really deletes,* after a question. *Trade-off:* no undo. Imported events stay as hidden rows only so that the next upload doesn't bring them back.
    - *At most 5,000 per student.* Imported events don't count, because a file has its own limit.
    - *Two tabs:* an edit is refused if the event was changed since the form opened. *Trade-off:* the student has to open it again and copy what they typed.
    - *On phones "Import" is only an icon,* because adding an event is now the page's main button.
  - **Repeating events (built):** every day, every week or every two weeks on chosen weekdays, or every month, with an optional last day.
    - *Editing and deleting ask: only this date, or all dates.* "This and all later dates" is left out: end the series and add a new one instead. *Trade-off:* a new time from the middle of a semester takes two steps.
    - *A changed date is an event of its own* that takes the place of the original. *Trade-off:* a new title or description for the series doesn't reach it.
    - *Changed and deleted dates stay as long as the series still has them.* A later last day keeps them, new times remove them, and the form says how many there are. *Trade-off:* the student has to change those dates again after moving a class by an hour, because nobody can tell what "the exam on the 10th" means in the new times.
    - *Dates can also be deleted from an imported series,* and a new upload doesn't bring them back. *Trade-off:* the only way to get one back is to delete the calendar and import it again. The day's own title and time are in the file, so nothing is lost for good.
    - *A series keeps the timezone it was added in,* and its form shows times in that zone. *Trade-off:* after a move, the form says "Times are in America/New York", which is one more thing to read. Otherwise, saving a new title would move every class.
    - *The weekday of the first date can't be turned off.* *Trade-off:* a series can't begin on a day it doesn't repeat on. Files may do that, and it surprises people.
    - *Months without the day are left out,* such as February for the 31st, as RFC 5545 has it. *Trade-off:* "the last day of each month" can't be asked for.
    - *A repeating event couldn't become a task* in 3.0. Since 3.1, each of its dates can.
- **Week and day views (built)** next to the month. The view is in the address, so a reload and a bookmark keep it.
  - *Why here:* a month shows which day something is on, but not which hours are free.
  - *Trade-off:* a grid of hours is a new layout that also has to work on a phone, with the keyboard, and with events that overlap.
  - *Overlapping events (chosen by Claude):* each goes into the first column that is free, which uses the fewest columns possible. *Trade-off:* a day with many overlaps has narrow events.
  - *On phones (chosen by Claude):* one day with a strip of the week above it. *Trade-off:* no view of all seven days at once there. "Day" is left out of the switch on phones, because the week already is that.
  - *7 AM to 9 PM, and more when something is earlier or later (chosen by Claude).* *Trade-off:* one event at midnight makes the whole week taller, also on a phone where that day is hidden. A fixed 24 hours would always be that tall.
  - *Choosing an event leads to the list below,* which has its buttons. *Trade-off:* the page moves, but editing and deleting stay in one place for all three views.
  - *Deadlines and events under half an hour are drawn as half an hour,* so that they can be read and pressed. *Trade-off:* two short ones right after each other stand side by side as if they overlapped.
  - *Nothing can be dragged yet.* *Trade-off:* a new time means opening the form. Dragging would need a second way for the keyboard.
- **Your own reminders (built)** (asked for by Ryan on 2026-12-30): a title, a day and a time, once or repeating like an own event. They have a page of their own, and Home lists what is due and what comes later today.
  - *A reminder is not an event.* It has no end, and it stays "due" until the student presses Done. *Trade-off:* one more kind of thing next to tasks and events.
  - *An email can go out too,* unless the student unticks it. It is on for a new reminder, because a message only reaches someone who has the app open. *Trade-off:* the job runs every 15 minutes and can start 15 minutes late, so the email can come up to 30 minutes after the time. The form says so.
    - *At most 10 emails a day for one student with Gmail, and 3 with Resend.* What is due in the same run goes into one email. All students together get at most 200, or 40 with Resend, so that some of the daily cap is left for the morning email. Whoever got the fewest goes first. *Trade-off:* over the limit, a reminder only shows in the app, and with Resend that comes soon.
    - *The email has the times of the student's own clock,* like the app. *Trade-off:* after a move they differ from what was typed in.
    - *The next time is moved on before the email goes out,* so a run that is delivered twice never sends twice. *Trade-off:* if sending fails halfway, that email is lost. The app still shows the reminder.
    - *After an outage of more than 6 hours nothing is sent for the time that was missed.* *Trade-off:* same as above.
    - *No link that turns it off without signing in.* It is one box in a form that the student filled in, and a second exception to the rule about sessions isn't worth it.
  - *At its time a message comes up on every page, for a minute.* After that, a number in the menu and the list on Home stay. *Trade-off:* the app has to be open. A message that stays for good would cover what is under it, also for someone who uses the keyboard.
  - *The tab knows the next seven times and watches the clock itself.* A tab that is open for longer loads them again. *Trade-off:* what is added, done or deleted on another device only counts here once the student opens Home or Reminders, or loads the page again. Asking the server every minute would keep it awake for everyone.
  - *Only the latest time counts.* After three days away, a daily reminder is due once and not three times. *Trade-off:* nobody sees how many were missed.
  - *Done is saved as "everything up to this time",* in one column, and the times are worked out from the rule when they are needed. *Trade-off:* no history of what was done when. A row for each time would grow without end.
  - *It repeats with the same rules and the same form as an event,* so there is one place that knows about months without a 31st and clocks that change. *Trade-off:* "every hour" and "every year" can't be asked for.
  - *It keeps the timezone it was added in,* like an event, and the list names it after a move. *Trade-off:* 9 AM is still 9 AM at the old place until the student deletes the reminder and adds it again.
  - *Editing keeps what is due,* unless the new times leave that one out. *Trade-off:* a due reminder that moves to tomorrow counts as dealt with.
  - *At most 200 per student,* because every page looks through all of them. *Trade-off:* finished ones count too, until they are deleted.
  - *No notifications on the device yet.* They would need a service worker, a permission and a table of devices, and on an iPhone the app must be on the Home Screen.
- **A limit on what one page of the calendar shows (chosen by Claude):** 3,000 dates in the six weeks, and then it says so. More than that nobody can read, and it keeps the page small. *Trade-off:* which ones are missing is up to chance. A full schedule has a few hundred.
- **Filters on the Taskboard (built):** by tag, priority or due date.
  - *Trade-off:* cards that are filtered out are easy to forget, so the board must say that a filter is on. Moving a card must also keep its place among the hidden ones.
  - *Any of the chosen tags and any of the chosen priorities, but both kinds together (chosen by Claude).* *Trade-off:* "Math and exam" at once can't be asked for.
  - *The browser filters,* because the board already has every task. *Trade-off:* filtering on the server would send less, but every tick would wait for a round trip.
  - *The filter is in the address,* so a reload and Back from another page keep it. *Trade-off:* the Tasks link in the navigation opens the whole board again, and changing the filter can't be undone with Back.
  - *Moves go by the cards that show.* "Move up" and dropping at the top put a card above the hidden ones too when nothing visible is above it. *Trade-off:* without the filter, it can stand higher than expected.
  - *A saved task that the filter hides* gets a message that says so, with a button that clears the filter.
- **Priority on the card (built).**
  - *Trade-off:* the design spec allows four things on a card, and this is a fifth. The spec has to change, and "none" should show nothing.
- **Reminders: one optional morning email (built)** (chosen on 2026-12-29, moved into 3.0 by Ryan on 2026-12-30). Off by default. It lists the tasks that are due soon and names each late task once, the morning after it became late.
  - *Trade-off:* it reuses the app's email and works on every device, but it can miss a deadline early in the day, and it shares the daily email limit with sign-up. Notifications on the device could arrive an hour before, but need a service worker, a permission and a table of devices, and on an iPhone the app must be on the Home Screen.
  - *A job runs every 15 minutes,* and sends to the students for whom it is between 7 and 11 AM and who had none that morning. Vercel's [Schedules](https://vercel.com/docs/schedules) can do that on the free plan (checked on 2026-12-30), and start up to 15 minutes late, so most emails arrive between 7:00 and 7:30. *Trade-off:* they are still in beta. The older [Cron Jobs](https://vercel.com/docs/cron-jobs/usage-and-pricing) are stable, but run only once a day on the free plan, so everyone would get the email at the same moment, which is the middle of the night for some.
  - *A record of what was sent,* with a unique key on student and day, so that a repeated run can't send twice. *Trade-off:* the record is saved before the email goes out. If sending then fails, that student misses a morning instead of getting two emails.
  - *A setting* under Preferences, and a link in the email that turns it off without signing in.
  - *The job is a normal address of the app that needs a secret,* `CRON_SECRET`. *Trade-off:* one more setting on Vercel. A private function needs no secret, but its name in the build has to be guessed right, or the deployment fails, and it can't be tried on your own computer.
  - *Nothing due means no email,* and no record. *Trade-off:* a task for today that is added at 8 AM can still cause an email at 8:15.
  - *Late tasks are named once,* on the first morning after. *Trade-off:* with the email off for a day, or with nobody to send it, that task is never named. The app itself keeps showing it.
  - *At most 10 tasks per list,* then "And 3 more". *Trade-off:* the rest needs a click.
  - *Due soon (chosen by Claude)* means today and the next two days. *Trade-off:* a bigger task further away gets no early warning, but a longer list would repeat every morning.
  - *The link finds the student by a random token,* which is stored with the setting. *Trade-off:* it is an exception to the rule that `userId` only comes from the session, so it may do nothing except turn the email off, and AGENTS.md has to name it. The link opens a page with a button, because mail scanners open links by themselves.
  - *At most 300 a day with Gmail and 60 with Resend,* below their daily limits of 500 and 100, so that sign-up and password emails still go out. *Trade-off:* on a day over the cap some students get no reminder.
- **Offer to add assignments as tasks** during an import, from Canvas, Brightspace and Blackboard *(placed by Claude)*.
  - *Why here:* the morning email lists tasks, so a deadline that stays only an event would be missing from it.
  - *Why three:* Ryan's schools used Brightspace and Blackboard, not Canvas (2026-12-30).
  - *Waits for a real export* from one of them, because each names its events in its own way. Only made-up copies of it go into this repository. *Trade-off:* the names can change. When none is recognized, the student chooses the events by hand.
- **Planned work apart from deadlines (built)** ("Do Blocks" and due dates, "Planned time" in the app) *(placed by Claude)*.
  - *Why here:* it belongs to planning a day and needs the week view first.
  - *Trade-off:* it is the largest item after the views and needs a table. If 3.0 gets too big, this one moves to 3.1.
  - *Chosen by Claude:* a task can have several blocks, blocks may overlap, and one lasts at most 24 hours. Deleting the task deletes them. *Trade-off:* longer work has to be split.
  - *The form asks for a length, from 15 minutes to 4 hours,* instead of an end. *Trade-off:* other lengths can't be chosen, but no end can be before its start.
  - *It is planned from the task or from the deadline on the calendar,* and starts on today. *Trade-off:* nothing can be dragged on the week, which would need its own way for the keyboard.
  - *Only the calendar and the task show it,* and since 2026-12-30 the card on the board. Upcoming, Home and the morning email still list deadlines and events. *Trade-off:* a student who never opens the calendar doesn't see the plan.
  - *An archived task takes its planned time off the calendar,* and restoring it brings it back. A finished one stays, as a record of the work.
  - *With two tabs, the last change wins.* *Trade-off:* the other one is lost without a message, which is only a day, a time and a length.
- **Small ones (built)** *(placed by Claude)*.
  - *Moving all late tasks at once,* from the Past due panel on Home. All of them move or none does, and one Undo takes everything back. *Trade-off:* if one was changed in another tab, none moves and the student has to look again. It moves at most 100 at a time.
  - *Renaming and recoloring an imported calendar.* A newer file keeps both. *Trade-off:* only four colors, not any color as for tags. Red is left out, because the whole calendar would look overdue. "My events" can't be changed yet.
  - *A colored bar at the current section* in the navigation, next to the bold text and grey fill. *Trade-off:* none.

### After v3.0 — Changes From Using It (Released)
Asked for by Ryan on 2026-12-30, after the release. Released on 2026-12-31 (UTC), with migration 0011.

- **Reminders: the time is optional (built).** The form starts with today and no time. How that works was chosen by Claude:
  - *Without a time, it comes at 9 AM,* for the message in the app and for the email. No screen says 9 AM besides the form. *Trade-off:* the hour can't be changed. Someone who wants another one types a time.
  - *Added for today after 9 AM, it is due right away,* until the student presses Done. No email goes out then, and the form says so. *Trade-off:* a new reminder can start as "due". Refusing it, or waiting until tomorrow, would be worse.
  - *It belongs to a day, not to a moment.* After a move to another timezone it stays on the day that was chosen, but still comes when it is 9 AM where it was added. *Trade-off:* far away, that can be the evening before or the day after.
- **Reminders: in the calendar (built),** in the month, week and day and under Upcoming. The page of their own stays, as Ryan wanted. Chosen by Claude:
  - *In the month they only get the room that is left* after tasks and events, because a day shows two things and a daily reminder would hide an exam. *Trade-off:* on a full day, a reminder is only in the "+1 more".
  - *Upcoming lists each reminder once, at its next time.* *Trade-off:* it doesn't show that a daily one comes on the other days too. The month does.
  - *Home leaves out those of today,* since its panel for reminders already has them.
  - *Done, Edit and Delete are in the list of the day.* Editing or deleting is always about the whole reminder. *Trade-off:* one date of a repeating reminder can't be changed on its own, as it can with an event.
  - *A time that has passed says "Over",* whether it was marked as done or missed. The app saves no history of that.
- **Calendar: "New" instead of "New event" (built),** a menu with Event, Task and Reminder. Ryan chose the three on 2026-12-30, after a mockup. *Trade-off:* one more click for an event.
  - *Each opens the form that its own page has,* with the chosen day filled in. After saving, the calendar shows that day.
  - *A task or a reminder starts today if the chosen day is over,* because a deadline that is late from the start is hardly ever meant. An event keeps the day, since writing down what already happened is fine. *Trade-off:* the day in the form can differ from the one that is chosen.
  - *A task can still be saved without a due date.* It isn't in the calendar then, and a message says so.
- **Task cards: planned time and due date (built).** Ryan wants both on the card for now, to find out by using it whether that is too much. Each has its own word and icon, "Planned" and "Due", and a card only shows what the task has.
  - *Only the next planned time,* or the one that is going on. The others are in the view of the task. *Trade-off:* a card doesn't say that there are more. Planned time that is over goes away, also if nothing was done. In a tab that stays open, the card then shows the one after it. For that, the board loads all of the next two days and the first one after them, and loads again on each new day. *Trade-off:* a few rows more than a card shows.

- **Calendar: Upcoming is under the month in a wide window (built).** From 1440px it was one narrow column on the right, which Ryan called "just a strip" that "continues downward". Now the days stand side by side, three in a row, as on Home and in smaller windows. Chosen by Claude:
  - *It has the width of the month, not of the page,* so it stays in place when the chosen day has a lot on it. *Trade-off:* three days in a row instead of five.
  - *No scrolling inside the panel.* *Trade-off:* "Show more days" still makes the page longer, by about half as much as before.

### Patch — UI Bugs From the Round of 2026-12-31 (Released)
Released on 2026-12-31, without a migration. Three testers looked for UI, language and accessibility bugs, and Ryan picked which ones to fix. The two that were left for later are in `missing_and_nice_to_have.md`: the room of an imported event, and what a screen reader says when the month changes. The changes below were chosen by Claude.

- **Focus was wider than the phone after choosing a task with a long title (high).** The form's column now has a set width, and the title is shortened. *Trade-off:* none.
- **A message covered the button with the keyboard focus, for up to a minute (medium).** While a message is open, the page keeps what has the focus above it and gets the same room at its end. *Trade-off:* the page is a little longer while a message is open and the keyboard is used, so it can jump when the message goes. Three reminders opened up are higher than that room.
- **"Move to Complete" put a task last, and "Done" on Home put it first (low).** Both put it first now, because the last things that were finished are the ones to look at. *Trade-off:* a student who sorted that column by hand sees the new one above it.
- **A second entry without a mood took the day's face from the Journal's month (low).** The day shows the newest mood that was chosen, and still leads to the newest entry. *Trade-off:* the face can be from another entry than the one that opens.
- **A task made from an event had the event's address twice (low).** It is left out if the description has a link to exactly that address. *Trade-off:* none.
- **A wrong number of minutes in Focus was shown but not read out (low).** It is an alert if the focus is already in the field, as in the sign-in forms. The error goes as soon as something is typed, or it would be read at every digit. *Trade-off:* a number that is still wrong shows its error again only at the next "Start focusing".
- **Messages stayed at 13px for students with larger text (low).** They are 14px now and grow with the browser's text. *Trade-off:* a long title wraps a little earlier.
- **The color picker was empty in the high contrast of Windows (low).** Its colors stay, because there the color is the content. *Trade-off:* these parts don't follow the student's contrast theme. The names and the code beside them do.
- **On a phone, moving a task by its menu jumped to the top and said nothing (medium).** The page stays where it is, and "Moved to Complete" has Undo for ten seconds.
  - *The focus goes to the card that took its place,* instead of the tabs at the top. *Trade-off:* a keyboard user in a narrow window hears the next card after the move.
  - *Only when the card is gone from the screen,* so a computer, where it is seen in its new column, shows no message. *Trade-off:* there, a wrong move is undone by moving the card back.
  - *Undo puts it below the nearest card that was above it.* *Trade-off:* if cards were sorted meanwhile, that isn't exactly the old place.
  - *Undo is refused if the task has moved on in another tab,* because it would take back that move too. The same goes for "Done" on Home. *Trade-off:* the student has to move the card by hand then.
- **"New note" and Back left a blank note behind, and the same for journal entries (medium).** The first save now creates the note or the entry. Before that, "New note" only opens a page with a new id, so nothing stays behind and the numbers of the Journal have no gaps from it. Asked for by Ryan on 2026-12-31, after the lists had only left blank ones out.
  - *How:* the page's address ends in `?new`, and its first save names version 0, "not created yet". The primary key lets only one save create it, so a repeated save or a second tab can't make two. Later saves name a later version and never create, so they can't bring back a deleted note. *Trade-off:* a tab that never heard of the first save, such as a copy of the tab or one whose answer got lost, still creates the note with its own unsaved text after it was deleted elsewhere. That keeps text, but can bring back a note. Preventing it needs a table of deleted ids. Also, the first save takes three small queries instead of one, and `?new` stays in the address.
  - *A journal entry gets its number with the first save, and keeps the day on which it was opened.* The day is in the address. *Trade-off:* until then its page says "New entry" instead of a number, and a student could change the day in the address of their own new entry.
  - *An account can get full between opening and typing.* The page then says so, keeps the text in the browser and offers to try again.
  - *Text that was typed offline into a new note* exists only in that browser. The lists there say so and offer to open and save it. Each copy names its owner, and the server refuses a save for anyone else, because students can share a computer.
  - *Blank ones from before stay in the database,* out of the lists. The server can't know if a browser still has text for one, so the app never deletes them by itself. They count for the limit of 1,000 notes and 2,000 entries, so the lists show them on an account with 90% of its limit.
- **"Back to Notes" and "Back to Journal" jumped to the top of the list (medium).** They now go back in the browser's history if the list is behind the page, also after turning pages in the Journal, and the list shows the same place. *Trade-off:* a browser without the Navigation API (from before 2026) starts at the top, as before.
- **The month hid an open deadline behind things that are over (medium).** A day shows two things. The first open task is always one of them, a late one before others. Then comes what is still ahead by time, then what is over or done, then reminders. *Trade-off:* the first two things of a day aren't always the ones shown, although those two stay in order of time.
- **Links swallowed the text after them, or weren't links, in Japanese, Chinese and Arabic (medium).** An address now ends at the punctuation of those languages, and one right after a Japanese, Chinese or Thai letter is a link. *Trade-off:* an address that really contains such a sign is cut there. Browsers copy most of them as codes, which still work.
- **Arabic and Hebrew started on the left, and a long title showed its end instead of its start (medium).** The first letter now decides, for every field, title, name and paragraph, with the browser's own `dir="auto"`.
  - *The page itself stays left to right,* because its own words are English. *Trade-off:* a title on the right can stand away from its checkbox or dot, which stay on the left.
  - *In formatted text each paragraph and heading decides for itself, and a list as a whole.* *Trade-off:* a list with items in both directions follows the first one, a list inside a list decides again, and a new, empty line starts on the left until the first letter.
  - *Nothing is stored.* *Trade-off:* there is no button to choose the side by hand, so a Hebrew sentence that starts with an English word starts on the left.
- **What was typed after a new link became part of it (medium).** The text cursor now stands after the link. *Trade-off:* to make a link longer, the student types inside it.
- **Importing a calendar that isn't UTF-8 broke its letters without a word (medium).** UTF-16 is read by its mark. Otherwise the older format of western Europe is used if more than two letters are broken for each one that is fine. The preview then asks to check the letters. *Trade-off:* files in older Japanese or Arabic formats still look wrong, but no longer without a warning.
- **Enter that only accepted a Japanese or Chinese word also added a step or a tag in Safari (medium).** *Trade-off:* this uses a key code that browsers call outdated, because Safari has no other sign. It was only simulated.
- **A username with é or 太 was refused with "Use only letters" (low).** The message and the hint now say "a to z". *Trade-off:* such usernames are still not possible, because two that look the same could be different people.
- **The time field refused "14h30", "14:30 Uhr" and other digits (low).** Wide, Arabic and Persian digits are read too. *Trade-off:* none.
- **Two tags could look the same, "Café" and "Café" (low).** An "é" can be stored in two ways, and a new or renamed tag now always uses the short one. *Trade-off:* pairs that already exist stay, because joining them would need a migration for a rare case.
- **An old tab undid what another tab had changed in a tag, an imported calendar or the profile (medium).** Renaming a tag in a tab from last week also brought back its old color. These forms now send only what was changed in them. *Trade-off:* two tabs that change the same field still overwrite each other without a message. Notes, tasks and events refuse that instead, but here it is only a name or a color. A changed first name also sends the last name, because the full name is made of both.
- **Back threw away a half-filled form without a question (high).** It left the page with the form of an event or a reminder, and hid the one of a task until the next visit. An open form now has its own step in the browser's history, in `FormDialog`, so that covers tasks, events, reminders and planned time.
  - *Back does what Escape does:* it closes an untouched form, and asks "Discard your changes?" if something was typed. With a date picker, a list or the question open, Back closes that first.
  - *Closing the form takes the step away again,* so no press of Back does nothing. *Trade-off:* after saving into another month, the calendar waits a moment until that has happened. After Back has closed a form, the browser's Forward button is active, but does nothing.
  - *Next.js doesn't hear about the form's step,* because it would load the page again. *Trade-off:* this relies on how Next.js keeps its data in the browser's history, so an update of it can break this. The tests in `back-with-a-form.e2e.ts` notice.
  - *Reloading or closing the tab asks too.* The browser words that question itself. *Trade-off:* Safari on iPhone never asks.
  - *Every dialog with a field works this way now,* also a tag, an imported calendar, a calendar file and a link. The dialog that ends a session keeps its text when it closes, so it doesn't ask. *Trade-off:* while a calendar file is being saved, Back does nothing for that moment, because it could no longer stop it.
  - *Two quick presses of Back no longer leave the page or lose an answer (medium).* If the second press came a few thousandths of a second after the first, or while a phone was busy, Chrome dropped the answer to an import that was being saved. The message said "couldn't be saved", but the events were there, and trying again made a second calendar. The app went forward in the history while that press was on its way. It now does so only when the student clicks, touches or types, and a form has two spare steps for presses until then. *Trade-off:* after a reload with an open form, or a link from it to another page, three presses of Back do nothing instead of one. After three presses in a row the app has to go forward by itself, 0.03 seconds later, so a fourth in that moment can still get lost or leave the page.
  - *An import can be sent again safely.* The browser picks the new calendar's id, so the second try finds the first. It says so and changes nothing, because the calendar may have been edited since. *Trade-off:* events that were ticked between the two tries are not added; upload the file again for those. A new event or planned time can still be added twice this way.
  - *Keeping a draft in the browser instead was considered.* It would survive a crash too, but each form would need rules for old drafts and for what stays on a shared computer.
- **Pages crashed with the browser's translation on, and typed text was lost (high).** Ryan saw it on the live app, in a note and in Focus. A translator swaps pieces of text that React still holds, and React fails when it changes something beside one. `lib/translated-page.ts` remembers what an element held before, and puts that back right before React changes it. The translator then translates it again.
  - *React's calls are wrapped, for the whole app.* That is five functions of the browser's `Node`. *Trade-off:* every change to a page takes a little longer, also without a translation, and an error in that file would show everywhere. A mistake in our own code still fails as before.
  - *A `<span>` around each piece of text was considered.* It changes no browser function, but one forgotten place crashes again. Hiding the error, as a well-known snippet does, leaves old text on the screen, such as "Pause" after pausing.
  - *The package `translation-resilience` was considered.* It does the same for Chrome, Edge and Firefox. It is half a year old, has one author and doesn't cover Safari.
  - *A press can get lost if the page is translated before it has started.* React then draws the page again, and the button has to be pressed once more. *Trade-off:* only seen with the processor slowed down 8 times or more. The code of the app comes too late to prevent it.
  - *Only text that was taken out or replaced counts as translated.* What an extension adds beside our text stays, and so does everything in fields and in the editor. *Trade-off:* a translator that rewrites a piece in place, without replacing it, isn't noticed, and React's next change to that piece shows in the original language or beside the translation.
  - *Only the app's name isn't translated.* *Trade-off:* automatic translation still picks odd words, such as "magazine" for Journal. Only an interface in that language would fix that.
  - *Tried by Ryan with a real translator before the release.* Notes saved and Focus didn't crash, but not all text was translated. The tests copy how Chrome, Firefox and Safari change a page, and only the one for Chrome runs in a real browser.

### Patch — Selecting Text With the Mouse (Released)
Released on 2027-01-01, together with the Focus part of 3.1. Reported by Ryan the same day: dragging over "Intel" in a note selected only "ntel". Two testers then looked at every screen with text. The fixes were chosen by Claude.

- **A drag to the left out of a line missed a narrow first letter,** such as "I" or "l", in Notes, in the Journal and in a note beside the timer. ProseMirror, the library under the editor, reads a pointer outside the text as 3px inside its edge, and that is already past the middle of such a letter. The editor is now 2px wider on each side, and nothing moves. *Trade-off:* it relies on a number inside the library. `text-selection.e2e.ts` notices when that changes.
  - *12px were tried first.* A drag could then start beside the text too, but one to the right out of an item of a list selected nothing. A tester found that.
  - *An older ProseMirror was considered.* Since 1.43 it handles drags itself. Going back would also take its other fixes away.
- **In a dialog, a drag to the right out of a field selected the wrong half.** From the middle of "Intel lilac" it took "Intel", so Delete removed the wrong words. Chrome loses track of the pointer when a dialog is centered with `translate`. All dialogs are now centered with margins and look the same. *Trade-off:* none found.
- **Not fixed: the search for a timezone does the same to the left.** Radix places lists like that with a `transform`, and the app can't change that. It is in `missing_and_nice_to_have.md`.
- **Text never got highlighted by itself while typing.** The testers typed with pauses for saving, after a double click, after the formatting buttons and after coming back to the window. *Not tried:* Safari, Firefox, and extensions such as Grammarly.

### v3.1 — Focus, Notes and Journal (Focus Released)
The Focus part was released on 2027-01-01, with migration 0012. Those are the items marked "built". The others, from "Notes" on, are built and come with the next release, with migrations 0013 to 0016. Only searching the Journal by words stays an optional extra.

- **Alert when a phase ends,** and the time left in the tab's title **(built).** *Trade-off:* a browser notification needs a permission, and phones may silence a page in the background, so a sound or notification can't be promised there.
  - *Chosen by Claude:* a soft chime is on from the start, and notifications are off until the student turns them on. *Trade-off:* the first chime can surprise someone in a library, but an alert that nobody finds would be no alert.
  - *Chosen by Claude:* the title counts in minutes. *Trade-off:* less exact than the page, but a tab in the background may only be updated once a minute.
  - *Chosen by Claude:* both choices are saved in the browser, not in the account, because a laptop in the library and a computer at home need different ones. *Trade-off:* they have to be set on each device.
  - *Chosen by Claude:* only an open Focus page alerts, not another page of the app or a closed tab. *Trade-off:* alerts for a closed tab need push messages from a server at the right second, which the free plans don't offer.
  - *Chosen by Claude:* notifications use a small service worker, because Chrome on Android shows no others. It never answers requests or keeps pages, so it can't show an old version of the app. *Trade-off:* one more file that lives in the browser.
  - *Chosen by Claude:* nothing comes more than two minutes late, for example when a laptop is opened again. "Resume or end?" and the screen still say it. *Trade-off:* a device that was asleep at the end stays silent.
- **Changes after the tester round of 2027-01-01 (built, chosen by Claude).**
  - *"End session" saves nothing if the page showed an older phase, or didn't know of a pause in another tab.* The dialog then shows the session as it is now and keeps the notes. *Trade-off:* a second press, but before, the dialog could promise 40 minutes and save one. The tab's own move to the next phase doesn't count as a change, if at most a minute more is saved than it said.
  - *A tab whose countdown ends takes over the phase that another tab is in.* *Trade-off:* it may still chime at its own old end.
  - *A tab where nothing was typed in the scratchpad leaves the saved text alone when it ends the session.* *Trade-off:* none. Two tabs that both typed still overwrite each other.
  - *Two presses of Enter within half a second finish one phase.* *Trade-off:* someone who means both has to wait that long.
  - *"How long did you work?" uses the account's timezone,* like the history. *Trade-off:* it can differ from the clock of the device.
  - *New lengths from Preferences replace what was typed in the start form,* if the student left it open meanwhile. *Trade-off:* typed lengths that were never used are lost.
  - *A tap on a message works while a dialog is open.* It went through to what was behind it, and could end a session. *Trade-off:* since then the message also held off taps on a dialog's last button under it, such as `Save`, for up to a minute on a phone. Fixed the same day, after the release: a dialog and the menu get room at their end while a message is open. *Trade-off:* a short dialog looks emptier and moves a little when the message goes.
  - *Left as they are:* text at 200% on a phone makes the three timer buttons overlap, and in high contrast only the text says which work phase it is, not the dots.
- **Session history** with notes and total study time, and the study time of a task in its view **(built).** *Trade-off:* sessions from before partial work counted show less time than was really worked.
  - *Chosen by Ryan (2026-12-31):* one week at a time, with a bar for each day, the total and the time of each task. No total of all time. *Trade-off:* finding an old session means going back week by week.
  - *Chosen by Claude:* the week goes from Monday to Sunday, as in the drawing, although the months in the app start on Sunday. *Trade-off:* two starts of a week, but a weekend of studying stays in one piece.
  - *Chosen by Claude:* a session belongs to the day it started on. *Trade-off:* time after midnight counts for the evening before, but no session is split in two.
  - *Chosen by Claude:* only sessions that are over are shown and counted, also in the view of a task. *Trade-off:* the time of the open one is missing until it ends, and the page says so.
  - *Chosen by Claude:* a session can be deleted, and its time goes from every total. *Trade-off:* there is no Undo, so it asks first. It can't be edited.
  - *Chosen by Claude:* the time of a deleted task stays and goes under "No task". *Trade-off:* the history no longer says what it was for.
  - *Chosen by Claude:* at most 10,000 sessions for each student, and 200 in the list of one week. *Trade-off:* a limit that hardly anyone meets, but without it one account could fill the database that all share.
- **Flowtime mode (built).** The time counts up, and the student takes a break or ends whenever they want. *Trade-off:* it has no planned end, so the 12-hour rule needs a new column for the last activity to stay exact. *Chosen by Claude:* a forgotten session counts until that last activity. Work on paper after it is lost.
  - *Chosen by Claude:* when nothing happened on the page for more than 15 minutes before the student ends a session, the app asks whether they worked until then or until now. *Trade-off:* one more question for someone who read on paper, but otherwise an evening away would count as work.
  - *Chosen by Claude:* only ending asks. "Take a break" and "Pause" count the whole phase. *Trade-off:* a student who was away and then takes a break gets too much time, but a question before every break would be tiresome.
  - *Chosen by Claude:* keys, clicks and scrolling on the Focus page count as activity, and the server hears of it at most every five minutes. *Trade-off:* after a reload the last activity can be up to five minutes off, and work on other pages of the app doesn't count. "Until now" is there for that.
  - *Chosen by Claude:* breaks count up too, with a hint of about 5, 8, 10 or 15 minutes, which grows with the work. *Trade-off:* nothing says when a break should end, so there is no chime either.
  - *Chosen by Claude:* "Until 2:10 PM" is refused if the student did anything after that in another tab or on another device. The dialog then shows the time as it is now and keeps the notes. *Trade-off:* they have to press "End session" twice. Saving it anyway could drop an hour of real work without a word.
  - *Chosen by Claude:* while the dialog asks how long the student worked, writing in it isn't activity, and "Keep going" leaves the question open for five more minutes. Whoever goes away with the dialog open is asked when they press "End session". *Trade-off:* the last case takes a second press.
  - *Chosen by Claude:* if the server can't be told that the student is at work, the timer says so and goes on, and tries again at most once a minute. *Trade-off:* the message can stay for up to a minute after the connection is back.
- **Finishing a phase early and counting partial work (built).** *Trade-off:* the history becomes more honest, but it changes the rule that only completed phases count, so old and new sessions can't be compared exactly.
  - *Chosen by Claude:* a session that was paused and forgotten counts until the pause, because the student was there to press it. One left running still loses its unfinished phase. *Trade-off:* two rules instead of one.
  - *Chosen by Claude:* the button sends the start of the phase that the student saw, so a press in an old tab can't finish the phase after it. *Trade-off:* a press right after a pause in another tab does nothing and has to be repeated.
  - *Chosen by Claude:* no shortest length. *Trade-off:* a phase finished after seconds is a phase too.
- **Long breaks,** default lengths under Preferences, and a local backup of the scratchpad as in Notes **(built).** *Trade-off:* more settings for a timer that is simple today.
  - *Chosen by Claude:* a long break comes after every fourth work phase, and the four can't be changed. *Trade-off:* some people want two or three, but it is one field less in a form that has grown already.
  - *Chosen by Claude:* long breaks start turned on, with 15 minutes, also for students who have an account already. *Trade-off:* their fourth break is longer than before, but the start form shows it, and one click turns it off.
  - *Chosen by Claude:* a work phase that was finished early counts as one of the four. *Trade-off:* four very short ones also lead to a long break.
  - *Chosen by Claude:* the lengths belong to the account, unlike the chime, so they are the same on every device. Changing them for one session doesn't change them for the next. *Trade-off:* whoever always changes them has to go to Preferences once.
  - *Chosen by Claude:* saving sends only the lengths that were changed, so an old tab can't undo another one. *Trade-off:* two tabs can together make a set that neither showed, but the form shows all three again after saving.
  - *Backup of the scratchpad (built), chosen by Claude:* if the text changed here and on another device, both texts stay, one below the other. *Trade-off:* the student has to tidy up, but nothing is lost. Notes ask instead, which is too much for quick thoughts.
  - *Chosen by Claude:* it compares texts and needs no version number in the database. *Trade-off:* it can show a passage twice when the answer to a save got lost and the text was then changed in the middle.
- **Notes** *(placed by Claude)*: flat folders (no nesting), pinning, archiving, search by words, and undo after deleting. *Trade-off:* 3.0 is already full, so search comes later than it could.
  - **Folders, pinning and archiving (built),** with migrations 0013 and 0014. A row above the cards leads to all notes, each folder and the archive, and each has its own address. The menu on a card and in an open note pins, moves and archives.
  - *Chosen by Claude:* a note is in one folder or in none, and a student can have 50. *Trade-off:* a note that fits two subjects has to choose, but it is always clear where it is, and the row of folders stays usable.
  - *Chosen by Claude:* on larger screens the row of folders shows about three lines and then scrolls, and each folder is cut to one line there. Its heading and the list "Move to a folder" show the whole name. *Trade-off:* with many folders, a distant one takes scrolling, but the notes stay close.
  - *Chosen by Claude:* opening a folder changes the title of the page, such as "Notes in Biology", and a screen reader hears it. *Trade-off:* the title comes a moment after the page, because it waits for the folders.
  - *Chosen by Claude:* deleting a folder keeps its notes, without a folder. *Trade-off:* clearing out an old term means deleting its notes one by one, but one press never deletes a term.
  - *Chosen by Claude:* "New note" inside a folder puts the note there. If the folder is deleted before the first save, the note is saved without one. *Trade-off:* it is then only under "All notes", but its text isn't refused because of a folder.
  - *Chosen by Claude:* pinning, moving and archiving aren't edits. The date on the card stays, and an open note goes on saving. *Trade-off:* a note that was just moved isn't at the top of its folder.
  - *Chosen by Claude:* archived notes are only under "Archived", not in their folder, on Home or in the list for a focus session. They can still be edited, and say that they are archived. *Trade-off:* a folder can look emptier than it is, so the question before deleting it counts them too.
  - *Chosen by Claude:* an archived note keeps its folder and its pin for when it comes back. *Trade-off:* an old pin can bring it to the top again.
  - *Chosen by Claude:* archiving has Undo in a message, and the other two are changed back in the same menu. *Trade-off:* a wrong move takes two more clicks.
  - **Undo after deleting (built),** for notes and journal entries, with migration 0015. Deleting still asks first, and the message on the list then offers Undo for 10 seconds.
  - *Chosen by Claude:* the row of a deleted one stays for a day. It is really removed when the student opens that list on a later day. *Trade-off:* no job has to run, but a student who never opens the list again keeps the row until the account is deleted.
  - *Chosen by Claude:* deleted rows take room in the database, so they count for the limit. On an account that is full without them, the first save of a new one removes all of the student's deleted ones of that kind first. *Trade-off:* deleting makes room at once, but Undo can then come too late. It says so.
  - *Chosen by Claude:* a deleted journal entry keeps its number until it is really gone. *Trade-off:* the next entry leaves a gap in the numbers, as after every delete before.
  - *Chosen by Claude:* a save that arrives after the delete never brings the text back, also from a copy of the tab that didn't know of the first save. It is told that the note was deleted and can copy its text. *Trade-off:* before, such a copy created the note again.
  - *Chosen by Claude:* Undo also brings back text that wasn't saved yet, from this browser. *Trade-off:* the list shows the last saved text until the note is opened.
  - *Chosen by Claude:* a tab never writes its copy over the unsaved text of another tab. Each keeps its own in this browser, up to four of one note, and opening the note after a reload asks which one to keep. Undo relies on this too. *Trade-off:* only one text is looked at per visit, so a reload can show the text of the other tab first.
  - *Chosen by Claude:* Undo is also offered if the answer to the first delete got lost, or if another tab deleted the same one just before. *Trade-off:* in rare cases it is really gone by then, and only pressing Undo says so.
  - *Chosen by Claude:* the time of every message stops while the keyboard focus is in it. If it closes then, the focus goes to where it was before, or to the page. *Trade-off:* a message stays until the focus leaves it, and this relies on how Sonner notices the mouse, because it has no option for it.
  - **Search by words (built),** without a migration. A field above the cards finds the notes that have every word in the title or the text, in any case and also inside longer words. Each result shows the words around the first match, the folder and "Archived".
  - *Chosen by Claude:* it always covers all notes, also the archived ones and those of other folders. The folders are hidden while something is in the field. *Trade-off:* a search can't be kept to one folder, but a note isn't missed because it was put away.
  - *Chosen by Claude:* the number of results names the words, as in "2 notes found for “cell”". *Trade-off:* it repeats the field above, but a screen reader would say nothing when two searches find the same number.
  - *Chosen by Claude:* Undo during a search gives the keyboard focus back to what had it before the message, because the note that comes back isn't on the page. *Trade-off:* the focus isn't on that note as it is in the list.
  - *Chosen by Claude:* no index. The database reads all of the student's text, which takes 0.5 to 0.9 seconds for 1,000 notes of 200,000 characters on a test computer, and up to 2 seconds if a word has letters other than A to Z. For such a word, its letters from A to Z are looked for first, so "übung" takes the long time only if most notes have "bung". 200 notes of two pages take a few milliseconds. *Trade-off:* an index on parts of words would be faster on a full account, but it takes a lot of the 500 MB of the free database and makes every autosave slower.
  - *Chosen by Claude:* a search ends after 3 seconds and says so. The browser asks after a pause of 0.3 seconds, and only one at a time: while an answer is on its way, just the newest words wait. *Trade-off:* with a very full account the result for the last letter can come a moment later.
  - *Chosen by Claude:* notes with all words in the title come first, then the last edited, and the list ends after 50. *Trade-off:* no ranking by how often a word is in a note, but the order is easy to understand.
  - *Chosen by Claude:* the results are links without the menu of the cards. *Trade-off:* pinning or moving a note that was found takes opening it.
  - *Known limits:* an accent counts, so "cafe" doesn't find "café". The text is searched as it is stored, so a word with formatting in the middle of it isn't found, and the address of a link is.
- **Journal: find an entry by date** (Ryan, 2026-12-30) **(built).** The Journal is one book, so it gets no folders. Those are for Notes only. Every date is already loaded with the list, so this needs no query and no migration: a binary search finds the entries around a day in O(log days).
  - *Chosen by Claude:* the name of the month is now a list of all months with entries, by year. *Trade-off:* a month without entries can't be opened, but nobody turns empty pages. With entries in only one month it stays plain text.
  - *Chosen by Claude:* "Find a date" below the month is the browser's own date field. It can be typed in, and phones open their own picker. *Trade-off:* it looks a little different in each browser and follows the device's order of day and month, unlike the month that the task form opens.
  - *Chosen by Claude:* a typed date is looked up after a pause of 0.7 seconds, on Enter or when the field is left, because half of it can be another real date. A picked one is looked up at once. *Trade-off:* the keyboard waits a moment, but a screen reader hears one result instead of three.
  - *Chosen by Claude, a day with several entries:* a click shows them below the month to choose from, the newest first, and the keyboard focus goes there. Until now it opened the newest. *Trade-off:* one more click on those days, but no entry stays hidden behind another.
  - *Chosen by Claude, a day without one:* the page says so and lists the nearest entry before and after. In the month such a day still can't be clicked. *Trade-off:* it can't offer to write one for that day, because entries get today's date by themselves.
  - *Chosen by Claude:* the month is in the address, and a small calendar between "older" and "newer" leads from an entry to its month. *Trade-off:* it isn't there on phones, where the list is one tap away, but shows the newest month.
- **Journal: link an entry to a task or focus session** *(placed by Claude)* **(built).** The columns were there since v1, so this needs no migration. *Trade-off:* the page of an entry has one more thing that can be filled in.
  - *Chosen by Claude:* the task is a list next to the type, and is saved with the text. It offers the open tasks and the one that is chosen already, as in Focus. *Trade-off:* a finished task can only be reached by starting from a session with it.
  - *Chosen by Claude:* on a phone, type and task are below each other, each beside its label. *Trade-off:* the text begins about 30px lower, but a task can be read before it is chosen.
  - *Chosen by Claude, a focus session isn't picked from a list:* "Write about this session" opens the entry, after a session ends and in the history. The entry starts as a session reflection with the session's task. *Trade-off:* an entry that exists already can't get a session, and the link can't be taken off, but the page needs no second list with hundreds of times in it.
  - *Chosen by Claude, one entry for each session:* if there is one, the button opens it. *Trade-off:* a second thought goes into the same entry. Two tabs that open a new one at the same moment can still make two, and then the history leads to the newest.
  - *Chosen by Claude:* the offer after a session goes away when the Focus page loads again. *Trade-off:* it can be missed, but the history has the same button.
  - *Chosen by Claude:* the tab remembers what happened to the session since the Focus page loaded, because Next.js can build that page again from old data on the way back. *Trade-off:* a change in another tab only shows after "Resume" or a reload, as before.
  - *Chosen by Claude:* the entry names its session and leads to that week in the history. The view of a task doesn't list its entries. *Trade-off:* from a task, nothing shows that something was written about it.
  - *Chosen by Claude:* an entry always outlives its task and session. If one is deleted while the student writes, the save goes through without the link. *Trade-off:* nothing says that the link is gone.
- **Journal: undo after deleting** *(placed by Claude)* **(built),** together with Notes above.
- **Optional extra: search the Journal by words,** with the search from Notes. Ryan only asked for dates. *Trade-off:* little extra work once Notes has it, but one more control in a book that is meant to be calm.
- **Formatting buttons for task descriptions** *(placed by Claude)* **(built).** The view of a task already showed the formatting, and the editor from Notes is reused. *Trade-off:* the task form gets heavier to load.
  - *Chosen by Claude:* the editor loads when the first form opens, not with the board. Until then the description can be read but not changed. *Trade-off:* on a slow connection, the description has to be waited for while the other fields work already.
  - *Chosen by Claude:* if it can't load within six seconds, a plain field that takes Markdown stands there until the form closes. *Trade-off:* the buttons don't come back in that form, but nobody loses their cursor in the middle of a word.
  - *Chosen by Claude:* opening and saving a task leaves its description exactly as it was. Once the text is changed, all of it is written anew, for example with `-` in place of `*` for a list. *Trade-off:* the Markdown can look different from what was typed years ago, but shows the same.
  - *Chosen by Claude:* Tab always leaves the description, also in a list, because Escape closes the form and can't free the keyboard as in Notes. *Trade-off:* a list can't be indented here. One that is indented already stays so.
  - *Chosen by Claude:* on phones the seven buttons stand above the text and not over the keyboard, because the form scrolls by itself there. *Trade-off:* in a long form they can be out of view while someone writes.
- **Tasks from repeating events** *(placed by Claude)* **(built).** "Add to tasks" is now on every date of a repeating event, own or imported. *Trade-off:* it lifts a rule from v1.
  - *Chosen by Claude:* a task belongs to one date of the event, and every date can have one. *Trade-off:* a task for each class has to be added one by one, but nobody gets 30 tasks with one click.
  - *Chosen by Claude:* only the date whose task has the same deadline is hidden, and only for imported events, as with those that come once. *Trade-off:* the class is then in the calendar as a task, without its end.
  - *Chosen by Claude:* a changed date keeps its task, and the task moves along unless the student gave it another date. *Trade-off:* none that was found.
  - *Chosen by Claude:* when the whole event moves, each task goes to the date on the same day, or else as many days later as the event moved, up to six. A class that only starts on a later one of its days has not moved, and the task of a date that it lost stays where it is. *Trade-off:* after a larger move the tasks stay where they are, because the event is then likely a new plan, such as another term.
  - *Chosen by Claude:* after "Add to tasks" or "Restore task", the keyboard focus is on "In your tasks" in the same place. If the task replaces an imported event, the focus goes to the heading of the day, but the page doesn't scroll there. *Trade-off:* on a long day that heading is out of view, and the next Tab scrolls up.
  - *Chosen by Claude:* a task whose date was deleted or canceled stays, as do all of them when the event or the calendar is deleted. *Trade-off:* the student has to delete tasks that are no longer needed, but never loses one.
  - *Chosen by Claude:* a task made before its event began to repeat now belongs to the first date. *Trade-off:* in an imported calendar that date is hidden from then on, while the task has the same deadline.

### v3.2 — Flashcards & Quizzes

- Create, edit and delete cards, generate quizzes from them, questions with several right answers, and past attempts.
- *Chosen by Claude:* an attempt copies its questions when it starts, so editing a quiz never changes an old result, and a student keeps at most 200 attempts. *Trade-off:* the copies take space, so the oldest results are deleted.
- *Why last:* they are almost an app of their own, with six of version 3's nine new tables, and nothing else in version 3 needs them.
- *Trade-off:* the app stays a planner without a way to practice for longer. Ryan left the place to Claude on 2026-12-30, and they stay last. They can still move earlier, because they depend on nothing in 3.0 or 3.1. The scheduling of cards in v4 needs them first.
- **Decks and cards (built).** "Flashcards" is a section of its own, with a list of decks and a page for each deck.
  - *Chosen by Claude:* it is in the side menu and not in the phone's bottom bar, as Ryan decided for new sections. *Trade-off:* one more tap on a phone.
  - *Chosen by Claude:* a card belongs to one deck, and a deck has no folder or tag. *Trade-off:* the same card can't be in two decks, but deleting a deck is easy to understand.
  - *Chosen by Claude:* both sides take the formatting of task descriptions, up to 1,000 characters, and no pictures. *Trade-off:* a diagram has to be a link, because the app has nowhere to store files.
  - *Chosen by Claude:* "Add and write another" keeps the form open, because cards are written many at a time. *Trade-off:* the form has two buttons that save.
  - *Chosen by Claude:* deleting a card or a deck asks first and can't be undone. *Trade-off:* unlike notes, but a card is short, and Undo would need deleted cards to be kept, counted and cleaned up.
  - *Chosen by Claude:* a card changed in another tab since the form was opened isn't overwritten. The form says so and keeps what was typed. *Trade-off:* the student copies the text by hand.
  - *Chosen by Claude:* a deck shows its newest 50 cards and then "Show all". *Trade-off:* one more click in a long deck, but the page stays quick on a phone.
  - *Chosen by Claude:* at most 100 decks, 500 cards in a deck and 5,000 cards in total. Studying and quizzes load a whole deck, so a deck needs a limit of its own. *Trade-off:* a very long list of words has to be split.
- **Study a deck (built).** One card at a time, first the front and then the back, in the order in which the cards were written or shuffled.
  - *Chosen by Claude:* nothing is saved, neither how often nor how well. *Trade-off:* the app can't say which cards to repeat. Ratings and a schedule come together in v4, because one without the other helps little.
  - *Chosen by Claude:* a round that was left in the middle goes on there, until the page is loaded again. *Trade-off:* it isn't there on another device.
  - *Chosen by Claude:* a button turns the card, a click on the card too, and the arrow keys go through the deck. The card turns without an animation. *Trade-off:* it looks plainer than in other apps, but is calm and works with reduced motion and a screen reader.
  - *Chosen by Claude:* the front always comes first. *Trade-off:* practicing the other way around, as with words of a language, needs a second deck.
- **Quizzes from a deck, and questions of your own (built).** A quiz is a list of questions that can be edited afterwards, or written by hand from the start.
  - *Chosen by Claude:* the front of a card asks, its back is the right option, and three backs from the same deck are the wrong ones. *Trade-off:* in a deck with mixed subjects a wrong option can be easy to spot, but the app needs no AI, and nothing leaves it.
  - *Chosen by Claude:* a wrong option never says the same as the right one, so "thymine" and "**Thymine**." count as one answer, and it never comes from a card with the same front. *Trade-off:* two backs that mean the same in other words, such as "H2O" and "water", can still stand side by side.
  - *Chosen by Claude:* with fewer than three wrong answers, the student thinks of the answer, looks at it and says whether they knew it. *Trade-off:* a small deck gives no options to choose from, but also none that are silly.
  - *Chosen by Claude:* the questions are copies. Changing a card later doesn't change a quiz. *Trade-off:* a typo has to be corrected twice, but a question that was edited by hand is never overwritten.
  - *Chosen by Claude:* two options written by hand may be as close as "AA" and "Aa", and only the same text twice is refused. *Trade-off:* the app doesn't notice "Yes" beside "yes".
  - *Chosen by Claude:* a question has two to six options, and one or more of them are right. *Trade-off:* no texts to type in as an answer, which the app could not grade fairly.
  - *Chosen by Claude:* the page of a quiz hides the answers until "Show answers" is pressed. *Trade-off:* checking a new quiz takes one more click. The answers are in the page's data, so someone who looks there can cheat themselves.
  - *Chosen by Claude:* new questions go to the end and can't be moved, because every attempt mixes them. *Trade-off:* questions that build on each other don't work.
  - *Chosen by Claude:* at most 200 quizzes of 50 questions. *Trade-off:* a whole deck of 500 cards doesn't fit in one quiz.
- **Take a quiz (built).** One question at a time, in another order every time, and then the result with every answer.
  - *Chosen by Claude:* an answer is saved and graded at once, and can't be changed afterwards. *Trade-off:* it is practice and not an exam: no going back to think again, but the student learns from a mistake while the question is fresh, and leaving in the middle loses nothing.
  - *Chosen by Claude:* the browser learns which options are right only after the answer, except for questions that the student checks alone. *Trade-off:* every answer needs a connection. Without one the choice stays on the page, and the button can be pressed again.
  - *Chosen by Claude:* with several right options, all of them and no other have to be chosen, and the question says "Choose all that apply". *Trade-off:* half right counts as wrong, but the score is easy to understand.
  - *Chosen by Claude:* a question can be skipped and comes back at the end. "Finish now" ends the quiz early, and what has no answer counts as wrong. *Trade-off:* it doesn't ask first, because the quiz can be taken again at any time.
  - *Chosen by Claude:* a quiz that isn't finished goes on, also on another device, and the button says "Continue quiz". *Trade-off:* to start over, the open one has to be finished first.
  - *Chosen by Claude:* no clock and no grades. The percentage is rounded down, so only a perfect result says 100%. *Trade-off:* no practice under time pressure. Focus mode has a timer.
  - *Chosen by Claude:* the newest 20 results of a quiz are kept, 200 in all quizzes together. *Trade-off:* the oldest one is deleted without a question when a new one starts.
- **Past results (built).** The page of a quiz lists them with score and date, each opens with its answers, and the list of quizzes shows the last one.
  - *Chosen by Claude:* they stand above the questions, the newest five first and then "Show all". *Trade-off:* the questions start further down.
  - *Chosen by Claude:* a percentage and no chart. *Trade-off:* progress has to be read from the list, but the quizzes of most students have only a few results.
  - *Chosen by Claude:* one result can be deleted after a question, and can't be brought back. *Trade-off:* as with cards.

### Taken Out of v3 on 2026-12-30

| What | Where it went | Why, and the trade-off |
| :--- | :--- | :--- |
| Browser extension that blocks sites | "Later" below | Ryan: "Browser extension can really wait honestly". It is a second codebase with its own store review. Until then nothing stops a student from opening other sites during a session. |
| "Blocked by" links between tasks | Cut | They suit a team, and need a table, a lock and a check for circles. A checklist covers most of it for one student, but it can't show that one task waits for another. |
| Checking off steps on the card | Cut | The view of a task does it, and the cards stay simple. It takes one more click. |
| Files on tasks | "Later" below | There is nowhere to store them. Links work until then. |

---

## v4 — Expansion & Automation (Future)
- **Active Recall:** FSRS/Leitner scheduling, confidence ratings (*Again / Hard / Good / Easy*), "Retry Missed Questions".
- **Automation: calendars that update themselves** (Ryan, 2026-12-31: a nice-to-have, "auto update ics"). A student pastes the calendar link from Brightspace, Canvas or Google once, and the app fetches it again by itself. Today they download a new file and upload it. The points below are suggestions by Claude, nothing is decided:
  - *When it fetches:* when the student opens the app and the last fetch is more than a few hours old, plus an "Update now" button. *Trade-off:* it costs nothing for students who are away, but the morning email can miss a change made since their last visit. Fetching in the job that already runs every 15 minutes, a few calendars per run, would fix that without using more of Vercel's free runs. It is more work, so it can come second.
  - *How fresh it is:* only as fresh as the school's own feed. Canvas can lag up to 24 hours, so the app shows when it last fetched and never promises "live".
  - *The link is a secret:* anyone who has it can read the calendar. It is stored encrypted, never written to a log, and not shown in full again after saving. *Trade-off:* the encryption key is one more secret to keep on the server, and losing it means that every student pastes their link again.
  - *The server opens an address that a student typed:* without protection, someone could make it call internal addresses (SSRF). It accepts only `https`, refuses private and local addresses, connects to the exact address it checked, checks every redirect again, and stops at a time limit and the size limit of an upload. *Trade-off:* a school that offers its feed only inside its own network won't work.
  - *What a student changed stays:* the same rules as a re-upload. Untouched tasks move, edited tasks stay put, and deleted events stay deleted. *Trade-off:* nobody looks at a preview first, so the app says afterwards what changed.
  - *A bad answer must not empty the calendar:* an error, a sign-in page or a cut-off file changes nothing. If a feed suddenly has no events, the app keeps the old ones and asks. *Trade-off:* a calendar that was really emptied needs one click.
  - *Free limits:* a feed that is the same as last time is recognized by a saved fingerprint, so the events are neither read nor written.
  - *Before building:* try a real Brightspace link. Only files written for the tests have been imported so far. It needs nothing else from version 4, so it can move earlier.
- **Automation: Guided 10-Min Weekly Review** (pulls next 14 days + weekly Journal reflections + Do Blocks).

---

## Later (No Version Yet)
- **Focus:** Caterpillar-to-butterfly progress animation.
- **Focus: browser extension that blocks distracting sites** while a session runs (moved here from v3 on 2026-12-30). *Trade-off:* a website can't block other sites by itself, so this needs a separate extension to build, publish and keep working in each browser.
- **Taskboard: files attached to a task (moved here from v3 on 2026-12-30).** Ryan took it out because the app has nowhere to store files.
  - *Until then:* links. A web address in a description or a step can be clicked in the view of the task, so a file can stay in Google Drive or Canvas. *Trade-off:* the file can be moved or deleted there without the app knowing, and it needs that service's sign-in.
  - *Option for later:* the Supabase project that holds the database includes file storage, so no separate CDN is needed. Free, checked on 2026-12-30 on [Supabase's pricing page](https://supabase.com/pricing): 1 GB in total, 50 MB per file, 5 GB of egress a month. All students share that. *Trade-off:* it needs private access per user (the server hands out links that expire), a limit per student and per file, a check of the file type, and a cleanup, because deleting a row in the database doesn't delete its file.
  - **"Add from Drive" (Ryan, 2026-12-30: "later down the line as well, we'll just do links for now").** A button that opens Google's own file picker and saves only the link and the name of the file. The app would see just the files a student picks (the `drive.file` permission), never the whole Drive. *Trade-off:* no storage or cleanup of our own, but it needs a second Google permission, also from students who sign in another way, and it leaves out files that aren't in Drive. Someone without access to the file can't open the link.
