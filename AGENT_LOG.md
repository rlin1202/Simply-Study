# Agent Log

## 2026-12-25: v1 database schema

- **Superkeys:** declare `(user_id, id)` with `unique()`, not `uniqueIndex()`. drizzle-kit emits indexes after foreign keys, so an index-only key makes the migration fail.
- **Scoped `SET NULL`:** Drizzle cannot express `ON DELETE SET NULL (<col>)`. The four nullable composite FKs say `restrict` in TypeScript, and `drizzle/0001_rls_and_scoped_set_null.sql` is the source of truth. Check later generated migrations for changes to these FKs.
- **Advisory lock:** keep the lock in its own statement. Under `READ COMMITTED` a statement's snapshot is taken before it waits, so a combined lock and `MAX` reads stale data.
- **Invariant tests:** use raw SQL, assert the constraint name as well as the error code, and pair rejections with an accepted control. Adding a user-owned table means extending the seed and `V1_TABLES`.
- **Checks:** run `pnpm build` before `pnpm typecheck` on a fresh checkout, because the build generates Next's types.

## 2026-12-25: CI and Codex review rules

- **Gate vs. reviewer:** GitHub Actions is the deterministic merge gate. Codex only comments, so its rules cover what tests and lint cannot see.
- **Migration drift:** CI reruns `db:generate` and fails if `drizzle/` changes, which catches a schema edit without a migration.
- **ESLint gap:** the raw `db` rule misses `await import("@/db")` and `new Pool()`. A review rule covers them until ESLint does. *Outdated: the next entry closed this gap.*
- **Not yet in CI:** Playwright E2E, which the scope doc requires. *Outdated: `verify` runs the browser tests now.*

## 2026-12-25: Close the raw database lint gap

- **Dynamic imports:** `no-restricted-imports` ignores `import()`, so `no-restricted-syntax` matches `ImportExpression` nodes too.
- **Block the driver, not `new Pool()`:** banning imports of `pg` and similar packages also covers `Client`, renamed imports and Drizzle's own connection helper.
- **Limit:** ESLint cannot check an import path built at runtime. The Codex review rule covers that.

## 2026-12-25: Codex review as a merge gate

- **Comments cannot block a merge:** Codex posts no check, so a small workflow turns its summary comment into a `codex-review` commit status.
- **Fail closed:** a status belongs to one commit, so an unreviewed push has none and stays blocked. Unknown states fail.
- **Trusted code:** `issue_comment` workflows run from `main`, so a pull request cannot change the script that judges it. It also means the status starts one pull request after the workflow is merged.
- **Violation test:** Codex caught 10 of 10 planted rule violations that `verify` passed, with no false alarms.

## 2026-12-25: Google and GitHub sign-in

- **Only source of `userId`:** `requireUserId()` in `lib/auth/session.ts` (pages and Server Actions) or `getUserId()` (route handlers, which answer 401). Both read cookies, so keep the calling component inside `<Suspense>`.
- **Allowlist:** the `user.create.before` hook needs a verified email, or anyone could type an invited address into a provider. It runs at sign-up only, so removing an invitation does not sign out an existing user. *Outdated: anyone can sign up since 2026-12-26, and the table is gone. The email must still be verified.*
- **No adapter transactions:** the hook queries on its own connection. Inside a transaction, two sign-ups would hold both production connections and wait forever.
- **Fixed 30-day sessions:** Server Components cannot set cookies, so sliding expiry would extend the row but not the cookie.
- **Test isolation:** Vitest runs files in parallel on one database. Cleanup by a shared email domain deleted another file's users, so each file uses its own domain.

## 2026-12-25: Design tokens and themes

- **One source for colors:** components name a role (`bg-card`), and `.dark` changes what the role resolves to. No component needs a `dark:` color of its own.
- **No theme flash:** next-themes sets the class with an inline script before the first paint. That makes `<html>` differ from the server's HTML, hence `suppressHydrationWarning` there and nowhere else.

## 2026-12-25: Navigation shell and base components

- **shadcn/ui output is a starting point:** its defaults break the design spec (glow focus rings, `border` on outline buttons, `bg-black/50`, 300 to 500 ms motion). Check every added component against the spec, and remove the variants nobody uses.
- **`cn` is an npm package now:** the shadcn CLI imports it from `cn`, which is published by shadcn, so there is no `lib/utils.ts`.
- **One `<h1>`, one header:** `AppPage` moves the same header with CSS instead of rendering one for each screen size.
- **Drawer focus:** Radix skips links when it picks the first element to focus. The close button comes first in the DOM so focus starts at the top.

## 2026-12-25: Login page and signed-in shell

- **The layout check is for convenience only:** a layout is not rendered again when you move between its pages. Every page and Server Action must call `requireUserId()` itself.
- **The error code picks a message:** `/login?error=` is text anyone can put in a link, so it is looked up in a list and never displayed.

## 2026-12-25: Focus timer logic

- **No tick counter:** `lib/focus` works out all times from saved timestamps and a `now` argument, so there is no drift and tests need no fake clock.
- **Late completion:** a planned phase counts for its planned length only, and the next phase starts when the student returns.
- **12-hour rule:** it counts from the last pause or the running phase's planned end, not from `started_at`. `phase_started_at` is not the last activity, because resuming moves it to before the resume. The unfinished phase never counts, even if its planned time has passed.
- **For the query layer:** read the session with `FOR UPDATE`, run `abandonIfStale` first, and save in the same transaction. Do not compare `phase_started_at` for equality, because Postgres stores microseconds and `Date` only milliseconds.

## 2026-12-25: Taskboard

- **Sort keys:** a move writes one row, because there is always room for a key between two others. The server picks the key under a per-user lock, and counts archived tasks as neighbours so restoring one never creates a tie.
- **Day or moment:** `due_date` is text such as `2027-01-15` and must not go through `new Date(text)`, which reads it as UTC midnight. Use `fromLocalDay` and `toLocalDay`.
- **The visitor's clock:** anything that depends on now or the timezone waits for `useNow()`, or the server's HTML will not match.
- **Moved cards lose focus:** a card that changes column is a new element, so the board puts focus back on its menu button.
- **`error.tsx` gets `retry`, not `reset`,** in this version of Next.js.

## 2026-12-25: `.ics` parser

- **Two levels of failure:** a cut-off or broken file is refused, because its missing events would look like deletions on a re-upload. A broken event is skipped and reported, and its UID goes in `unreadableUids` so a re-upload keeps the old copy.
- **Unfold before decoding:** `.ics` lines are folded by byte count, which can split a UTF-8 character.
- **Wall time to instant:** the offset depends on the instant you are looking for. Try the offsets from a day before and a day after, and check which one is consistent.
- **Rules are data to distrust:** `FREQ=SECONDLY` or `INTERVAL=0` is a few bytes that could keep a later expansion running forever, so the parser refuses them.
- **Not supported:** `RDATE`, `RANGE=THISANDFUTURE` and custom `VTIMEZONE` rules. Each is reported, never guessed.
- **Missing is not removed:** calendar feeds cover a moving window. The re-upload keeps events that ended before now and before the file's first single event.
- **A series is one unit:** it and its changed occurrences are kept, removed or left deleted together. UNTIL limits when the last occurrence starts, not when it ends.

## 2026-12-25: Focus screen

- **Server owns the session:** every action returns the saved session, and the browser only subtracts timestamps to show the time.
- **Two tabs:** each change locks the row with `FOR UPDATE`, and an action that no longer applies changes nothing. A linked task is locked with `FOR KEY SHARE`, or a delete between the check and the write breaks the foreign key.
- **Autosave:** saves must not overlap, or a retry of an older one can overwrite newer text.
- **Keyboard focus:** disabling a button while it saves drops focus. Use `aria-busy` and ignore the click.

## 2026-12-25: Browser tests

- **Signing in without Google or GitHub:** the test writes a user and a session row, then sets the cookie that Better Auth would have signed. This works only with the secret in `tests/e2e/env.ts` and a local database.
- **Wait for animations before axe:** text that is fading in has low contrast for a moment, so the scan fails now and then for no real reason.
- **Moving time:** a phase that ends is tested by moving `phase_started_at` back in the database. The timer works from timestamps, so it cannot tell the difference.
- **Playwright's version is pinned** because each version needs its own browser download.

## 2026-12-25: Keyboard focus after dialogs

- **Radix returns focus only to a dialog's own trigger.** A dialog opened from state has none, so it needs `onCloseAutoFocus`. Use `focusFirst` with the opener's id, because a menu item that opened it is gone by then.
- **Rows that disappear** take focus with them. `useFocusFallback` moves it to a control that stays.

## 2026-12-25: Notes, Journal and autosave

- **Version check, not a lock:** a save names the version it started from, in the same UPDATE that writes. A lock held while someone types would block their other device.
- **Lost answers:** a save can work while its reply is lost. The client remembers unanswered drafts, so its own text is not reported as a conflict.
- **Route handler for autosave:** Server Actions run one after another, and their ids change on every deployment.
- **Backups need looser checks than saves:** a text too long to save must still come back after a reload.
- **Hidden pages:** Cache Components hides a page instead of unmounting it, so an editor stops its retries when it leaves the screen.
- **Dynamic segments:** client hooks that read the URL need Suspense, also in the shell.

## 2026-12-25: Calendar screen and .ics upload

- Repeat rules are tested day by day instead of listed from the start, so a month costs O(days shown) however old the series is.
- Rules follow the event's own time zone. Days of a DURATION follow the calendar; hours and DTEND lengths are exact (RFC 5545). What the stored start and end can't show is added to the stored rule: BYHOUR/BYMINUTE/BYSECOND for a start the clock skipped, X-DURATION-DAYS for days. Files can't set these.
- Uploads take the calendar advisory lock, save in one transaction, and unlink changed dates before deleting their series.
- next.config.ts raises the Server Action body limit to 4 MB for all actions. `next start` reads it at run time, so test the limit with the changed config still in place.
- Playwright is slow at finding roles among thousands of checkboxes. Make a big file from long events, not many events.

## 2026-12-25: Version 1 review

- **Retries outlive their page.** Work that a hidden page keeps trying can overwrite newer text from another tab, so every retry loop needs a `stop` that its effect cleanup calls.
- **State outlives its page too.** Next.js hides a page that was left and keeps its state, so "just opened" is not the same as "just mounted". A layout effect's cleanup is the place to reset what must be asked again.

## 2026-12-26: Email and password accounts

- **Changing a request in a Better Auth hook:** assigning to `ctx.body` is ignored without an error. Return `{ context: { body } }`, which is merged over the original.
- **Whoever signs up first may not own the inbox:** a newer sign-up, or Google and GitHub, replaces an unverified account. Otherwise an attacker could wait inside it for the owner.
- **Forms post to `/api/auth`, not to a Server Action,** because Better Auth's rate limits only run for those requests.
- **Limits in one statement:** `INSERT … ON CONFLICT DO UPDATE … WHERE` checks and counts together, so parallel attempts cannot pass on the same old count.
- **Emails go to strangers:** they never contain the typed names, which could carry an advert.
- **Hidden pages in browser tests:** Next.js keeps the previous page in the document, so filter fields by `visible`.

## 2026-12-26: Sending email through Gmail

- **A service is an object with `send`:** `emailService()` picks Gmail or Resend from the settings, so sign-in code never knows which one it is.
- **SMTP errors can repeat the address,** so the logs get our own message and only the server's codes.
- **Failed emails stay out of the page.** They are sent after the response, and a visible error could reveal who has an account. The pages say how to ask for a new link instead.
- **Tests must not send real email:** the browser tests empty the email settings, because bounces to made-up addresses could get the Gmail account blocked.

## 2026-12-26: Home page

- **`loading.tsx` in a route group covers every page below it.** Home is at `/`, so its cards use their own Suspense instead.
- **No ticking on Home.** It names the time a phase ends, which stays right without a timer in the browser.
- **One load, two cards.** Today and Next 7 days share a loader wrapped in React's `cache`, so they also agree on what "now" is.
- **All wording is in `lib/home`** and the cards only lay it out, so a restyle doesn't touch the logic or its tests.

## 2026-12-26: Settings tabs, Profile and Account

- **Tabs with addresses are links.** The ARIA tab pattern is for panels inside one page. Links give the back button, refresh and one small load per tab for free.
- **Changing the password reuses the emailed link.** Reading the inbox proves who asks, and it also works for Google and GitHub users, who have no password to type.
- **An expired session is not an error.** Better Auth's `revokeSessions` throws without a session, so `signOutEverywhere` checks for one first and leads to the login page.
- **A page's title can arrive after its content,** so the accessibility check in the browser tests waits for one.

## 2026-12-26: Tags tab

- **Let the index refuse, then translate the error.** A rename catches Postgres error 23505 instead of looking for the name first, which could miss a tag that another request is adding.
- **An id makes a rename O(log n).** Tasks point at the tag's id, so one row changes however many tasks show it.

## 2026-12-26: Preferences tab and one timezone

- **One saved timezone, passed down as a prop.** Reading the browser's in some places and the profile's in others put one deadline on two different days.
- **Changing it is one column.** Deadlines are stored as a moment or as a plain day, so there is nothing to convert.
- **Compare clocks, not names.** Browsers disagree on names for one zone, such as Asia/Kolkata and Asia/Calcutta, so the offer to switch checks what the clocks show.
- **The list comes from the server,** because each browser knows a slightly different one.

## 2026-12-26: Storage limits

- **Count first, without a lock.** Two requests at once can go one over the limit, which harms nobody. Numbering and ordering still need their lock, because there a duplicate would be wrong.
- **A limit on rows, not bytes.** It is easy to explain to a student and stops a script from filling the shared database, but very long notes are only limited one by one.
- **The import checks twice:** at the preview, so nobody picks events for nothing, and again when saving, because the preview can be old.

## 2026-12-26: Focus mode

- **CSS decides, not state.** The session panel and the Focus page each leave a marker, and the `focus-mode:` variant hides the navigation when both exist. The session's marker alone is not enough, because Next.js keeps a page that was left in the document.
- **The open note is remembered in the browser,** next to the session's id, so there is no migration and it never opens for another session or person.
- **Notes load through a route handler.** Server Actions run one after another, so loading a note with one could hold up the timer.
- **Only the timer card reads the clock.** Four ticks a second used to render the whole session, which now includes a note and long lists.

## 2026-12-26: Look 4, colors and font

- **Tokens made a new look a small change.** Components name a color's job, such as `bg-muted`, so the values in `app/globals.css` restyle every page at once.
- **Pink for actions, orange-red for problems.** With both close to red, a mistake would read as a normal button, so past due and errors also keep their icon and text.
- **One font file instead of two.** Nunito's `tabular-nums` digits all have the same width, so the timer does not jump and needs no monospaced font.

## 2026-12-26: Look 4, sidebar and section icons

- **The drawings are components, not image files.** Their fills are tokens, so the lint and review rules on raw colors still hold and no extra request loads them.
- **A drawing is never the only label.** It sits next to the section's name and is hidden from screen readers, so its colors do not need to meet a contrast rule.

## 2026-12-26: Look 4, Home

- **The time of day is an attribute, not three drawings.** `data-scene` swaps the color tokens under one SVG, and the dark theme can overrule it in CSS without knowing the time.
- **One list for two layouts.** Each day is one section that turns from a row into a column at 1280px, so the reading order never differs from what is on screen.
- **Past due is there twice.** Phones need it before the week and computers after it. CSS `order` would leave the keyboard order behind, so one of the two copies is always `display: none`, which also hides it from screen readers. Both share one cached query.

## 2026-12-26: Loading placeholder for each Settings tab

- **A `loading.tsx` only helps below the layout two pages share.** The one for all of Settings sat above the tabs, so switching tabs had no placeholder. Each tab now has its own.
- **The stack trace pointed at the wrong place.** Next.js named the sign-in check in the app layout, which was already inside `<Suspense>`. Seeing which pages had the error, and which did not, led to the cause.

## 2026-12-26: Look 4, the other pages and focus mode

- **Panels replace floating text.** The board's columns, the day's agenda and the note list each sit on a soft surface, and the open note is a card next to its list.
- **Decoration gives way first.** The view above the timer shows only in a window tall enough to leave the scratchpad usable, which a media query on the height decides without JavaScript.

## 2026-12-26: Limits for calendar files, sign-in and headers

- **A limit on each item needs a limit on the total too.** One repeat rule was cheap to read and a file could hold 5,000 events, but nothing capped the two multiplied. Counting now has one budget per file, and a file can have 1,000 repeating events.
- **Ask `Intl` once.** Converting a time zone was most of the work for repeating events. Offsets are now cached per minute, because zones have changed theirs in the middle of a quarter of an hour, such as at 00:01 in Newfoundland.
- **A form works before its JavaScript does.** The browser then submits it by itself, and its default puts the fields into the address. Every form with a password needs `method="post"`.
- **A library accepts more than the app sends.** Better Auth saves `name` and `image` for whoever sends them, so a hook drops the fields the app never uses.

## 2026-12-26: Keeping typed text, and keyboard focus

- **A redirect inside a Server Action throws the page away.** Actions behind a form with text now return "signed out" and the form shows it. Pages still redirect.
- **Writing any cookie in an action reloads the page.** Better Auth clears the cookie of a missing session, which sent the student to the login page anyway. Only a browser test showed it, because the tests of the action replace the session.
- **Compare what the form loaded, not a time.** A hash of the fields that the form can edit tells whether someone else changed them. `updated_at` would also refuse a save because the card was moved.
- **A field in the server's HTML can be typed into before React runs, and React then puts the old text back.** Fields that save by themselves are read-only until then.
- **When a button removes itself, say where the focus goes.** Otherwise it falls back to the page and a keyboard user starts from the top.

## 2026-12-26: Ready for Vercel and Supabase

- **`pg` is silent about plain text:** without TLS settings it sends the password and data unencrypted. `db/connection.ts` refuses a remote host without a certificate.
- **URL options win over code in `pg`:** `?sslmode=...` in a connection string replaces the `ssl` object. The URL is therefore split into fields and its options are dropped.
- **A pool needs an `error` listener:** without one, an idle connection that the pooler closes stops the whole Node process.
- **Paused servers:** Vercel freezes a server between requests, so idle timers stop too. `attachDatabasePool` keeps it awake until idle connections are closed.
- **Testing the live setup locally:** PgBouncer in transaction mode with its own certificate behaves like Supabase's pooler. All unit and browser tests pass through it.

## 2026-12-29: Dropped the unused `allowed_emails` table

- **Drop tables with a migration, not in Supabase's Table Editor.** The older migrations still create the table, so a manual delete changes one database only, and a later `DROP TABLE` fails there because the table is already gone.
- **Migration history stays as it is.** `0000` creates the table and `0005` drops it, so an empty database and the live one end up the same.

## 2026-12-29: Version 2 plan and documentation check

- **Version numbers moved up by one:** what was called v2 before this day is now v3, and v3 is now v4.
- **Docs go stale where they describe a state** ("current", "next", "untested"). Schema, tokens and limits still matched the code, because tests or migrations depend on them.
- **The first deployment tested the guide:** each wrong setting built without errors, so the guide now says where to look and which message means what.

## 2026-12-29: Prefetches no longer query the database

- **An answer doesn't mean the work is done.** Next.js answers a prefetch without waiting for queries, and Vercel may pause the server right after. The connection it was opening then fails when the next visitor wakes the server.
- **`await io()` before the session lookup** stops a prefetch there, because every private query needs the session first. It also saves about 50 queries on a visit to Home. A query that runs without the session needs its own `io()`.
- **A row can show that a query ran.** Better Auth deletes an expired session when it looks it up, so the test checks whether the row is still there. No query counting, and other tests can run at the same time.

## 2026-12-29: Show password and "Remember me"

- **Hide a shown password before sending it.** Browsers may save the text of ordinary fields and suggest it later. React applies state after the handler, so `flushSync` changes the field first.
- **A shown password is an ordinary text field to the browser too.** Spelling checks are off for it, because some browsers send that text to a server.
- **A choice can outlive the login it was made for.** Better Auth remembers "don't remember me" in its own cookie and would apply it to a later Google or GitHub login, so starting one of those clears it.

## 2026-12-29: Layout on phones and tablets, and keyboard focus

- **Width doesn't say how someone points.** A phone on its side is 844px wide. The `touch:` variant asks for a finger or a narrow screen, so targets and fields get their size from that and the layout from the width.
- **`scroll-margin` moves an element, not the text cursor.** Going up in a long text, the cursor went behind the status row. Only `scroll-padding` on the page stops it.
- **Next.js keeps the page that was left, hidden.** The link that was followed is still in it, so the browser drops the focus. The new page now takes it, unless something visible has it already.
- **Measure what changes.** The timer card's height depends on its state, so a `ResizeObserver` puts it into a CSS variable instead of a fixed number.
- **A test helper caused a flaky test.** Turning on reduced motion cancels a closing animation, and Radix waits for its end forever. The helper now lets animations finish first.

## 2026-12-29: Book roof tab icon

- **Three files, because browsers differ.** Most use the 192px PNG. `favicon.ico` is for browsers and tools that ask for that address without reading the page, and iPhones only take their own PNG.
- **An icon file can't use CSS variables from the app,** because the browser loads it outside the page. An SVG would therefore need raw colors in `app/`, which the review rules forbid. The app ships pictures instead, and the SVG they are drawn from is in `docs/assets/`.

## 2026-12-29: The desk landing page

- **One address, two pages.** `proxy.ts` rewrites `/` to `/landing` when there is no session cookie. It checks one cookie (O(1)) and no database, so the landing page stays static and also works when the database is down.
- **A cookie is a hint, not proof.** The proxy never decides what someone may see. Home still checks the session, so a made-up or expired cookie leads to the login page.
- **The examples are the app's own components,** not screenshots. They follow both themes and never go out of date in style, but their content is made up and must only show what is built.
- **Colors that only pass with one text color belong together.** Each block's background has its own token in both themes, and axe checks the text on it in light and dark.

## 2026-12-29: Designed emails and "Your password was changed"

- **Two versions, one source.** Each email is a small `Message` object, and `renderEmail()` turns it into HTML and plain text in O(n). Writing both by hand would let them drift apart.
- **HTML needs escaping, plain text did not.** All values are escaped in one place, also the ones that are safe today.
- **An email about a finished change must never undo it.** Better Auth waits for `onPasswordReset`, so an error there would tell the student that the reset failed. The email goes out after the response and only logs an error.
- **A security notice has no limit per inbox.** Otherwise someone could use up the limit first and hide the change. The link needed for each change is limited already.
- **Unused endpoints are still open.** Better Auth's `/change-password` worked without any page for it and would have skipped the notice, so it is switched off.

## 2026-12-29: Smaller layout and accessibility fixes

- **Disabling a pressed button drops the keyboard focus,** and nothing gives it back when the save fails. The buttons now stay enabled with `aria-busy`, and a second press returns early.
- **An id must not contain a space.** `aria-labelledby` takes a list of ids separated by spaces, so "Wed, Dec 30" became three ids that don't exist, and no automatic check failed.
- **React's `cache` compares arguments like `===`.** The page and its title share one query only when both pass the note's id. Next.js may give each its own `params` object.
- **The server can't know about a running session before it asks the database.** A small script reads a hint from `localStorage` before the first paint and hides the navigation. A wrong hint only lasts until the page has loaded.
- **High contrast mode keeps borders and drops backgrounds.** Transparent borders become visible, so every tab looked chosen.
- **Searching 419 timezones needs no index.** Each key compares every name, O(n · length), which is far below one frame.

## 2026-12-29: Lost database connections

- **Drizzle's `transaction` on a pool runs `begin` outside its `try`.** A connection that drops there is never released, and two of those block a server that has two. `db.transaction` now takes the connection itself, so no caller had to change.
- **A limit on connecting is not a limit on queries.** Without `query_timeout`, a connection that goes silent stays in use forever.
- **After a timeout, don't roll back: close.** The old query still occupies the connection, so a rollback would wait as long again. Postgres rolls back by itself when the connection closes.
- **Errors carry only the SQL and the cause.** The SQL has placeholders, which is enough to find the query.

## 2026-12-29: Live check and settings check

- **"The page loads" proves nothing.** `/login` answers 200 with the database down, and a build passed with an empty secret. The check after a deploy asks for a real query and for the version that was just built.
- **A time limit has to count the time spent waiting.** 90 tries with a pause of 10 seconds looked like 15 minutes, but each try could also wait 30 seconds for an answer.
- **List every problem at once, and never the value.** One failed build then names all bad settings, and the build log holds no secret.

## 2026-12-29: Errors that say what happened

- **A layout's error replaces everything below it.** The sign-in check in the layout hid the page's own error screen. It now ignores database errors, and `unstable_rethrow` lets redirects through, which Next.js sends as errors too.
- **A Server Action's id belongs to a build.** A tab from an older build can't save, and trying again never helps. Two builds with the same encryption key kept the ids in our test.
- **Tell "nothing gets through" apart from "this one failed".** A refused address must not switch on a notice for everyone, or give back its attempt.
- **Better Auth checks the address only when the request has a cookie,** and never in Vitest. So that case is tested in the browser.

## 2026-12-29: The new day and the long board

- **A refresh that can't reach the server loses the page.** Next.js then loads it in full, which ends on the browser's error page. A small request goes first, and it must also answer with success.
- **Anything that repeats needs a stop.** With a wrong clock, "is it a new day?" stays true, so there is one refresh for each day at most.
- **Hide by finish time, not by place.** The last 50 places could hide a card that was just dropped at the top.
- **Measure before and after.** Drawing 2,000 cards was the slow part, not the database, so the fix needed no second query.
- **A test can be too early.** One checked the focus when the message appeared, a render before the button could have it. Under load it failed 29 of 30 times, and 0 of 30 after it waited.

## 2026-12-29: Testing the tests

- **Break the code on purpose to see what the tests miss.** Of 30 planted bugs, the Vitest suite caught 27. The three it missed were a missing user check on restoring a task and two missing locks.
- **`Promise.all` rarely makes two requests collide.** The test for two tabs passed without its lock. Holding the row open in a transaction makes the bad timing happen every time.
- **A browser test must wait for the save, not for the screen.** The board shows a move before it is saved, and a reload in that moment cancels the save. The test failed 4 of 4 times with slow saves, and 0 of 8 once it asked the database.
- **"Nothing changed" can mean "nothing could change".** User B failing to restore User A's task proves nothing while the task isn't archived.

## 2026-12-29: One check for every screen

- **Each layout bug had its own test, so the next one was always missed.** `tests/e2e/every-screen.e2e.ts` opens every page with a full account at five sizes. It reads the page list from `app/`, so a new page fails until it is added.
- **It found a bug on its first run.** Shift+Tab from a dialog's first field goes to Close, and Radix moves the focus there without scrolling. In a long form the button was above the visible part.
- **A check nobody trusts is worse than none.** False alarms came from text the student wrote ("…" is fine there), hyphenated words (they depend on the browser's dictionary) and fields taller than the window.
- **Prove that it can fail.** Four planted layout bugs were all reported.

## 2026-12-29: Layout findings of the tester round

- **A check sees only the states it opens.** The new screen check missed a session with a task and an open list. Both are in it now, and it also looks for lists and dialogs that leave the window.
- **`scroll-padding` and `scroll-margin` do different jobs.** The margin helps an element that gets the focus. Only the padding keeps the text cursor clear of a fixed bar.
- **A hidden input still takes up room.** Radix places one per checkbox with `position: absolute`. Without a `relative` parent in the scrolling list, they stretched the dialog around it.
- **Two things that load together should appear together.** A panel with no placeholder pushed down what was already on screen.

## 2026-12-29: Failure tests as a review rule

- **A rule that only lives in a document gets forgotten.** Codex now reports new code that calls the database or email without a test in which that call fails.
- **A rule needs its limit in the same sentence.** Without "one test per kind of failure is enough", it would ask for a test in every action.

## 2026-12-29: Messages after the tester round

- **"No error" is not "it worked".** Better Auth clears the cookie on sign-out even when it can't delete the session, and answers the same when an email limit was reached. Both looked fine to the student.
- **`catchError` around a form keeps its action on the server.** A `try` in the browser would break the button before JavaScript has loaded.
- **Catching a Server Action's error also catches its redirect.** `unstable_rethrow` has to come first, or "New note" would never open the note.
- **A lost answer is not a failure.** The server may have finished before the connection dropped. Codex found that our new message said "Nothing was created" in that case.
- **What disappears takes the focus with it.** React sends no blur event for an element that it removes, so a flag from the last focus event still tells whether the focus was inside.

## 2026-12-29: The last fixed wait in the lost-connection test

- **Wait for the event the test is about.** After 50 ms, a slow computer might not have noticed the lost connection yet, and the test would pass without the listener that it checks. It now waits for the connection's own "end" event.
- **A helper can hide the bug.** `once` from `node:events` also listens to "error", so it could hide that ours is missing.

## 2026-12-29: Home jumped when the focus card came last

- **A test that fails at random can be right.** It failed in one of two runs of the same commit. The page has parts that load side by side, and the bug only shows when the focus card arrives after the week.
- **A placeholder has to be as high as what replaces it, at every width.** The card is 146 px high on a phone and 86 px from 768 px. The placeholder was 96 px everywhere. A card with a long note from the last session is still higher.
- **Force the order in the test.** The card first closes a forgotten session, so a lock on that one row holds back only that card. Locking the whole table also used up both connections of the server, and then the week never came.

## 2026-12-29: The guard against prefetches stands beside the query

- **Check a finding before believing it.** Codex wrote that a prefetch of the sign-up page asks the database whether emails work. It doesn't: `connection()` in the component above stops a prefetch just like `io()`. A lock on the table showed no waiting query for any prefetch, and one for a real visit.
- **It still pointed at something.** The query relied on a guard in another component, so moving the notice would have lost it. Now it has its own `io()`.

## 2026-12-29: The last tests that waited a fixed time

- **A new rule needs one look at the old code.** The rule against fixed waits is newer than some tests, so Codex found them one by one in the release. Checking all tests at once is quicker than a review for each.
- **To prove that nothing happens, wait for something that comes after it.** Next.js ends a prefetch by aborting it, so a unit test aborts one and checks that nothing was looked up. The browser test can't see that end. It only shows that real prefetches behave the same.
- **A clock in the test beats a pause.** The paused timer is checked by moving the browser's clock, which takes no time.

## 2026-12-29: The deadline time that only goes to PM

- **A phone-sized window is not a phone.** The browser draws `<input type="time">` itself on a computer, but Android opens its own picker. No test here can see that picker, so the cause stays unproven until someone looks at the real device.
- **Playwright's mouse doesn't reach the browser's own pop-ups.** Its click on "AM" changed nothing and looked like the bug. A click sent to the screen itself worked.
- **An empty time can mean half typed.** The browser reports `9:30` without AM or PM as an empty value. Only `validity.badInput` tells the two apart.

## 2026-12-29: Notes and Journal look like documents

- **The list and an open document are separate pages now.** The list moved from `layout.tsx` to `page.tsx`, so opening a note no longer loads the list. *Trade-off:* going to another note takes one more click.
- **The paper is the text box.** Its edge uses `border-input` and shows the focus, so the fields inside need no borders of their own (`components/editor/document-page.tsx`).
- **A title that wraps has to be a textarea.** The text of an `<input>` can't wrap. Line breaks are removed, and Enter leads to the text.
- **The journal list shows the start of each entry.** Postgres sends 280 characters per entry, so the cost grows with the number of entries and not with their length. A stored excerpt, as notes have, would need a migration.
- **Try the longest text in every new bar.** A long title pushed the delete button out of the window, and "Saved locally — retrying" didn't fit at 320px. Both have a test.

## 2026-12-29: Formatting buttons for Notes and Journal

- **Test a converter with old data before trusting it.** Tiptap's Markdown package changed 29 of 35 sample texts and deleted a table. Ours (`lib/rich-text/`) knows only what has a button and keeps everything else as typed. Random texts found the mistakes that written examples missed. *Trade-off:* about 480 lines of our own to maintain. The sign of a list is always stored as `-`, also if someone had typed `*`.
- **Undo and storage work on different things.** The editor holds a tree of blocks, the database a string. A block that didn't change is the same object, so its Markdown comes from a `WeakMap`: a key press costs its own block plus joining the lines, instead of converting the whole text.
- **Show the text before the editor.** The server sends the same elements the editor will draw (`static-text.tsx`), so the text can be read at once and nothing moves. A test compares every position before and after.
- **`z-index` works on a flex child without `position`.** It made a layer of its own, so the phone's buttons lay behind the bottom bar although they had the higher number.
- **Tiptap's typing shortcuts also fire on Enter.** A line with only "-" became a bullet, so they now need a real space (`extensions.ts`).
- **A random test finds only what it compares.** The first one checked that no letter was lost, so two reviews found lost links and a bullet that became a checkbox. Comparing the formatting and the kind of line as well found 6,190 wrong lines in 60,000. Two rules were incomplete: backslashes right before a closing sign, and `\[` in a line with a link further on. A third review then found what the test never produced, so it now builds every document the editor allows: nested lists, high numbers, and addresses in capitals or with stars.

## 2026-12-29: Typing a deadline's time, or scrolling to it

- **Keep one copy of the value.** The form stores only the text. The columns work out their rows from it and write text back, so there is nothing to keep in step.
- **Scrolling by code and by hand send the same event.** Code only scrolls a column when the wrong row is in the middle, and a scroll only counts when the middle row changes. So neither can set off the other, without a timer or a flag.
- **Ask when a guess can be 12 hours off.** `9:30` could be morning or evening. The message names both, and with the columns open one tap on PM is enough.
- **A test gesture can fail by itself.** Chromium's ready-made swipe did nothing, which looked like a broken picker. Raw touch events moved it, and also moved the dialog as a control.

## 2026-12-29: Upcoming days on the calendar

- **Leaving out empty days comes for free.** Items are grouped in a map by day, and a day without items never gets a key. Home builds its seven days first and fills them, because it shows empty ones too.
- **"Has something on it" needs a rule for long events.** With one entry per day, a three-week break took all five visible days and hid the exam behind the button. Now it is listed once, with its last day.
- **A card that is one big button:** the button holds only the day's name, and its `::after` covers the card. There is one Tab stop per day, and a screen reader still reads the items as a list.
- **Choosing a day moves the focus to the grid,** like the arrow keys do. On a phone that also scrolls up to the day, which would otherwise change out of sight.

## 2026-12-29: Home's week follows the calendar's rules

- **One function decides what is coming up.** Home, Focus and the calendar call `buildUpcoming` and only differ in how many days they look ahead, so they can't disagree about a long break or a deadline that has passed.
- **A shared card leaves its button to the page.** The calendar needs a button that moves the focus, and Home needs a link. Both cover the whole card with the same classes.
- **Let the browser count the columns.** With empty days gone, the number of cards changes from day to day. `repeat(auto-fit, minmax(13rem, 1fr))` fills the row for two cards and for eight.

## 2026-12-29: Past due on every screen

- **"Late" is for tasks, "over" is for events.** A task has a state, so the app knows whether something is still open. An event has none, so calling it late would be a guess.
- **A short list needs the right end first.** Home shows five late tasks. Sorted from the oldest, five forgotten ones hid the task from this morning for good.
- **A task due on a day is late after one due at a time on it,** because it had until midnight. Sorting by the date alone gets that wrong.
- **One query can serve two lists.** The open tasks up to 30 days ahead include every late one, so counting them needed no query of its own.

## 2026-12-29: Done and New date for late tasks

- **A deadline is a fact, a new date is a plan.** Overwriting the task's date would lose the teacher's. The event it came from still has it, so the calendar only had to stop hiding that event.
- **`NOT (a = b)` is not "different" when one is empty.** It gives NULL, and `WHERE` drops the row. `IS NOT DISTINCT FROM` always answers yes or no.
- **Compare inside the UPDATE.** `WHERE due_date IS NOT DISTINCT FROM <what the student saw>` checks and writes in one step, so two tabs need no lock.
- **A list that closes a gap turns a double click into two actions.** The next row's button slides under the pointer. The browser counts the clicks in `event.detail`, so the second one is ignored.
- **Undo can outlive what it belongs to.** Its message stays while the student goes to another page. So a failed Undo answers in a message too, and not on the page it came from.

## 2026-12-29: The Journal is an open book

- **One frame for two things makes them look the same.** Notes and Journal shared the whole page, so they could only be told apart by their text. Now they share what they do (bar, saving, formatting: `DocumentFrame`) and not how they look (`DocumentPage` and `Book`).
- **Native radio buttons for the moods.** Arrow keys and screen readers work without code. *Trade-off:* a radio button can't be switched off, so the optional mood needs `Clear`, and that button has to hand the keyboard focus on when it disappears.
- **The calendar needs no query of its own.** The list already loads every entry, so the month is chosen in the browser. Grouping is O(n) for n entries.
- **Lined paper only works while every line has the same height.** A test checks each kind of line against the paper.

## 2026-12-29: What the testers found before the third release

- **A library's defaults are part of the feature.** Our converter kept `2 * 3 * 4`, but Tiptap's own typing and paste rules turned it into italics before the converter saw it. The converter's random tests couldn't notice, because they never typed. The new tests type and paste into a real browser.
- **What the schema doesn't know disappears without a word.** Pasted `<br>` and table cells ran words together. They are now turned into lines before the editor reads them (`components/rich-text/pasted-html.ts`). *Trade-off:* a table becomes `Term | Meaning`, and one with several lines in a cell becomes plain lines, because emails use tables for their layout.
- **Splitting a text from its end costs O(n).** From the start, each split moves the whole rest again. 5,000 lines took 12 seconds in the test, and now take less than one.
- **Tab has two jobs in a list.** It indents while someone writes and moves on while someone passes through. The difference is whether a key or click came before.
- **While the focus moves, nothing has it.** A toolbar that shows only with `:focus-within` is hidden for that moment and then can't get the focus.
- **Sonner hands the focus back once.** When the focus leaves a message, it goes to what had it before, also if the code had just chosen something else. A second call wins (`lib/focus-after-undo.ts`).

## 2026-12-29: Two tests that failed at random

- **One random failure was a real bug.** After "Undo" the focus went to the wrong task whenever the server took longer than the message needs to close. On a computer beside its own server that was 1 run in 20, on a real connection probably most of them. The test now makes the answer late on purpose.
- **Where the focus is doesn't say who put it there.** Sonner moves it when a message closes. A key or a click since then does say that the person went on.
- **A button that goes away by itself can't be pressed in a hurry.** "Retry sync" disappears when the automatic retry comes first. The tests now hold every save until the button was pressed. Stopping the clock instead looked simpler, but failed in 11 of 16 runs.

## 2026-12-29: One Upcoming list for Home and the calendar

- **Sharing the rules wasn't enough.** Home used the same function and the same day card, but built its own list around them. So the heading, an empty Today, its color and the "Show more days" button all differed, and it felt like another feature. Now both pages render one component and only pass how far it looks ahead.
- **A page from the server can't pass a function to a client component.** So the list takes an optional `onSelect`: the calendar passes one, and without it each day is a link.

## 2026-12-30: The time picker crashed the page when it closed

- **What an effect returns is its cleanup function.** `useEffect(() => element.scrollIntoView(), [])` returned nothing for years. Chrome now returns a promise from it, and React called that promise when the columns closed. With braces around the body, nothing is returned.
- **TypeScript couldn't warn.** Its types still say that `scrollIntoView` returns nothing.
- **Test the way out too.** The tests opened the columns, scrolled and measured them, but none closed them in a real browser. The simulated one had a stand-in that returned nothing. It returns a promise now.

## 2026-12-29: The focus timer moves into the top bar

- **Being in view is a question for `IntersectionObserver`.** It answers only when the answer changes, so scrolling renders nothing in between. The time in the bar reads the clock in its own small component, as the timer does.
- **"Nothing has the focus" is normal, not a loss.** The first version gave the focus to the timer's button whenever nothing had it. So the page jumped back to its top for everyone who was only reading. Now the button in the bar hands the focus on only if it has it.
- **A sticky button can scroll the page.** When it gets the focus, the browser scrolls to it, although it is in view. In a `fixed` bar it doesn't.
- **A button that moves takes its error message with it.** `Pause` worked from the bar, but when it failed, the message was on the timer, out of view. Codex found it. The message is one element that changes its place, so a screen reader reads it once.

## 2026-12-30: The view of a task

- **What is open belongs in the address.** Then Back closes it on a phone, and Home and the calendar can link to it without code of their own. `history.pushState` does it without asking the server, because the board already has its data.
- **Going back interrupts.** `history.back()` arrives a moment later, and Next.js then drops the screen update of an action that has just started. So archiving and deleting replace the address first.
- **A small save needs the big save's lock.** The form compares the version and then writes the whole checklist again. A tick between those two steps would be lost without a word, so it waits for the same row.
- **Ids don't belong in a version.** Each save of the form gives the steps new ids. With them in the hash, a save that changed nothing would make every other tab out of date.
- **React's events follow components, not the page.** A click in a card's menu, which is drawn elsewhere, still reaches the card's `onClick`.

## 2026-12-30: Custom tag colors

- **The hex code is not enough to remember.** Every gray has the same hue, so a picker that stores only the code jumps to red at the edge of the square. It keeps hue, saturation and brightness, and works out the code.
- **Pure black or white is readable on every color.** The worst case is 4.58:1. With the app's dark gray instead of black it would be 4:1, below the 4.5:1 that WCAG asks for.
- **The same `scrollIntoView()` trap as in the time picker,** found on the same day. Here the browser test closed the dialog after saving, so it never left the branch.
- **A button inside its own `aria-labelledby` must not also have a `<label for>`.** The label then replaces the button's text, and screen readers hear "Color" without which one.

## 2026-12-30: Version 3 is split into three releases

- **A feature can belong to a release because of another one.** The morning email lists tasks, so Canvas deadlines have to become tasks in the same release, or it would leave them out.
- **Ask what the free plan can schedule before planning a reminder.** Vercel's Cron Jobs run once a day there, which can't be morning in every timezone. Its newer Schedules can run every hour, but are in beta.
- **Write down what was cut, and why.** Otherwise the next reader finds an idea missing and adds it again.

## 2026-12-30: What testers found in version 2.1

- **The check of every screen looked at the edge of a window, not at its inside.** A dialog that scrolls sideways has the right width, so nothing was reported. The check measures the content now, and its pickers use a long tag name.
- **Server Actions wait in line in the browser.** Four quick ticks are four requests, one after the other, and closing the tab drops the ones that haven't started. So the page asks before it goes.
- **"Not on the board" is not the same as "archived".** The screen guessed the reason. Now it asks the server.
- **An `IntersectionObserver` counts touching as in view.** With a margin of exactly the bar's height, the time could be hidden and still count.
- **In tests, an action that never answers holds up every later one.** React ends open transitions together, also those of another test in the same file. So each test answers its own at the end.

## 2026-12-30: Checking the docs against the code

- **What a test or a migration depends on had stayed right.** Tables, color tokens, sizes and limits all matched. What had gone stale were words about time: "planned", "goes out with", "after the next release". So `deployment.md` now says to update them after each release.
- **A fix can leave its old warning behind.** The deployment guide still called the database timeouts a known problem, a day after the release that fixed them.
- **A setting that only one person knows about is missing from the guide.** The live check needs Vercel to expose its system variables, and no doc said so.

## 2026-12-30: Events of your own

- **"Only one" is a job for a partial unique index.** Two first events at once both see that there is no calendar yet. One insert wins, the other does nothing and reads the winner's row in its next statement.
- **A form can't show every moment.** When clocks go back, 1:30 happens twice. So a time that wasn't touched keeps its saved moment instead of being read again from the text.
- **Send the timezone with the times.** The form shows them in the zone it was opened with, and the profile can change in another tab. Reading them in the new zone would move the event by hours.
- **An old rule can be wrong for a new kind of row.** "A task hides its event" fits a deadline from a file. For an event with an end it would have hidden the only place to edit it.
- **Test data has to look like real data.** Browser tests added "imported" events without an `ics_uid`. That didn't matter until a missing one meant "made in the app".

## 2026-12-30: The schema of version 3

- **Run a planned schema, even if it isn't built yet.** Trying the SQL of 3.1 and 3.2 in a transaction that is rolled back takes a minute and tests the deletes, not only the names.
- **Ask what a later version can't add afterwards.** Most columns can wait. The link from a quiz question to its card can't, because nobody could say later where an old question came from.
- **Multiply the limits.** 200 quizzes, 20 attempts and 50 questions each sound small. Together they are 200,000 rows for one student.
- **A CHECK and `ON DELETE SET NULL` can block each other.** Clearing the link would break a check that says "both or neither", and the delete of the parent fails.
- **A test that takes "the first row" needs an order.** The limit test of own events failed at random, because Postgres sometimes returned the imported event first.

## 2026-12-30: Filters and priority on the Taskboard

- **A filter changes more than the list.** Counting ("2 of 5"), the check for a drop in the same place, and the message after saving all have to use the cards that show. Only the place in the database uses all of them.
- **Read an address as if anyone wrote it.** A deleted tag in a bookmark would match nothing and leave the board empty without a reason, so unknown values are dropped.
- **Two things in one address must not overwrite each other.** Opening a task used to replace the whole query. Now each part changes only its own parameters.

## 2026-12-30: Week and day views

- **Overlapping events are interval partitioning.** Sorted by start, each event takes the first column that is free. A new column only opens when all others are busy, so the number of columns is never more than the most events at one moment. O(n log n + n·c).
- **An empty heading still shifts a grid.** On phones the heading leaves the layout, and the next child took its row. Children of a subgrid that can be hidden need fixed rows.
- **An `aria-label` must repeat what is visible.** The button said "Tue 15" and its label "Tuesday, January 15", so voice control couldn't find it by what it shows. Hidden text after the visible text is safer than a label.

## 2026-12-30: Repeating events

- **Send rules from a form through the same check as rules from a file.** `readRule` already knew about the last day, time zones and skipped times. The form only builds the text.
- **A key from the browser must be proven, not only parsed.** "One date of a series" is looked up in the series itself. Any other moment would leave a hidden row that nothing refers to.
- **Really deleting can bring something back.** A changed date hides the original. Deleting its row showed the original again, so that row is only marked as deleted.
- **A rule has a clock.** "Wednesday at 14:00" is only right in the zone where it was typed. The form has to show the series in that zone, or saving it unchanged from another one would move it.

## 2026-12-30: The morning email

- **Write it down, then send.** The record is saved and committed before the first email goes out. A run that is delivered twice, or two at once, then finds nothing left to do. Sending first and saving after can send twice.
- **Give back what you didn't get to.** One run claims up to 50 students. If Gmail stops at the third, the others are released, and the next run takes them.
- **One bad value must not stop a job for everyone.** A timezone that nobody knows threw an error, and no student after it would have got an email. A test with a made-up zone found that.
- **A link in an email is opened by machines too.** Mail scanners follow links, so the page has a button and opening it changes nothing.
- **"Late since the last morning" needs exact borders.** From 7 AM yesterday to 7 AM today, each late task falls into exactly one morning, also when the clocks change.

## 2026-12-30: Planned time

- **Draw it as what it already looks like.** Planned time has a start and an end, like a one-time event. Turned into one for the grid, it needed no layout of its own in the month, week or day.
- **Ask for the length, not the end.** An end can be before the start, and a form then needs a rule for midnight. A length can't be wrong, and an hour stays an hour when clocks change.
- **Half a time is worse than none.** "10:00 AM to 11:0" in a narrow block reads as another time. The block asks its own width (a container query) and shows both times, the start or nothing.

## 2026-12-30: Moving all late tasks, and names for calendars

- **All or nothing makes Undo simple.** With "7 of 9 moved", Undo has to know which 7. One transaction that rolls back needs no such list.
- **Lock rows in one order.** Two tabs that move the same tasks in different orders can wait for each other forever. Sorting by id first rules that out, and a test runs both orders at once.
- **Keep limits out of the schema files.** A number imported from a file with zod in it brings zod to the browser.

## 2026-12-30: What three testers found in 3.0

- **A length and an end are different promises.** "10 PM to 6 AM" typed by a student means 6 AM every night. A file with a start and an end means a length. Both are the same row, so the series has to say which one it is.
- **A version must cover what the save can destroy.** New times for a series can remove its changed dates, so those dates belong in the version, or an old tab removes them without asking.
- **What is remembered by its time gets lost when the time moves.** A deleted date of an imported series came back when the newer file moved the class by an hour. Its key now moves to the same day.
- **Disabling a pressed button drops the focus.** `aria-busy` and ignoring a second press does the same job and keeps it.

## 2026-12-30: Reminders that students make

- **Work times out, don't store them.** A repeating reminder is one row with a rule and "done until". A row per time needs a job to create them and another to delete them.
- **A message that never closes is a barrier.** The check of every screen found it covering focused buttons on 16 pages. A message for a minute plus a number in the menu says the same.
- **An id with a space points at nothing.** `aria-labelledby` splits at spaces, so a heading's text is no good as an id.

## 2026-12-30: The round on reminders

- **Making a formatter costs more than using it.** `new Intl.DateTimeFormat` per date was most of the time of a full calendar. One shared, bounded cache fixed every caller.
- **Limit the work, not only the rows.** A limit on events says little when each can have 42 dates on a page.
- **A layout is not rendered again when its pages change.** What it knows gets old, so a page that loads something newer has to hand it on.
- **`map(...).find(...)` does all the work first.** A loop that returns early looked the same and was four times faster.

## 2026-12-30: Reminders without a time, and in the calendar

- **"No time" still needs a time.** A job and a message have to know when. A fixed hour plus a flag kept one clock for everything, and only the text on the screens differs. Midnight would have been wrong: some countries skip it when their clocks change.
- **"Over" depends on what was chosen.** At 3 PM, "today" is not over, but "today at 9 AM" is. The check has to know which of the two the student meant.
- **What repeats must not push out what doesn't.** A daily reminder would fill every day of a month and every row of a list of what is coming up.

## 2026-12-30: One button for everything new in the calendar

- **Don't tell people what they just typed.** A reminder for today without a time is due the moment it is saved, so its message popped up over the calendar right away.
- **A default can be wrong on purpose.** The chosen day is right for an event, but a deadline in the past is not what anybody wants, so the form starts at today.

## 2026-12-30: Tests that notice real bugs

- **One row hides a missing filter.** 103 of 259 filters and locks could be taken out of the queries without a red test. Two of everything, and a comparison of all rows, noticed most of them at once.
- **A bug in one place is a question about all others.** Codex found one form that lost what was typed while saving. A check that goes through every form found four more.
- **Ask Postgres who waits.** `pg_blocking_pids` says when two requests have really collided, so the test needs no pause and fails if they didn't.
- **Limits need a test at the limit.** Every slow page was quick with ten rows. A full account takes one SQL statement per table.

## 2026-12-30: Test accounts for the local database

- **A test with a neighbour can still be blind.** The check that other accounts stay as they are read the neighbour after the first run, so it passed when the seed deleted everyone. Read the "before" before anything runs.
- **Roll back tests that touch shared accounts.** The tests use the same ids as `pnpm db:seed`, so committing them would reset what someone is trying in the browser.
- **Check the address before importing `@/db`.** That file reads `DATABASE_URL` as soon as it is imported, and its error came before the one that explains what is wrong.

## 2026-12-30: Say why a migration failed

- **A tool that hides its error costs more than the script that replaces it.** `drizzle-kit migrate` ends with "exit code 1" for a stopped database and for a failed statement alike. Its work is one exported function of Drizzle, so `db/migrate.ts` calls that and prints the error.
- **Rows without `ORDER BY` have no order.** A test of the seed script compared two reads row by row and failed now and then on a busy computer, because the same tasks came back in another order. It sorts them now.
- **A fallback can report success for the wrong database.** `db:migrate:live` used to take the local address from `.env` when `.env.deploy` had none. It reads only that one file now, and refuses a local address.

## 2026-12-30: Upcoming under the month

- **A column that grows needs something beside it that grows too.** The list was 860px high next to nothing. In the wide column its days share rows, and the short list of the chosen day keeps the narrow one.

## 2026-12-30: Planned time on task cards

- **Send a little more than you show.** A card shows one planned time, but a tab can stay open past it. With all of the next two days in hand it moves on by itself.
- **A fixed number is not a time.** The first version sent the next five, and a sixth one on the same day never showed. The page now loads again on each new day, so what it holds has to last for a day, however many that are.

## 2026-12-31: Tests that failed every evening

- **A test has a timezone, also when it doesn't say so.** The browser was in New York and the test account in UTC. They agree on "today" for 19 hours of the day, so the checks were red only from 7 PM to midnight in New York.

## 2026-12-31: Helpers that new code should use

These rules were only in private notes. The reasons are in the comments of each file or in the entries above.

- **A page or an action:** the timezone comes from `requireProfile()` (`lib/auth/session.ts`), never from the browser. An action behind a form with text uses `getUserId()` and returns a message, because the redirect of `requireUserId()` drops the text. The form shows a failed call with `actionError()` (`lib/action-error.ts`).
- **A new way to create rows:** call `isFull()` (`db/queries/storage.ts`) first.
- **A long text that saves by itself:** reuse `lib/autosave`. It needs a version column, a PUT route handler and a key in `localStorage`. The field stays read-only until `useIsLoaded()`.
- **A new table:** row level security is not in the TypeScript schema, so `pnpm db:generate` leaves it out. Add it in a custom migration, as in `drizzle/0010_reminders_rls.sql`.
- **A test that adds a user and opens a page:** fill in `first_name`, `last_name` and `username`, or the layout leads to `/welcome`. Find a password field with `{ exact: true }`, because "Show password" matches "Password" too.
- **What our checks can't see:** axe skips the contrast of shapes such as bars and icons, and Better Auth skips its check of the address in Vitest. Look at the first yourself, and test the second in the browser.

## 2026-12-31: Messages, errors and contrast

- **What lies over the page needs `scroll-margin` for the focus.** WCAG 2.4.11 counts a message too. `:root:has([data-sonner-toast])` adds the room only while one is open.
- **`focus()` on the field that has the focus says nothing.** An error under it must then be an alert. `FieldError` looks where the focus is when it appears, so show it with `flushSync` before the focus moves.
- **Compare addresses as links, not as text.** `includes()` finds "/quiz/1" in "/quiz/12".

## 2026-12-31: UI bugs from a tester round

- **A grid without columns is as wide as its longest line.** `grid lg:grid-cols-2` has no set column on phones, so text that doesn't wrap makes the page wider. `grid-cols-1` means `minmax(0, 1fr)` and lets it be shortened.
- **`focus()` scrolls.** Handing the focus to something far away moves the page. The neighbour of what went away is where the student already looks.
- **A check of every screen only sees the state it opens.** The wide form needed a chosen task, so that state is on the list now.

## 2026-12-31: Leaving a note or an entry

- **Leave out instead of deleting.** Deleting a blank note when its page closes races with autosave, other tabs and React's double effects. Leaving it out of the lists is one condition in the query.
- **"Blank" on the server isn't blank in the browser.** Text typed offline is only in `localStorage`, so whatever hides rows must look there too.
- **The server can't tell a blank row from one whose text is still on its way.** So it may not use one again, change its date or delete it. Three reviews found one form of this each. The row stays as it is now, and only the list leaves it out.
- **Better: don't create it before there is something to save.** Hiding blank rows was a workaround with rules for the lists, the limit and the page numbers. An id from the start and version 0 for "not created" let the first save do it, and the primary key settles who is first.
- **What used to protect by accident has to be named.** A save for a row that must exist can't end up in another account. Once a save can create, a tab that one student left open would have saved its text for the next one. The save now says whose text it is, and the server compares that with the session.
- **Deleting has to wait for a running save** once that save can create. `Autosaver.delete()` does both in order.
- **Browsers restore the scroll position once, right on Back.** After a save the list has to load again and is too short at that moment. `KeepPlace` remembers the position by the key of the step in the history and sets it when the list is there.
- **Browsers also scroll by themselves when a list changes order.** They hold on to a card, and follow it to the top after a save. `overflow-anchor: none` on the list turns that off.

## 2026-12-31: Text in other languages

- **"Is this a letter?" is the wrong question in scripts without spaces.** An address after a letter is part of a word in English, but not in Japanese. The rule needs the script, `\p{Script=Han}` and so on.
- **`isComposing` isn't enough in Safari.** It ends the word before it sends the Enter that accepted it. Use `lib/is-composing.ts` for every key that does something in a text field.
- **Text that looks the same can differ.** Bring names to one form with `normalize("NFC")` before a unique index compares them.
- **A decoder that never fails hides damage.** `TextDecoder` replaces what it can't read. With `fatal: true` it says so, and then the student can be told.

## 2026-12-31: Arabic and Hebrew

- **`dir="auto"` skips what is inside an element with its own `dir`.** On a list and on its paragraphs at the same time, the list sees no letters and stays left to right. Set it only on the lists, and use `unicode-bidi: plaintext` in the CSS for paragraphs and headings.
- **`truncate` cuts at the end of the writing direction.** In a box that is left to right, a long Arabic title keeps its end and loses its start. The `dir` belongs on the element that cuts.
- **One decoration for each block makes typing slow in long notes.** ProseMirror compares all of them with all blocks at every key, O(blocks²): 120 ms with 5,000 lines. A fixed attribute or a line of CSS does the same at no cost.

## 2026-12-31: Back with an open form

- **Go forward again instead of adding the step anew.** Chrome skips pages that add history steps without a click, so adding it again after Back would let the second Back leave. `history.forward()` adds nothing.
- **Going back happens later.** A new address set right after `history.back()` is the one that gets taken back. `backStepGone()` waits for it.
- **Listeners for `popstate` run in the order they were added,** also with `capture`. Next.js adds its own while it starts, and on every Back it goes to what it knew when that step was made. Right after a save, that is the old page, so it loaded everything again or no longer reacted. The listener in `instrumentation-client.ts` is added before Next.js starts, and hides the way back to the same address.
- **React runs effects twice in development.** Taking the step away waits one tick, so a form that opens again right away keeps it.
- **A list of what is covered doesn't show what is missing.** The test listed every `FormDialog`, so four dialogs that were built without it went unnoticed. It now also fails for a field in a plain dialog.
- **A test that fails now and then can be right.** One old test lost the focus in half of its runs. That was the page loading again after a save, and with a slow connection a chosen day didn't open at all.

## 2026-12-31: Pages that the browser translates

- **A translator changes the page behind React's back.** It joins, swaps and removes pieces of text that React still holds. React then fails in `insertBefore` or `removeChild`, or writes into text that is no longer on the page.
- **The browser's report of changes is enough to undo them.** Each record of a `MutationObserver` says what came, what went and where. Taking the records back from last to first gives what was there, no matter which translator it was. It costs O(changes × children) for each element that was translated.
- **A translator doesn't run through functions that the page has wrapped.** So a test that calls those functions to act as one proves nothing. The browser test runs its translator in an isolated world, as Chrome does.
- **Not every change from outside is a translation.** The first version also undid what a browser extension had put into the page, or into the editor. An element now counts as translated only if a piece of its text was taken out or replaced. Fields and the editor never count, because their text belongs to the student.

## 2026-12-31: Backup of the scratchpad

- **Three texts tell who changed what.** The server's text now, the one it had when typing began, and the one in the browser. Two of them can only say that they differ. It is how Git merges, for a whole text at once.
- **A lost answer looks like two changes.** The server has the text, but the browser thinks that it doesn't. If one text holds the other, the longer one is the newer.
- **Remove a backup only if it is the text that was saved.** More can have been typed while the save was on its way.

## 2026-12-31: Docs against the app

- **A new page is easy to leave out of a table of pages.** Reminders were in the plan and the schema, but not in the design spec, which lists what each screen shows. Compare that table with the routes in `app/`, not only with what changed lately.
- **A "never" needs its exceptions beside it.** The spec forbade anything that interrupts a focus session, while reminders show there on purpose.

## 2026-12-31: Finishing a phase early

- **A button that means "the next one" needs to say from where.** "Finish" in an old tab would have finished the break after the work it showed. The press sends the start of its phase, and the server compares it under the row lock. This is optimistic concurrency without a version column.
- **Compare that start in JavaScript, not in SQL.** Postgres keeps microseconds and `Date` only milliseconds, so `WHERE phase_started_at = $1` could miss the row.
- **What a dialog promises has to come from the rule that saves it.** The End dialog calls `closeSession`, the same function as the server.
- **A double-click presses the button that replaces the first one.** `event.detail > 1` ignores the second half. A key press has `detail` 0, so the keyboard isn't affected.

## 2026-12-31: Back while an import is saved

- **Never move the browser's history while a press of Back is on its way.** `history.forward()` right in the `popstate` of the first press met the second press, and Chrome then dropped every request the page was waiting for. Without app code: 12 of 12 answers were lost that way, and none with two presses alone, or with a forward 50 ms later. Waiting 30 ms first wasn't enough: a press in the moment the wait ended got lost, which CI found and hundreds of local runs didn't. `lib/back-step.ts` now waits for a click or a key, because someone who does that isn't pressing Back.
- **A test that fails 2 times in 24 was right again.** The test pressed Back twice within a few milliseconds, which a quick double press on a busy phone does too. Calling `history.back()` twice in one go makes it fail every time.
- **Let the browser pick the id of something new.** The primary key then stops a second copy when an answer got lost, without another column. Check for the id before the limit, or the last calendar that fits is refused on its second try.
- **An action that never ends keeps all others waiting.** React joins async transitions, also across tests in one file. End every promise that a test holds back.

## 2026-12-31: Alerts at the end of a focus phase

- **A tab in the background has a slow clock.** After five minutes Chrome runs its timers only once a minute, so a chime could come almost a minute late. By the sources (worker-timers, Chrome's posts) timers in a worker are spared. The test browser never hides a tab, so a test only shows that the worker alone is enough. `wake-up-worker.ts` sends a message at each full minute and at the end, and the page then reads the clock.
- **Sound needs a press first.** `prepareChime()` runs inside the click on Start or Resume, because Safari doesn't accept it later. `resume()` waits instead of failing when the browser refuses, so the chime would come with the next click. It gives up after two seconds.
- **Two tabs are one student.** A lock from `navigator.locks`, named after the phase, lets one tab play. Two tabs can both read a note in `localStorage` before either has written it.
- **Change the `<title>` element, not `document.title`.** On the way to another page there can be two of them for a moment, and `document.title` then changes the new one.

## 2027-01-01: Old tabs and small forms

- **A form that sends all its fields also sends the old ones.** Renaming a tag in an old tab brought back the color from before. Tags, calendars and the profile now send only what was changed (`changedFields`), so no version number is needed.
- **Fields that the server combines go together.** The full name is made of the first and last name, so a changed first name sends both.
- **Compare with the values from when the form opened,** not with the props. The list behind a dialog can load again, and the old text would then look like a change.

## 2027-01-01: Long breaks

- **Count what is finished, and work out the rest.** One number, `completed_work_phases`, says whether a break is long and which dot is filled. A column for "this break is long" could disagree with it.
- **One migration for three pieces.** Long breaks, Flowtime and the history change the same table. Each `ALTER TABLE` locks it for a moment, and the live database has to be migrated by hand, so one file is less to go wrong.
- **NULL means "none" only where old rows need it.** A session from before has no long break and keeps its rules, without a backfill.
- **A form that sends all its fields also sends the old ones.** With Preferences open in two tabs, saving the work length in the older one brought the old break back. The form now sends what was changed here, and shows what the server has afterwards. No version number is needed, because the fields don't depend on each other.

## 2027-01-01: Flowtime

- **The press on "End" hides what it asks about.** Every press is an activity, so at that moment the student is never away. `lib/focus/activity.ts` remembers a silence for five minutes after it ends, and doesn't report the new activity until then. A reload finds the same silence on the server.
- **A late click must not revive an old session.** The update of `last_active_at` has the 12-hour limit in its `WHERE`. Without it, a click on a tab from yesterday would count the night.
- **NULL has to be written out where a column has a default.** `planned_work_minutes` defaults to 25, so leaving it out would turn flowtime into a countdown. A `CHECK` refuses that now.
- **A time that an old tab suggests can cut off newer work.** The server compares it with `last_active_at`, which a new phase, a pause and every activity move. One comparison covers them all, so the tab doesn't have to send which phase it saw.
- **Before counting something as activity, list who can cause it.** Three reviews each found one that isn't work: coming back to the page, an old tab, and writing the note at the end. Going through every event once would have found them together.
- **A background save has to update the page too.** The reports of an activity changed `last_active_at` on the server only. The dialog then used the 12-hour rule with an old time, and promised something else than the server saved. The action now returns what it saved.
- **Going back to a page runs its effects again, with the old state.** Next.js hides a page instead of removing it. An effect that fills a ref from props then throws away what the ref has learned since, so it has to check if the props are new.
- **Fake timers run every tick.** An hour with a tick of 250 ms is 14,400 renders. Move the clock with `vi.setSystemTime` and let only the last second pass.

## 2026-12-31: Focus history

- **A page that Next.js keeps also keeps what it remembers.** The Focus page held the last note in its state, so a note that was deleted on the History page was still there on the way back. The server now sends when it read the note, and the newer one wins. The object itself can't tell: twice `null` looks the same.
- **Count the week from two instants, not from seven times 24 hours.** `instantsOf` gives the start and end in the student's timezone, so the week with the clock change is an hour shorter.
- **Add up what is on the screen.** The total and the bars come from the same list as the rows, in the browser, so a deleted session leaves all of them at once, and comes back to all of them if that fails.
- **Say what went wrong beside the row.** An alert above a long list is out of view from the button that was pressed.

## 2027-01-01: Selecting text with the mouse

- **Reproduce with the same letters.** "Intel" failed and a word with a wide first letter did not, because the bug was 3px against half the width of a letter.
- **Take the library out to find whose bug it is.** The same text without ProseMirror's JavaScript selected correctly, which ruled out the CSS and the browser in one step.
- **Test the other side of a fix.** 12px of padding fixed the start of a line and broke the end of list items. The test now drags both ways.
- **`translate` on a dialog breaks dragging in its fields** in Chrome, once the pointer is outside. `inset-0 m-auto h-fit` centers without it. Popovers from Radix still have the problem.

## 2027-01-01: Tests that failed at random

- **A test that moves the history can be the second press of Back.** It added a step and went back while the app was on its way back too, and ended up one page too far. It now only looks until the app has arrived.
- **"The message is there" is not "the save is over".** React shows an error before the transition ends. A press on "Save" in that moment does nothing, so the test typed into a form that wasn't saving.
- **One row for everyone is shared by all test files.** The tests for failed emails now take the same lock as the tests of the job.
- **Measure two things at the same moment,** in one `evaluate`. Between two calls the page can move.
- **`getByText` also finds the page that Next.js keeps hidden.** For a moment after Back, "No notes yet" was there twice. `getByRole` only sees the page on the screen.
- **Chromium hears of a new `beforeunload` listener a moment later.** On a page without any of our code, a reload right after typing asked nothing in 5 of 131 tries, and in 0 of 130 after one more frame. Take the app out to find whose bug it is.

## 2027-01-01: What the testers found in Focus

- **A page that promises a number has to say what it counted.** The End dialog calculates from what its tab knows. It now sends the start of that phase and whether it was paused, and the server refuses if that isn't true any more.
- **"Running, and the same kind of phase" doesn't mean the same phase.** Compare the start. A tab stayed at 00:00 and asked every three seconds.
- **`event.detail` is 0 for the keyboard.** A guard against double clicks doesn't see a held Enter. `event.repeat` on `keydown` does.
- **Radix turns off the pointer for the whole page while a dialog is open.** What lies above the dialog, such as a message, has to turn it on again, or a tap goes through to what is behind it.
- **Next.js writes the title again after every refresh.** Remembering the element isn't enough. A `MutationObserver` sees each time.
- **`useState(props)` is old after the student has been on another page,** because Next.js keeps the page. Compare the props with the ones that filled the fields.

## 2027-01-01: A message over the last button

- **A test can depend on the time of day.** A reminder without a time is due at 9 AM, so its message only shows in tests that run after that. The release was checked at night, and the same test failed in the afternoon. Insert a row that is due already to see the message at any hour.
- **Making something on top clickable takes the clicks from what is below.** Before, a tap on a message pressed what was behind it, which also hid that `Save` was covered. When a layer starts to take the pointer, check what it lies over.

## 2027-01-01: Formatting buttons for task descriptions

- **Tiptap's `setEditable` counts as an edit.** It sends an update, and the form then wrote the Markdown of an untouched task anew. Pass `false` as the second argument.
- **One form over another took its Back step.** After the link dialog closed, Back no longer closed the task form, and a few more presses left the page with what was typed. Now only the lowest form has a step, and closes those above it first.
- **Load on use needs a time limit too, not only a `catch`.** On a bad connection an `import()` neither works nor fails.
- **The board was carrying the editor already.** Next.js loads the code of Notes ahead for the link in the menu. So the first form costs 1 KB more on most visits, and the board 2 KB.

## 2027-01-01: Folders, pins and the archive in Notes

- **A foreign key can fail in the middle of a save.** Another tab can delete the folder while the first save of a note is on its way. Looking first doesn't help, because the delete can be between the look and the insert. The save catches the error and tries again without the folder.
- **The first save carries where the note goes.** It is in the address, the request and the backup, like the day of a journal entry.
- **What isn't text has its own query.** Pinning must not move `content_version`, or an open editor would report a conflict with itself.
- **A page can be scrolled before React runs.** `KeepPlace` heard of a place only through scroll events. With a menu on every card the list takes longer to start, and a quick visitor had scrolled before that. It now also remembers where the page is when it starts.
- **An answer can come after the form is gone.** It closed whatever form was open by then. `useIsOpen` tells a form whether it is still there, and `forms-while-saving.e2e.ts` opens every form in a dialog again while it saves.


## 2027-01-01: Finding a journal entry by its date

- **Next.js shows a kept page again, with its state, also after a click on a link.** A month passed from the server as the first state was ignored the second time. With the month in the address, read by `useSearchParams`, both always agree.
- **A date field reports half-typed years.** Typing 2026 goes through 0002, 0020 and 0202. Keep what was typed as it is, and only look for a day that `daySchema` accepts.
- **A sticky column that can grow needs its own scrolling.** Otherwise its end stays out of view until the page ends.

## 2027-01-01: Undo after deleting notes and entries

- **Next.js keeps the page that was deleted.** After Undo, the same link opened the old editor, which still said that the note was deleted and saved nothing. `Autosaver.delete` now returns what Undo has to call to let it go on. Only the browser test found this.
- **One condition for "not deleted", and a test that lists every query.** `notesOf` and `entriesOf` have it, and a new query fails the test until someone says what it returns for a deleted row.
- **Count for the limit, but don't block with it.** `isFull` counts what the student sees. `makeRoom` keeps the number of rows under the limit, and only when a place is really needed, so opening an empty page doesn't cost the Undo.

## 2027-01-01: Searching the notes

- **Lower case was the slow part,** not the searching: 1.3 seconds of 200 MB per `lower()`, and `ILIKE` does it again for every word. `COLLATE "C"` only knows A to Z and takes 0.4, so it is used unless a word has other letters. `OFFSET 0` in the inner query keeps Postgres from repeating it. On GitHub a search for "übung" in a full account once took more than 3 seconds, so notes without "bung" now drop out before the slow part: 0.3 instead of 1.1 seconds. Filtering and matching in one step was slower than before when many notes stayed, because the slow part ran again for every word. "İ" and the Kelvin sign are the only signs that become a letter from A to Z ("i" and "k") in lower case, and `COLLATE "C"` doesn't know that. So for a word with one of these letters, a note that has such a sign gets the slow lower case. Looking for the signs takes 0.25 seconds each on a full account.
- **Stopping a request doesn't stop its query.** So the browser sends one search at a time instead of aborting, and `SET LOCAL statement_timeout` ends a slow one. `SET` without `LOCAL` would stay on a pooled connection.
- **The address and the field:** the field is ahead of the address while typing. The hook remembers what it wrote itself, or its own older query would overwrite newer letters.

## 2027-01-01: Linking a journal entry to a task or focus session

- **A link must never cost the text.** A foreign key refuses the whole save when its target was just deleted. `(SELECT id … FOR KEY SHARE)` inside the save turns a missing target into `NULL`, and makes a delete at the same moment wait.
- **A new field in an autosaved draft meets old tabs and old backups,** which don't know it. Missing means "leave it as it is", and only `null` clears it.
- **What the first save needs has to be in the backup too.** The session is kept there beside the day, or a draft that comes back after a reload would lose its link.

## 2027-01-01: Tasks from repeating events

- **A key that stands for a time changes with the time.** A class that moves to another hour gets new keys for all its dates, so the links of its tasks have to move too, not only their deadlines. `followDates` decides that in one place for edits and uploads.
- **Compare before and after instead of following each write.** An upload can move the series, take away a changed date and bring another, all at once. `withLinkedTasks` reads the events before and after, and doesn't need to know what happened in between.
- **Postgres can misjudge a join until its statistics are new.** With a full account, the calendar took 0.5 s in most runs and 15 s in others, because every event was compared with every task. Saving moved tasks did the same with a JSON list. Both now look things up by key instead, which takes the same time in every run.
- **One green run of a test for speed proves little.** The test with the full account passed first, and then failed in two of four runs.
- **Two planted bugs that no test could see were code that wasn't needed.** Two tasks can never swap dates, so the step that guarded against it is gone.

## 2027-01-01: What the testers found in Notes and Journal

- **Next.js can build a page again from what the server sent before.** Back did it after an action had led to another page, and an ended focus session looked open. What a tab has done since is kept above the pages, in `FocusMemoryProvider`.
- **An answer can get lost after the work is done.** Deleting and restoring say "done" the second time too, as saving the same text does. Otherwise Undo disappears just when it is needed.
- **Two days are only comparable on one clock.** A file that changes from UTC to a timezone puts an evening class on another day. `comparableDays` picks the clock for both.
- **A list measures its options before the popover has its width.** Scrolling to the chosen one has to happen again when the width changes, with a `ResizeObserver`.
- **A disabled button loses the keyboard focus for good,** also when what it started fails. `aria-disabled` keeps it.
- **A test that fails once in twenty runs had found a real bug.** The date on a card came after the page, pushed the cards below down, and a click between press and release missed. The room kept for it was too narrow since New Year, when last year's dates began to show their year. The server now sends the real text, hidden.

## 2027-01-02: Staying on the page that the student chose

- **An action in `useTransition` holds back every click on a link** until its answer is there, because React commits such transitions together. An action that ends by opening a page then opened it although the student had clicked somewhere else. `useBackgroundAction` runs it outside of a transition, and `useIsOpen` says whether its page is still open.
- **Effects run again when Next.js shows a page a second time.** "Focus the first new item once all are shown" then jumped there after every Back. `useShowAll` only does it after the press.

## 2027-01-02: The tables of flashcards and quizzes

- **Say in the schema what the browser must never see.** `options` holds the right answers, so its comment and the docs say that it goes out without them until the student has answered.
- **A copy makes ids unnecessary.** The options of an answer never change, so their places name them. An id given in the order of the card would even have told which one is right.
- **An index for every link that is cleared.** Postgres looks for the rows that point at a deleted one, and without an index it reads the whole table each time.

## 2027-01-02: Decks and cards

- **An id from the form makes "try again" safe.** When only the answer got lost, the second try finds its own row and saves the newer text. So the limits are checked after that, or the last card that fits could not be sent again.
- **State set after an `await` inside a transition shows at once, while `isPending` is still true.** The next card's field was still disabled when it should have got the focus. What waits for the end of saving belongs in the effect that watches `isSaving`.
- **A field with formatting is no input element,** so `toHaveValue` can't read it. `typedIn` in `tests/e2e/test.ts` reads both kinds.

## 2027-01-02: Studying a deck

- **Keep what is open by its id, not by its place.** With `isTurned` as a yes or no, a card that another tab deleted made the next one open with its answer.
- **A page that Next.js keeps needs two decisions:** what goes on when the student comes back (a round in the middle), and what starts again (one that is over).

## 2027-01-02: Quizzes from a deck

- **A wrong option has to be wrong.** Two cards can have the same back, or the same front with two right backs. `generateQuestions` compares what a reader sees (`sameTextKey`), and its tests repeat each rule 200 times, because chance hides a mistake in a single run.
- **Postgres gives the fields of a `jsonb` object back in another order.** A version made with `JSON.stringify` of the object would never match the one from the form, so it is made from a list of values.
- **A hook before the second copy.** A deck and a quiz have the same header, list, deletes and focus rules. `useItemList` and `useTextForm` hold them once, so a fix reaches both.

## 2027-01-02: Taking a quiz

- **The page that arrives after the last answer can hide what it was about.** Saving the last answer also ends the quiz, and the refreshed page would have jumped to the result before the student saw how the answer was graded. The screen waits until the student asks for the result.
- **Check what the page contains, not only what it shows.** A test reads the HTML of an open question and looks for the word that would give the right option away.
- **Count after taking the lock.** Two last answers at once would each see the other as missing, and the quiz would never end. Both lock the attempt first.

## 2027-01-02: Past results

- **The newest row per group needs `DISTINCT ON`, joined as a table of its own.** Joining attempts directly to the list of quizzes would have multiplied the number of questions.
- **A date for the student is made on the server with the timezone of the profile.** The browser gets a text, so both always show the same.
