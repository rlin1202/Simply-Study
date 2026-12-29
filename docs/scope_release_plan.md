# Simply Study — Scope & Release Plan

**Goal:** Study web app that any student can sign up for, with no community features: everyone sees only their own data. Use it to track deadlines, manage tasks, focus, take notes, and journal.  
**Budget:** $0/month on permanent free tiers, plus a domain name if email moves to Resend.

## Hard Engineering Guardrails
- **Data Access:** All Drizzle queries live in `db/queries/` and require `userId`. ESLint blocks raw `db` imports outside `db/**` and `tests/**`.
- **Supabase Lockdown:** Never use `@supabase/supabase-js` for DB queries (`auth.uid()` is empty with Better Auth). Enable RLS with zero public policies on all `public` tables. *(v3 exception: one server-only module strictly for Supabase Storage.)*
- **Isolation Tests:** Every API route and Server Action must have a test verifying User B cannot read or mutate User A's rows.
- **Migrations & CI:** Use versioned migrations (`drizzle-kit generate` + `migrate`), never `drizzle-kit push`. CI must pass `typecheck`, `lint`, `test`, and Playwright E2E against Docker Postgres. Agents never receive production DB credentials.

---

## v1 — Barebones Test (Current Target)
*Ship a reliable daily loop: import deadlines → manage tasks → focus → take notes/journal.*

- **Auth:** Self-hosted Better Auth (`@better-auth/drizzle-adapter`), lazy `user_profiles` upsert. Anyone can sign up.
  - Google, GitHub, or email and password. Signing in with a password takes the username or the email.
  - Everyone has a first name, last name and unique username. Google and GitHub users choose theirs at `/welcome` after their first sign-in.
  - No account works before its email is verified. Unverified sign-ups are deleted after 24 hours or when the same email signs up again.
  - Errors never reveal whether an email has an account. Attempts are limited per network, account and inbox, and counted in Postgres.
- **Home:** The start page. Shows the focus session or the last Ready-to-Resume note, past due tasks and today, the next 7 days, the 3 newest notes and the newest journal entry. It only reads, except for the "New entry" button.
- **Taskboard:** Cards (title, Markdown description, color-token tags, optional `due_date`/`due_at`), `todo` → `in_progress` → `done` workflow, optional sub-task checklists.
- **Calendar & `.ics` Upload:**
  - Pulls dated tasks + one-time `.ics` file upload with preview checklist.
  - Dedupe key: `(user_id, calendar_source_id, ics_uid, recurrence_id)` (`recurrence_id` defaults to `''`).
  - Imported events are **read-only**; edits happen on the linked `tasks` row.
  - Re-upload prompts **"Update existing calendar"** or **"Import as new calendar"**. Updating compares the event's old date to the task's due date: untouched tasks move, user-edited tasks stay put, soft-deleted events stay deleted unless toggled.
  - **Hide rule:** Hide an imported event *only* if its linked task is unarchived AND has a due date.
  - **v1 restriction:** Disallow converting recurring events or modified occurrences (`rrule IS NOT NULL OR recurrence_id <> '' OR master_event_id IS NOT NULL`) into tasks.
  - Note in UI: raw Canvas `.ics` feeds can lag up to 24h and omit ungraded To-Do items.
- **Notes (Minimal):** Flat Markdown notes with debounced autosave ("Saving…" / "Saved") and `localStorage` backup (`content_version` optimistic concurrency).
- **Journal (Minimal):** Auto-dated, auto-numbered entries (`Entry #1, #2, …`), total count via `COUNT(*)`, optional `entry_type` and `1–5` mood tag, reusing Notes' autosave + `localStorage` backup.
- **Focus / Study Session:** Modifiable Pomodoro timer, in-session scratchpad, Ready-to-Resume exit prompt (*Where did you stop?* + *Exact next step?*). A running session is a distraction-free mode without the app's navigation: the timer, an optional task, an optional page from Notes that can be edited, and the scratchpad. Tasks due within 7 days show before starting and on breaks, and stay behind a button during work. Returning to an active session prompts **"Resume or end?"**. 12-hour rule is strictly automatic stale-session cleanup (`abandoned`), preserving completed phase time (`actual_work_seconds`) and discarding only the unfinished phase.

---

## v1.1 — Settings & Tags (Next)
*Four small pull requests, in this order, after email and password sign-up. No migration.*

1. **Settings with tabs, Profile and Account.** Each tab has its own address, so the back button, refresh and links work and a tab loads only its own data. `/settings` opens `/settings/profile`.
   - **Profile:** first name, last name and username, with the same rules as at sign-up. A unique index decides who gets a username.
   - **Account:** shows the email. "Send link" emails the same link as "Forgot password?", which also lets Google and GitHub users set a first password. "Sign out all" ends every session, including this one.
2. **Tags tab:** rename, recolor and delete.
   - Tasks store a tag's id, so a rename updates one row, O(log n), and every card shows it.
   - A name that is taken in any letter case is refused. The unique index decides. Changing only the case of the tag's own name works.
   - Deleting first says how many tasks use the tag, then removes it from them, O(k) for k tasks. The tasks stay.
3. **Preferences tab:** the timezone, used by both the Calendar and the Taskboard. Offer to switch when the device is in another one. A change never edits a deadline: `due_at` is a moment and is only shown differently, and `due_date` stays the same day.
4. **Storage limits per user:** refuse a new task, note, journal entry, tag or calendar past a generous limit, because everyone shares one 500 MB database. Never delete existing data. Counting before the insert can let two requests at once go one over, which is harmless, so it needs no lock.

**Before sharing the app widely:** download all your data as one file, then delete your own account. Both go under Account.

---

## v2 — Still Being Decided
*Ryan is still adding to this list. It is a plan only: build nothing from it until Ryan says to start.*

- **Production checks:** some bugs only appear on the live app. With wrong database settings the build passed and `/login` returned 200, but nobody could sign up.
  - **Live check after every deploy:** ask the live app to run a real database query, and report a failure. A page that loads proves nothing, because some pages never touch the database. The answer says only whether it worked, never the host or the error.
    - *Trade-off:* it finds a bad release only once it is live, but it is the only check that uses the real settings. Instant Rollback on Vercel undoes the release. Anyone can open its address, so the query must stay tiny.
  - **A test for every production-only bug:** reproduce it in a test that fails without the fix. The first cases are a wrong database host, a malformed or wrong database certificate, and a database connection that times out.
    - *Trade-off:* a local stand-in never behaves exactly like Vercel and Supabase, so these tests stop known bugs from coming back and the live check catches new ones.
  - **Find the cause of the live database timeouts:** "Connection terminated due to connection timeout" hit three page requests on 2026-12-29 (Notes, Focus and Home). Each failed less than 0.1 seconds after its request started, although the app waits 10 seconds for a connection. One unproven guess is that Vercel paused the server while it was connecting. Start with a test that reproduces it.
- **Landing page:** shows signed-out visitors the app's goal and its features. Design chosen: "The desk", where each tool is an object on a desk and then gets its own color block.
  - *Trade-off:* it explains the features most clearly of the three mockups, but it is the loudest and needs new drawings. "A study day" would have reused the art from Home.
- **New browser tab icon:** replaces the Next.js default. Chosen: the book roof, a house with an open book as its roof.
  - *Trade-off:* it matches the house in the emails, but a lit window would have been clearer at tab size.
- **Better looking emails:** design chosen: "The view", with the house from Home on top at a different time of day in each email. Each email is sent as HTML with the plain text next to it, and still works when a mail app blocks the picture.
  - *Trade-off:* every email then has two versions to keep in step, and the pictures must be hosted, because many mail apps don't show SVG.
- **"Your password was changed" email:** sent right after a new password is saved. It says when that happened and links to "Set a new password" in case it was someone else. It uses the same design.
  - *Trade-off:* it uses up part of the daily email limit. If it can't be sent, the new password must still count.

**Suggested, not decided:**
- Tell server errors apart from a lost connection. Both now say "Check your connection and try again", which hides the real cause.
- **Pinging the live app on a schedule,** most likely with UptimeRobot.
  - *Would help with:* telling Ryan by email when the app is down, and keeping the free Supabase project from pausing after about a week with little use.
  - *Would not fix:* the database timeouts. Vercel can pause a server right after it answers, even if it was pinged a minute ago, and busy times start extra servers that a ping never reaches.
  - *UptimeRobot:* needs no code. The free plan checks every 5 minutes and can look for a word in the answer. That is about 8,600 requests a month, of Vercel's free 1,000,000. But it is one more outside account, and it checks from one place only.
  - *A scheduled GitHub Action:* needs no new account, but it may start late, and GitHub turns it off in a public repository after 60 days without activity.
  - *What to ping:* an address that queries the database, because `/login` loads even when the database is down. `/api/auth/ok` works today (look for `"ok":true`), but it only reaches the database through its rate limit. The live check after each deploy may need its own address, and both could use it.

---

## v3 — Refined Core (Future)
- **v1 Polish:** Fix UX/autosave friction from v1 dogfooding. Color accent on the current section.
- **Taskboard:** File/link attachments (Supabase Storage) + Jira-style `blocks / is blocked by` dependencies (soft lock badge, active filtering, auto-clear on completion, transactional cycle guard). Filters, priority on the card, and checking off steps on the card.
- **Calendar:**
  - Adding, editing and deleting your own events by hand: one-time first, then repeating with the same form. They go into the user's `native` calendar and need a storage limit too.
  - Week and day views next to the month view.
  - Visual split of Due Dates vs. Do Blocks, one-click Roll Forward for overdue tasks, reminders.
  - Tasks from repeating events, deleting one date of a series, renaming or recoloring a calendar, full and readable event descriptions.
- **Focus:** Flowtime mode toggle. Alert when a phase ends, time left in the tab's title, finishing a phase early and counting partial work, long breaks, default lengths under Preferences, session history, and a scratchpad backup.
- **Notes:** Flat folders (no nesting), pinning, archiving, rich-text formatting (also in task descriptions), search, and undo after deleting.
- **Journal:** Link an entry to a task or focus session; search and undo as in Notes.
- **Flashcards & Quizzes:** Basic CRUD, generate quizzes from flashcards, multiple-answer support, attempt history.
- **Extension:** Companion browser extension site blocker synced to active Focus Session.

---

## v4 — Expansion & Automation (Future)
- **Active Recall:** FSRS/Leitner scheduling, confidence ratings (*Again / Hard / Good / Easy*), "Retry Missed Questions".
- **Automation:** Live `.ics` feed sync (on-open TTL + sparse polling), Guided 10-Min Weekly Review (pulls next 14 days + weekly Journal reflections + Do Blocks).

---

## Later (No Version Yet)
- **Focus:** Caterpillar-to-butterfly progress animation.
