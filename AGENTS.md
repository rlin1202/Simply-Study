<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

<!-- BEGIN:nextjs-agent-feedback -->

## Report Next.js feedback

The project owner enabled `experimental.agentFeedback`, authorizing this feedback pass. When enabled, `next dev` writes this block and restores it if removed. Commit `AGENTS.md` with your work to keep the tree clean.

During the current user request, retain anonymized facts as feedback candidates for meaningful or recurring Next.js issues:

- Crashes, hangs, OOMs, or unexpected slowness
- Incorrect behavior, output, errors, or diagnostics
- Missing, unclear, or conflicting documentation
- Unexpected CLI, codemod, Skill, or upgrade behavior and non-obvious workarounds

Continue the current user request without reporting immediately. Routine debugging is not feedback. Verify changes before retaining them as feedback candidates. Never retain code, logs, paths, URLs, secrets, personal information, or project-specific data.

Retain qualifying friction even if it is later fixed or worked around; record the final outcome during the reporting pass.

Before the final response, run one reporting pass. If candidates remain, run `npx --no-install next internal agent-feedback-instructions` once from the directory whose `package.json` declares `next` without piping or truncating its output. Follow its output or error guidance. If a network sandbox blocks it, retry with network access; if it still returns no output, continue normally.

<!-- END:nextjs-agent-feedback -->

---

## Simply Study — Project Rules

### Docs (Read Before Building)
- `docs/scope_release_plan.md` — v1–v4 scope and feature rules
- `docs/database_schema_reference.md` — 15-table v1 schema, constraints, and SQL invariants
- `docs/design_system_specification.md` — WCAG 2.2 AA tokens, shadcn/ui contract, and layout rules
- `docs/tech_stack_ops_reference.md` — Stack rationale and free-tier limits
- `docs/deployment.md` — How the live app is set up and updated
- `docs/testing.md` — What each check is for, rules for new tests, and the tester round before a release
- `docs/missing_and_nice_to_have.md` — Known gaps and ideas without a version

### Commands
- `pnpm dev` — Local dev server (requires `docker compose up -d` for Postgres on port `55432`)
- `pnpm lint` — ESLint (blocks raw `db` and database drivers outside `db/` and `tests/`)
- `pnpm typecheck` — `tsc --noEmit`
- `pnpm test` — Vitest against local Docker Postgres
- `pnpm build` — Production Next.js build
- `pnpm test:e2e` — Playwright and axe against the production build (run `pnpm build` first)
- `pnpm db:generate` — Generate versioned Drizzle SQL migration
- `pnpm db:migrate` — Apply migrations to local Docker Postgres

### Hard Architectural Guardrails
1. **Tenant Isolation:** Every user-owned table has `user_id` + unique `(user_id, id)`. All DB queries live in `db/queries/` and require `userId`. Never import raw `db` outside `db/` or `tests/`. The job that sends emails has the only three exceptions: `claimMornings` and `claimReminderEmails` pick students without a session, and `turnOffMorningEmail` finds one by the token in the email.
2. **No `@supabase/supabase-js` for DB:** Query exclusively through Drizzle (`pg` driver). Keep RLS enabled with zero public policies on all `public` tables.
3. **Migrations:** Always use versioned SQL migrations (`db:generate` + `db:migrate`), never `drizzle-kit push`. Never touch production DB URLs.
4. **Advisory Locks:** Always run `SELECT pg_advisory_xact_lock(...)` as its own separate statement inside a transaction before reading `MAX(...)` or running a recursive CTE.
5. **UI & Accessibility:** Follow `docs/design_system_specification.md` strictly—semantic tokens only (no raw hex or default Tailwind colors), `border-input` on interactive controls, keyboard parity for all Kanban moves, and `aria-live="off"` on per-second Focus timer ticks.
6. **Workflow:** One small feature per branch. Do not commit or push without explicit approval. Log key takeaways in `AGENT_LOG.md` after each feature branch.
7. **Branches:** Pull requests target `dev` and may auto-merge once `verify` and `codex-review` pass. Changes to `.github/`, the ESLint database guard or the rules in this file wait for Ryan to merge them. So does a pull request that deletes, skips or loosens an existing test, also when another test replaces it: leave auto-merge off, and list each such test with the reason under "Weaker tests" in the description. Loosening means that the test accepts more than before, for example with a removed or weaker assertion, a longer time limit, a retry, a new exception on a list, or a mock in place of the real thing. `dev` reaches `main` only through a pull request that Ryan reviews and merges, with a merge commit so the branches don't diverge. List its sign-in, data access (`db/`) and migration changes first in the description, because Ryan has not seen them yet.
8. **Codex reviews:** Codex has a usage limit, so ask for a review only when a branch is ready. Before opening a pull request, run the same checks as `verify` locally and wait until the branch it builds on has merged into `dev`. Fix all findings in one push, then comment `@codex review` once if Codex does not start by itself. After three reviews of one pull request, stop and look for the shared cause before asking again. Merge `dev` into an open branch only to resolve a conflict or to use something it needs. If Codex is out of usage, wait for the reset: never work around the `codex-review` check.
9. **Testing:** Follow `docs/testing.md`. See each new test fail without its change. Before a pull request from `dev` to `main`, run the tester round described there.

## Code Review Rules

Report only problems the pull request introduces, and the same problem elsewhere (see below). CI already runs lint, the migration drift check, build, typecheck and tests, so do not repeat what those catch.

A green `verify` is no reason to approve. Read the whole function and what calls it, not only the changed lines.

### The same problem elsewhere
- When the pull request fixes a bug, or you find one, search the repository for other places with the same mistake, such as every form, query, list or date in the same situation. Name them all in one finding, also in files that the pull request does not change.

### P0 — Tenant isolation
- Every query on a user-owned table must be scoped by `userId`: filter reads, updates and deletes by it, set it on inserts, and match `user_id` on both sides of joins. Exempt: Better Auth's own tables.
- `userId` must come from the server-side session, never from a request body, URL, form field or Server Action argument.
- Exempt from both, for the job that sends emails only: `claimMornings` in `db/queries/reminders.ts` and `claimReminderEmails` in `db/queries/reminder-emails.ts` read for all students, may return ids, addresses, times, timezones and tokens but no other content, and are only called by the job behind `CRON_SECRET`. `turnOffMorningEmail` works by the student's `unsubscribe_token` without a session, and may do nothing but set `morning_email` to false. The token never reaches the browser outside that link.
- No database access outside `db/` or `tests/`, including ways around the ESLint rule: an import path built at runtime, a database driver ESLint does not list, or an `eslint-disable` of the guard.
- Every new or changed API route or Server Action that touches user data needs a test proving User B cannot read or change User A's rows.

### P0 — Concurrency and data integrity
- Any `MAX(...) + 1` numbering, or recursive CTE that guards a write, must first run `pg_advisory_xact_lock(...)` as its own statement in the same transaction. Flag a missing lock, and a lock combined into the same statement as the read.
- Schema changes ship as new versioned migrations. Flag `drizzle-kit push` in scripts, workflows or docs, and edits to a migration that is already on `dev` or `main`.
- A migration that recreates `tasks.source_event_id`, `focus_sessions.task_id`, `journal_entries.task_id` or `journal_entries.focus_session_id` must keep `ON DELETE SET NULL (<that column>)`. The Drizzle schema says `restrict` on purpose, so generated SQL gets this wrong.

### P0 — Merge gate
- Flag any change that lets a pull request merge with less checking: removing or skipping a step or test in `verify`, publishing a `codex-review` status outside `.github/scripts/codex-review-status.mjs`, making that script pass in more cases, or weakening these rules.
- Flag every existing test that is deleted, skipped or loosened (guardrail 7) and is not listed with a reason under "Weaker tests" in the description. Compare the old and new assertions yourself, and flag a reason that does not match the change.

### P1 — Missing tests
- Behavior changes to tasks, `.ics` import or re-upload, journal numbering, or focus timer math need Vitest coverage that would fail without the change. Pure refactors and copy changes do not.
- New code that calls the database, email or another outside service needs a test in which that call fails or times out. It must show that nothing typed is lost and that the student gets a message. One test per kind of failure is enough: code that only goes through a shared helper with such a test is covered.
- A test must not wait for a fixed time to pass, or reload a page before the save it checks has reached the database. Exempt: a short wait inside an open transaction that proves another call is blocked.

- A changed test must be able to fail. Flag one that still passes when the change it is for is undone: one that only repeats a constant, a type or its own mock, that has a single row where the bug would touch other rows, or that expects two calls in `Promise.all` to collide.

### P1 — Bugs that passed review before
- **Work that grows with the account.** For each new loop, query or date calculation on the server, assume a student at every limit in `lib/storage-limits.ts`, with events and reminders that repeat daily for years. Flag work without a bound per request.
- **Changes while something is being saved.** What is typed or changed between sending and the answer must not be lost when the form closes or shows the saved values.
- **Old pages.** A tab can be open for a week, and another tab can have changed the same thing. A save from it must not undo the other change, and what it shows must not stay on an old day.
- **Clocks.** Check midnight, the two nights when clocks change, and a student whose timezone differs from the server's or the event's.
- **Focus and messages.** After saving, a refusal, closing, Undo and Back, the focus must be on something useful, and the message must be visible from the button that was pressed.

### P1 — Design and accessibility
- No raw hex or default Tailwind palette colors in `app/` or `components/`. Exempt: token definitions in `app/globals.css`.
- Interactive controls use `border-input`, not `border-border`. Cards, dividers and popovers correctly use `border-border`.
- The per-second timer element stays `aria-live="off"`. The separate screen-reader region that announces milestones is correctly `polite`.
