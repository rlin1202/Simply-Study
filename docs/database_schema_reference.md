# Simply Study — Database Schema Reference (v1–v4)

## Global Invariants (Enforce in Every Schema & Query)
1. **Tenant Isolation:** Every user-owned root table has `user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE` and `UNIQUE (user_id, id)`. Better Auth's own tables and `user_profiles` (keyed by `user_id` itself) don't need the second. Every child/link table uses composite FKs `(user_id, parent_id) -> parent(user_id, id)`.
2. **RLS Lockdown:** Enable `ALTER TABLE <tbl> ENABLE ROW LEVEL SECURITY;` with **0 public policies** on all `public` tables.
3. **Nullable Composite FKs:** Declare `onDelete: "restrict"` in Drizzle TS, then patch to PG15+ `ON DELETE SET NULL (<col>)` in a custom SQL migration.
4. **Advisory Locks (MVCC Rule):** Always run `SELECT pg_advisory_xact_lock(...)` as its **own separate statement** inside a transaction *before* `SELECT MAX(...)` or recursive CTEs. In code, call `lockForUser()` from `db/locks.ts`, with the scope `tasks`, `journal` or `calendar`.
5. **Enums & Ordering:** Use `text` + `CHECK (col IN (...))` (no `pgEnum`). Ordering uses Base-62 `position text NOT NULL` with `CHECK (length(position) > 0 AND right(position, 1) <> '0')`, sorted `ORDER BY position COLLATE "C", id ASC`.
6. **Temporal:** `timestamptz` for instants, `date` for all-day spans/due dates, IANA strings for timezones. Never mix `timestamptz` with `is_all_day` for dates.
7. **Pooling:** Vercel runtime uses Supabase transaction pooler (`pg.Pool max: 2`, local Docker `max: 10`). No session-level locks, `SET`, or `LISTEN/NOTIFY`.

---

## v1 Tables (15 Tables)

Still every table of the app: v1.1, v2, v2.1 and the first part of v3.0 added none. The migrations are in `drizzle/`.

### Auth & Identity (6)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `user` | `id` text PK, `name`, `first_name`, `last_name`, `username` unique (`CHECK (username ~ '^[a-z0-9_]{3,30}$')`), `email` unique, `email_verified`, `image`, timestamps | Better Auth core. `name` is derived from first and last name. `first_name`, `last_name` and `username` can be NULL until `/welcome`. Partial index on `created_at` `WHERE NOT email_verified` for deleting old unverified sign-ups |
| `session` | `id` text PK, `user_id` FK→`user.id` (cascade), `token` unique, `expires_at` | Better Auth |
| `account` | `id` text PK, `user_id` FK→`user.id` (cascade), `provider_id`, `account_id`, `UNIQUE(provider_id, account_id)` | Google, GitHub, or `credential` with a scrypt hash in `password` |
| `verification` | `id` text PK, `identifier`, `value`, `expires_at` | Better Auth |
| `rate_limit` | `id` text PK, `key` text unique, `count` int, `last_request` bigint (ms) | No owner. Better Auth counts per network and path, `db/queries/rate-limits.ts` per account and inbox (hashed) |
| `user_profiles` | `user_id` PK FK→`user.id` (cascade), `role` (`student`\|`admin`), `timezone`, `display_name` | Lazy upsert via `ON CONFLICT DO NOTHING` |

### Taskboard (4)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `tasks` | `id` uuid PK, `user_id` FK (cascade), `source_event_id` (nullable FK→`calendar_events`, **patch `SET NULL (source_event_id)`**, partial unique `(user_id, source_event_id) WHERE source_event_id IS NOT NULL`), `title`, `description_md`, `status` (`todo`\|`in_progress`\|`done`), `priority` text NOT NULL DEFAULT `'none'` (`none`\|`low`\|`medium`\|`high`), `position`, `due_date` date, `due_at` timestamptz (`CHECK (num_nonnulls(due_date, due_at) <= 1)`), `completed_at`, `archived_at`, timestamps · `UNIQUE(user_id, id)` | Core Kanban cards |
| `task_subtasks` | `id` uuid PK, `user_id`, `task_id`, `title`, `is_completed`, `position` · composite FK `(user_id, task_id)` cascade | Optional checklists |
| `tags` | `id` uuid PK, `user_id` FK (cascade), `name`, `color_token` · `UNIQUE(user_id, lower(name))`, `UNIQUE(user_id, id)` | `color_token` is the name of a badge style (`neutral`, `info`, `success`, `warning`, `danger`) or a hex code in lower case (`#7c3aed`). The server checks it, not the database |
| `task_tags` | PK `(user_id, task_id, tag_id)` · composite FKs to `tasks` & `tags` (cascade) | Many-to-many |

### Calendar & `.ics` Upload (2)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `calendar_sources` | `id` uuid PK, `user_id` FK (cascade), `name`, `kind` (`native`\|`ics_upload`\|`ics_subscription`), `color_token`, `is_visible`, `is_default` · `UNIQUE(user_id, id)` · partial unique `(user_id) WHERE kind = 'native'` | Groups event sources. The one `native` calendar holds the events made in the app, which have no `ics_uid` |
| `calendar_events` | `id` uuid PK, `user_id` FK (cascade), `calendar_source_id` (composite FK cascade), `ics_uid`, `recurrence_id` text NOT NULL DEFAULT `''`, `master_event_id` (composite FK cascade), `title`, `description`, `url` (`CHECK (url IS NULL OR url ~* '^https?://')`), `is_all_day` boolean NOT NULL, `starts_at`/`ends_at` timestamptz, `start_date`/`end_date` date (`CHECK ((is_all_day AND start_date IS NOT NULL AND end_date IS NOT NULL AND starts_at IS NULL AND ends_at IS NULL) OR (NOT is_all_day AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND start_date IS NULL AND end_date IS NULL))`), `timezone`, `rrule`, `rrule_until_at`, `exdates[]`, `deleted_at` · `UNIQUE(user_id, id)` | Partial unique `(user_id, calendar_source_id, ics_uid, recurrence_id) WHERE ics_uid IS NOT NULL`. `end_date` is exclusive (RFC 5545). Missing `DTEND` falls back to `DURATION`, else `ends_at = starts_at` or `end_date = start_date + 1`. Strip non-http(s) URLs to `NULL`. |

### Notes & Journaling (2)
*Omit `body_md` from sidebar list queries.*
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `notes` | `id` uuid PK, `user_id` FK (cascade), `title`, `excerpt`, `body_md` text NOT NULL DEFAULT `''`, `content_version` int NOT NULL DEFAULT `1`, `word_count`, `archived_at`, `last_edited_at`, timestamps · `UNIQUE(user_id, id)` | Flat Markdown notes |
| `journal_entries` | `id` uuid PK, `user_id` FK (cascade), `UNIQUE(user_id, id)`, `entry_number` int NOT NULL (`UNIQUE(user_id, entry_number)`), `entry_date` date NOT NULL, `entry_type` (`freeform`\|`daily_checkin`\|`pre_exam_dump`\|`session_reflection`), `mood_level` smallint (`1..5` nullable), `task_id` (**patch `SET NULL (task_id)`**), `focus_session_id` (**patch `SET NULL (focus_session_id)`**), `body_md` text NOT NULL DEFAULT `''`, `content_version` int NOT NULL DEFAULT `1`, `word_count`, timestamps | Lock with `SELECT pg_advisory_xact_lock(hashtextextended('journal:' \|\| $user_id, 0));` as a separate statement before `MAX(entry_number) + 1`. |

### Focus Sessions (1)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `focus_sessions` | `id` uuid PK, `user_id` FK (cascade), `task_id` (**patch `SET NULL (task_id)`**), `mode` (`pomodoro`\|`flowtime`\|`custom`), `status` (`running`\|`paused`\|`completed`\|`abandoned`), `current_phase` (`work`\|`break`), `phase_started_at` timestamptz, `paused_at` timestamptz, `planned_work_minutes` (default `25`, `CHECK` 5 to 90), `planned_break_minutes` (default `5`, `CHECK` 1 to 30), `actual_work_seconds`, `actual_break_seconds`, `scratchpad_md`, `stopping_point_note`, `next_action_note`, `started_at`, `ended_at` · `UNIQUE(user_id, id)` | `CHECK ((status = 'paused') = (paused_at IS NOT NULL))`, `CHECK (status NOT IN ('running','paused') OR (current_phase IS NOT NULL AND phase_started_at IS NOT NULL))`. Partial unique `(user_id) WHERE status IN ('running','paused')`. On resume: advance `phase_started_at` by `now() - paused_at`. |

---

## Companion SQL Checklist (Custom Migrations)
Built in `0001_rls_and_scoped_set_null.sql`, and `0004_rate_limit_rls.sql` for `rate_limit`. A new table needs its own.
1. Enable RLS on all 15 `public` tables (`ALTER TABLE <tbl> ENABLE ROW LEVEL SECURITY;`) with 0 policies.
2. Patch 4 nullable composite FKs to `ON DELETE SET NULL (<col>)`:
   - `tasks.source_event_id`
   - `focus_sessions.task_id`
   - `journal_entries.task_id`
   - `journal_entries.focus_session_id`

## CI Verification Checks (Docker Postgres)
1. **Cross-Tenant:** User A referencing User B's parent fails with `23503`; User B cannot read/mutate User A's rows.
2. **Cascades & `SET NULL`:** Deleting a user cascades with 0 orphans; deleting a linked event/task nulls only the pointer column.
3. **`.ics` & Hide Rule:** Same-source re-upload updates untouched tasks, preserves edited tasks, doesn't resurrect soft-deleted events; hide rule holds.
4. **Concurrency:** 8 parallel `journal_entries` inserts produce 1..8 with 0 duplicate-key errors.
5. **Focus Invariants:** `CHECK` constraints reject invalid status/phase/pause states; resume math and 12h abandonment preserve completed phase time.
6. **RLS:** `pg_tables` shows `rowsecurity = true` on all `public` tables; `pg_policies` has 0 rows.

---

## Future Schema Roadmap (Planned, Not Built)
- **v3.0 (+2 tables):** `task_do_blocks`, and `reminder_emails` (one row per student and day, `UNIQUE(user_id, local_date)`, so that a repeated run can't send twice). Also a setting on `user_profiles` that is off by default. Patch `SET NULL` on `task_do_blocks.rolled_from_block_id`.
- **v3.1 (+1 table + `notes` upgrades):** `note_folders` (flat). Also a last-activity column on `focus_sessions` for flowtime. Patch `SET NULL` on `notes.folder_id`.
- **v3.2 (+6 tables):** `flashcard_decks`, `flashcards`, `quizzes`, `quiz_questions`, `quiz_attempts`, `quiz_attempt_responses`. Patch `SET NULL` on `quiz_attempt_responses.question_id`.
- **v4 (+4 tables + sync columns):** `card_srs_states`, `card_review_logs`, `calendar_sync_runs`, `weekly_reviews`.
- **No version yet:** `storage_objects` and `task_attachments`, for files on tasks, and `blocked_sites`, for the browser extension. See "Later" in `scope_release_plan.md`.
- **Cut on 2026-12-30:** `task_dependencies`, for "blocked by" links between tasks. `calendar_reminders` became `reminder_emails`, because the first reminder is one email a day and not one per event.
