# Simply Study — Database Schema Reference (v1–v4)

## Global Invariants (Enforce in Every Schema & Query)
1. **Tenant Isolation:** Every user-owned root table has `user_id text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE` and `UNIQUE (user_id, id)`. Better Auth's own tables and `user_profiles` (keyed by `user_id` itself) don't need the second. Every child/link table uses composite FKs `(user_id, parent_id) -> parent(user_id, id)`.
2. **RLS Lockdown:** Enable `ALTER TABLE <tbl> ENABLE ROW LEVEL SECURITY;` with **0 public policies** on all `public` tables.
3. **Nullable Composite FKs:** Declare `onDelete: "restrict"` in Drizzle TS, then patch to PG15+ `ON DELETE SET NULL (<col>)` in a custom SQL migration.
4. **Advisory Locks (MVCC Rule):** Always run `SELECT pg_advisory_xact_lock(...)` as its **own separate statement** inside a transaction *before* `SELECT MAX(...)` or recursive CTEs. In code, call `lockForUser()` from `db/locks.ts`, with the scope `tasks`, `journal`, `calendar`, `reminders` or `flashcards`. The job that sends emails uses `lockForJob()`, one lock for all students together.
5. **Enums & Ordering:** Use `text` + `CHECK (col IN (...))` (no `pgEnum`). Ordering uses Base-62 `position text NOT NULL` with `CHECK (length(position) > 0 AND right(position, 1) <> '0')`, sorted `ORDER BY position COLLATE "C", id ASC`.
6. **Temporal:** `timestamptz` for instants, `date` for all-day spans/due dates, IANA strings for timezones. Never mix `timestamptz` with `is_all_day` for dates.
7. **Pooling:** Vercel runtime uses Supabase transaction pooler (`pg.Pool max: 2`, local Docker `max: 10`). No session-level locks, `SET`, or `LISTEN/NOTIFY`.

---

## Tables Today (25 Tables)

15 from v1, three from v3.0, which are at the end of this section, `note_folders` from v3.1, and six from v3.2. v1.1, v2 and v2.1 added none, and the Focus part of v3.1 only added columns. The migrations are in `drizzle/`.

### Auth & Identity (6)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `user` | `id` text PK, `name`, `first_name`, `last_name`, `username` unique (`CHECK (username ~ '^[a-z0-9_]{3,30}$')`), `email` unique, `email_verified`, `image`, timestamps | Better Auth core. `name` is derived from first and last name. `first_name`, `last_name` and `username` can be NULL until `/welcome`. Partial index on `created_at` `WHERE NOT email_verified` for deleting old unverified sign-ups |
| `session` | `id` text PK, `user_id` FK→`user.id` (cascade), `token` unique, `expires_at` | Better Auth |
| `account` | `id` text PK, `user_id` FK→`user.id` (cascade), `provider_id`, `account_id`, `UNIQUE(provider_id, account_id)` | Google, GitHub, or `credential` with a scrypt hash in `password` |
| `verification` | `id` text PK, `identifier`, `value`, `expires_at` | Better Auth |
| `rate_limit` | `id` text PK, `key` text unique, `count` int, `last_request` bigint (ms) | No owner. Better Auth counts per network and path, `db/queries/rate-limits.ts` per account and inbox (hashed) |
| `user_profiles` | `user_id` PK FK→`user.id` (cascade), `role` (`student`\|`admin`), `timezone`, `display_name`, `morning_email` boolean (default `false`), `unsubscribe_token` uuid unique (random), `focus_work_minutes` (default `25`), `focus_break_minutes` (default `5`), `focus_long_break_minutes` (default `15`, NULL = no long breaks) | Lazy upsert via `ON CONFLICT DO NOTHING`. `morning_email` and the token are for the morning email of v3.0, the three lengths are what a new focus session starts with, with the same `CHECK` ranges. Never send the token to the browser |

### Taskboard (4)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `tasks` | `id` uuid PK, `user_id` FK (cascade), `source_event_id` (nullable FK→`calendar_events`, **patch `SET NULL (source_event_id)`**, partial unique `(user_id, source_event_id, source_occurrence_key) WHERE source_event_id IS NOT NULL`), `source_occurrence_key` text NOT NULL DEFAULT `''` (which date of a repeating event, as in `recurrence_id`), `title`, `description_md`, `status` (`todo`\|`in_progress`\|`done`), `priority` text NOT NULL DEFAULT `'none'` (`none`\|`low`\|`medium`\|`high`), `position`, `due_date` date, `due_at` timestamptz (`CHECK (num_nonnulls(due_date, due_at) <= 1)`), `completed_at`, `archived_at`, timestamps · `UNIQUE(user_id, id)` | Core Kanban cards |
| `task_subtasks` | `id` uuid PK, `user_id`, `task_id`, `title`, `is_completed`, `position` · composite FK `(user_id, task_id)` cascade | Optional checklists |
| `tags` | `id` uuid PK, `user_id` FK (cascade), `name`, `color_token` · `UNIQUE(user_id, lower(name))`, `UNIQUE(user_id, id)` | `color_token` is the name of a badge style (`neutral`, `info`, `success`, `warning`, `danger`) or a hex code in lower case (`#7c3aed`). The server checks it, not the database |
| `task_tags` | PK `(user_id, task_id, tag_id)` · composite FKs to `tasks` & `tags` (cascade) | Many-to-many |

### Calendar & `.ics` Upload (2)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `calendar_sources` | `id` uuid PK, `user_id` FK (cascade), `name`, `kind` (`native`\|`ics_upload`\|`ics_subscription`), `color_token`, `is_visible`, `is_default` · `UNIQUE(user_id, id)` · partial unique `(user_id) WHERE kind = 'native'` | Groups event sources. The one `native` calendar holds the events made in the app, which have no `ics_uid` |
| `calendar_events` | `id` uuid PK, `user_id` FK (cascade), `calendar_source_id` (composite FK cascade), `ics_uid`, `recurrence_id` text NOT NULL DEFAULT `''`, `master_event_id` (composite FK cascade), `title`, `description`, `url` (`CHECK (url IS NULL OR url ~* '^https?://')`), `is_all_day` boolean NOT NULL, `starts_at`/`ends_at` timestamptz, `start_date`/`end_date` date (`CHECK ((is_all_day AND start_date IS NOT NULL AND end_date IS NOT NULL AND starts_at IS NULL AND ends_at IS NULL) OR (NOT is_all_day AND starts_at IS NOT NULL AND ends_at IS NOT NULL AND start_date IS NULL AND end_date IS NULL))`), `timezone`, `rrule`, `rrule_until_at`, `exdates[]`, `deleted_at` · `UNIQUE(user_id, id)` | Partial unique `(user_id, calendar_source_id, ics_uid, recurrence_id) WHERE ics_uid IS NOT NULL`. Partial unique `(user_id, master_event_id, recurrence_id) WHERE master_event_id IS NOT NULL`: one changed version per date of a series, for imported and own events. `CHECK (master_event_id IS NULL OR recurrence_id <> '')`: it must say which date it replaces. `end_date` is exclusive (RFC 5545). Missing `DTEND` falls back to `DURATION`, else `ends_at = starts_at` or `end_date = start_date + 1`. Strip non-http(s) URLs to `NULL`. |

### Notes & Journaling (3)
*Omit `body_md` from sidebar list queries.*
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `note_folders` | `id` uuid PK, `user_id` FK (cascade), `name`, timestamps · `UNIQUE(user_id, lower(name))`, `UNIQUE(user_id, id)` | Flat, at most 50 per student. The app stores the name in one Unicode form (NFC), as in `tags` |
| `notes` | `id` uuid PK, `user_id` FK (cascade), `folder_id` (nullable FK→`note_folders`, **patch `SET NULL (folder_id)`**, partial index `(user_id, folder_id) WHERE folder_id IS NOT NULL`), `title`, `excerpt`, `body_md` text NOT NULL DEFAULT `''`, `content_version` int NOT NULL DEFAULT `1`, `word_count`, `pinned_at`, `archived_at`, `last_edited_at`, `deleted_at`, timestamps · `UNIQUE(user_id, id)` | Markdown notes. Folder, pin and archive aren't part of the text: changing them leaves `content_version` and `last_edited_at` alone. A row with `deleted_at` is deleted: every query leaves it out, Undo clears it, and the list removes it after a day. It counts for the limit of 1,000, and is removed when its place is needed (`db/queries/deleted.ts`). The first save creates the row, with an `id` from the page and `content_version` 2. Rows with version 1 and no text are blank ones from before that. The search by words has no index and reads every text of the student, with a time limit (`db/queries/note-search.ts`) |
| `journal_entries` | `id` uuid PK, `user_id` FK (cascade), `UNIQUE(user_id, id)`, `entry_number` int NOT NULL (`UNIQUE(user_id, entry_number)`), `entry_date` date NOT NULL, `entry_type` (`freeform`\|`daily_checkin`\|`pre_exam_dump`\|`session_reflection`), `mood_level` smallint (`1..5` nullable), `task_id` (**patch `SET NULL (task_id)`**), `focus_session_id` (**patch `SET NULL (focus_session_id)`**), `body_md` text NOT NULL DEFAULT `''`, `content_version` int NOT NULL DEFAULT `1`, `word_count`, `deleted_at`, timestamps | Lock with `SELECT pg_advisory_xact_lock(hashtextextended('journal:' \|\| $user_id, 0));` as a separate statement before `MAX(entry_number) + 1`. The first save creates the row and gives it its number, as in `notes`. Only that save sets `focus_session_id`, and every save can change `task_id`. Both are written as `(SELECT id … WHERE user_id = … FOR KEY SHARE)`, so one that is missing or belongs to someone else becomes `NULL` instead of refusing the save. More than one entry about a session is allowed. `deleted_at` works as in `notes`, but `MAX(entry_number)` includes deleted rows, or Undo could bring back a number that is taken. |

### Focus Sessions (1)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `focus_sessions` | `id` uuid PK, `user_id` FK (cascade), `task_id` (**patch `SET NULL (task_id)`**), `mode` (`pomodoro`\|`flowtime`\|`custom`), `status` (`running`\|`paused`\|`completed`\|`abandoned`), `current_phase` (`work`\|`break`), `phase_started_at` timestamptz, `paused_at` timestamptz, `planned_work_minutes` (default `25`, `CHECK` 5 to 90), `planned_break_minutes` (default `5`, `CHECK` 1 to 30), `planned_long_break_minutes` (`CHECK` 5 to 60, NULL = no long breaks), `completed_work_phases` (default `0`), `last_active_at` (only for `flowtime`), `actual_work_seconds`, `actual_break_seconds`, `scratchpad_md`, `stopping_point_note`, `next_action_note`, `started_at`, `ended_at` · `UNIQUE(user_id, id)` | `CHECK ((status = 'paused') = (paused_at IS NOT NULL))`, `CHECK (status NOT IN ('running','paused') OR (current_phase IS NOT NULL AND phase_started_at IS NOT NULL))`. Partial unique `(user_id) WHERE status IN ('running','paused')`. Index `(user_id, started_at, id)` for the history. `CHECK ((mode = 'flowtime') = (last_active_at IS NOT NULL))`, and `flowtime` has no planned minutes. Every fourth break is long: `completed_work_phases % 4 = 0`. The app saves `pomodoro` for 25/5 and `custom` for other lengths. `flowtime` counts up: a forgotten session counts until `last_active_at`. The planned minutes can be NULL, for a mode without a planned length. The actual seconds count each phase as far as it got, up to its planned length. On resume: advance `phase_started_at` by `now() - paused_at`. |

### Planning Your Day, v3.0 (3)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `task_do_blocks` | `id` uuid PK, `user_id` FK (cascade), `task_id` (composite FK cascade), `starts_at`, `ends_at` timestamptz (`CHECK` longer than nothing and at most 24 hours), timestamps · `UNIQUE(user_id, id)` · indexes `(user_id, starts_at)` and `(user_id, task_id)` | Time set aside for a task, apart from its deadline. A task can have several, and blocks may overlap |
| `reminders` | `id` uuid PK, `user_id` FK (cascade), `title`, `starts_at` timestamptz, `is_all_day` boolean NOT NULL DEFAULT `false`, `timezone`, `rrule`, `rrule_until_at`, `done_until` timestamptz NOT NULL DEFAULT `now()`, `by_email` boolean NOT NULL DEFAULT `false`, `next_email_at` timestamptz (`CHECK (by_email OR next_email_at IS NULL)`), timestamps · `UNIQUE(user_id, id)` · partial index `(next_email_at) WHERE next_email_at IS NOT NULL` | Reminders that students make. With `is_all_day` only a day was chosen, and `starts_at` is 9 AM on it. The rule works like the one of an own event. The latest time after `done_until` that has come is due. `next_email_at` is worked out ahead, so that a job finds what is due without reading every rule |
| `reminder_emails` | PK `(user_id, local_date, slot)`, `slot` text NOT NULL DEFAULT `'morning'`, `created_at` · index `(created_at)` | One row per email, saved before it goes out: the one of a morning, or one about the student's own reminders, whose `slot` is its time. Nothing points at a row, so it has no `id` |

### Flashcards & Quizzes, v3.2 (6)
| Table | Key Columns & Constraints | Notes |
| :--- | :--- | :--- |
| `flashcard_decks` | `id` uuid PK, `user_id` FK (cascade), `name`, timestamps · `UNIQUE(user_id, lower(name))`, `UNIQUE(user_id, id)` | The name is stored in one Unicode form (NFC), as in `tags` |
| `flashcards` | `id` uuid PK, `user_id` FK (cascade), `deck_id` (composite FK cascade), `front_md`, `back_md`, timestamps · `UNIQUE(user_id, id)` · index `(user_id, deck_id, created_at, id)` | Markdown, as in `notes` |
| `quizzes` | `id` uuid PK, `user_id` FK (cascade), `deck_id` (nullable FK→`flashcard_decks`, **patch `SET NULL (deck_id)`**), `title`, timestamps · `UNIQUE(user_id, id)` | `deck_id` says where it came from. A quiz can be written without a deck |
| `quiz_questions` | `id` uuid PK, `user_id` FK (cascade), `quiz_id` (composite FK cascade), `flashcard_id` (nullable FK→`flashcards`, **patch `SET NULL (flashcard_id)`**), `kind` (`choice`\|`self_check`), `question_md`, `options` jsonb (`CHECK` a list), `position`, timestamps · `UNIQUE(user_id, id)` | `options` is a list of `{ textMd, isCorrect }`. The only option of `self_check` is its answer |
| `quiz_attempts` | `id` uuid PK, `user_id` FK (cascade), `quiz_id` (composite FK cascade), `started_at`, `finished_at`, `question_count`, `correct_count` (`CHECK` 0 to `question_count`) · `UNIQUE(user_id, id)` · partial unique `(user_id, quiz_id) WHERE finished_at IS NULL` | `CHECK ((finished_at IS NULL) = (correct_count IS NULL))`. One open attempt per quiz |
| `quiz_attempt_responses` | PK `(user_id, attempt_id, position)`, `attempt_id` (composite FK cascade), `question_id` (nullable FK→`quiz_questions`, **patch `SET NULL (question_id)`**), copy of the question (`kind`, `question_md`, `options`), `chosen` smallint[], `is_correct`, `answered_at` | `CHECK (num_nonnulls(chosen, is_correct, answered_at) IN (0, 3))`. `chosen` has places in the copied `options`, from 0. The page of an attempt never gets `isCorrect` before the answer |

---

## Companion SQL Checklist (Custom Migrations)
Built in `0001_rls_and_scoped_set_null.sql`, `0004_rate_limit_rls.sql` for `rate_limit`, `0008_v3_0_rls.sql` and `0010_reminders_rls.sql` for the tables of v3.0, `0014_note_folders_rls_and_set_null.sql` for `note_folders`, and `0018_flashcards_rls_and_set_null.sql` for the tables of v3.2. A new table needs its own.
1. Enable RLS on all 25 `public` tables (`ALTER TABLE <tbl> ENABLE ROW LEVEL SECURITY;`) with 0 policies.
2. Patch 8 nullable composite FKs to `ON DELETE SET NULL (<col>)`:
   - `tasks.source_event_id`
   - `focus_sessions.task_id`
   - `journal_entries.task_id`
   - `journal_entries.focus_session_id`
   - `notes.folder_id`
   - `quizzes.deck_id`
   - `quiz_questions.flashcard_id`
   - `quiz_attempt_responses.question_id`

## CI Verification Checks (Docker Postgres)
1. **Cross-Tenant:** User A referencing User B's parent fails with `23503`; User B cannot read/mutate User A's rows.
2. **Cascades & `SET NULL`:** Deleting a user cascades with 0 orphans; deleting a linked event/task nulls only the pointer column.
3. **`.ics` & Hide Rule:** Same-source re-upload updates untouched tasks, preserves edited tasks, doesn't resurrect soft-deleted events; hide rule holds.
4. **Concurrency:** 8 parallel `journal_entries` inserts produce 1..8 with 0 duplicate-key errors.
5. **Focus Invariants:** `CHECK` constraints reject invalid status/phase/pause states; resume math and 12h abandonment preserve completed phase time, and the time before a pause.
6. **RLS:** `pg_tables` shows `rowsecurity = true` on all `public` tables; `pg_policies` has 0 rows.

---

## Version 3 Schema Plan

Checked on 2026-12-30 against the tables above and the plans up to v4. The SQL of 3.1, 3.2 and the parts of v4 that touch it was run once against a local copy and rolled back, with the deletes described here. **3.0 is migrated, and so are the Focus columns (`0012`), the folders of notes (`0013`, `0014`), `deleted_at` for Undo (`0015`) and tasks from repeating events (`0016`) of 3.1, and the tables of 3.2 (`0017`, `0018`).** Each got its migration when it was built. *Trade-off:* a mistake in them shows up later, but the live database gets no tables that nothing uses, and a plan is cheaper to change than a table with data in it.

Every new table follows the invariants at the top: `user_id`, composite foreign keys, RLS without policies. The ones named "clears the link" need the hand-written `ON DELETE SET NULL (<column>)`.

### 3.0: why the tables look like this

| Decision | Why | Trade-off |
| :--- | :--- | :--- |
| One unique index for changed dates replaces the plain index on the same columns | It keeps two tabs from changing the same date twice, and still finds the dates of a series | Swapping it locks the table for a moment during the migration |
| Deleting one date is a row with `deleted_at`, not an entry in `exdates` | It works the same for imported series: a re-upload overwrites `exdates` but leaves deleted rows alone | A row per deleted date |
| Do Blocks are a table, not two columns on `tasks` | A task can have several | One more query in the week view |
| A block lasts at most 24 hours | The blocks of a week are then all found by their start, in O(log n + blocks shown) | A longer one has to be split |
| The unsubscribe token is a column, not a signature made from the user's id | A new app secret doesn't break the links in old emails | One more value that must stay on the server |
| `reminder_emails` has no `sent_at` | The row only has to stop a second email. A failed one is in the log | The table can't say whether an email arrived |

Filters, priority on the card, week and day views, assignments as tasks, renaming a calendar and moving all late tasks need no change.

### 3.1: Focus released, Notes and Journal built (+1 table)

✅ marks what has its migration: Focus in `0012`, folders in `0013` and `0014`, Undo in `0015`, tasks from repeating events in `0016`.

| Change | For | Details |
| :--- | :--- | :--- |
| ✅ `note_folders`: `id`, `user_id`, `name`, unique `(user_id, lower(name))` | Flat folders | As `tags` |
| ✅ `notes`: `folder_id`, `pinned_at` | Folders, pinning | Deleting a folder clears the link. `archived_at` exists |
| ✅ `notes`, `journal_entries`: `deleted_at` | Undo | Every query must leave these rows out, the limit counts them, and `MAX(entry_number)` must include them, or Undo could bring back a number that is taken |
| ✅ `focus_sessions`: `planned_long_break_minutes` (5 to 60), `completed_work_phases` (default 0) | Long breaks | NULL means no long break, so old and running sessions keep their rules |
| ✅ `focus_sessions`: `last_active_at` | Flowtime | NULL for the other modes |
| ✅ `focus_sessions`: index `(user_id, started_at, id)` | History | `id` settles two sessions with the same start when paging |
| ✅ `user_profiles`: default work, break and long break minutes | Preferences | Same ranges as in a session |
| ✅ `tasks`: `source_occurrence_key` text `NOT NULL DEFAULT ''`, in the unique index with `source_event_id` | Tasks from repeating events | `source_event_id` always names the series, never a changed date, so changing that date later doesn't lose the task. The only exception is a changed date whose series is not in the file: it names itself until the series comes back. `withLinkedTasks` keeps both columns right when events change. `''` and not NULL, because NULLs count as different. No `CHECK` that ties the two together: deleting the event clears only the link, so the check would refuse the delete |

### 3.2: built (+6 tables)

The tables are described above. They have their migration in `0017` and `0018`.

- **All answers of an attempt are created when it starts,** empty, with a copy of each question. Saving one locks the attempt and then looks whether the question has an answer, so a second press can't change the first. This also covers a question that is edited or deleted halfway, which the first plan didn't: it saved the copy with the answer, and by then the question could be gone. *Trade-off:* rows for questions that are never answered.
- **A question remembers its card.** Version 4 can then turn a missed question into a card to review. Old quizzes couldn't be linked afterwards, so the column has to be there from the start. *Trade-off:* 3.2 itself hardly uses it.
- **One open attempt per quiz,** by a partial unique index `WHERE finished_at IS NULL`, so two tabs go on with the same one. *Trade-off:* starting over means finishing or deleting the open one.
- **Options are JSON in the question,** because they are always read with it. *Trade-off:* the server has to check them, the database can't.
- **An answer names places in the copied options,** not ids as first planned. The copy never changes, so a place is enough, and the browser gets nothing that could hint at the right one. *Trade-off:* the numbers mean nothing without the copy beside them.
- **The answer of a `self_check` question is its only option,** so it needs no column of its own. *Trade-off:* code has to look at `kind` before it reads `options`.
- **The names of decks are unique,** as those of folders and tags. Quizzes may share a title, because a second one is often made from the same deck. *Trade-off:* "Chapter 1" of two courses needs two names.
- **Every link has an index,** also those that are cleared. Without one, deleting a deck of 500 cards would read all questions 500 times. *Trade-off:* saving is a little slower, and the indexes take space.
- **Limits per student:** 100 decks, 5,000 cards, 500 cards per deck, 200 quizzes, 50 questions per quiz, 6 options per question, 20 attempts per quiz and **200 attempts in total**, the oldest deleted first. Without the total, 200 quizzes with 20 attempts would allow 200,000 copied questions. At about 1 KB each that is 200 MB of the 500 MB that everyone shares. *Trade-off:* old results disappear.
- **Each side of a card, question and option has at most 1,000 characters.** Six options and a question of that length in 50 questions of 200 attempts are 70 million characters at most, and the questions of 200 quizzes as many again. That is about 140 MB for one student who fills everything, and more with letters outside of English. Usual texts are far below, and Postgres packs long ones. *Trade-off:* a long answer has to be split into two cards, which is easier to learn anyway.

### Later versions

- **v4 (+4 tables + sync columns):** `card_srs_states` (one row per student and card) and `card_review_logs` point at `flashcards`, so cards don't change. `weekly_reviews` reads tasks, `journal_entries` (without deleted ones) and `task_do_blocks`, which gets `rolled_from_block_id` then: clears the link. Adding it now would be a column that nothing fills. `calendar_sync_runs` and the address of a feed go with the `ics_subscription` kind that `calendar_sources` already allows.
- **No version yet:** `storage_objects` and `task_attachments`, for files on tasks, and `blocked_sites`, for the browser extension. See "Later" in `scope_release_plan.md`.
- **Cut on 2026-12-30:** `task_dependencies`, for "blocked by" links between tasks. `calendar_reminders` became `reminder_emails` for the morning email, and `reminders` for those that students make, which belong to no event.

| Version | New tables | Total |
| :--- | :--- | :--- |
| Today, with 3.0, 3.1 and 3.2 | 10 | 25 |
| 4 | 4 | 29 |
