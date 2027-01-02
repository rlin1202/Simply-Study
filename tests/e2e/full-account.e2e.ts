import { LIMITS } from "@/lib/flashcards/limits";
import { MAX_SERIES } from "@/lib/ics/limits";
import { MAX_PER_USER, type Limited } from "@/lib/storage-limits";
import { MAX_BODY_LENGTH } from "@/lib/text/schema";

import { expect, test } from "./test";

/**
 * Opens every page that lists something as a student who has as much of everything as the limits
 * allow. A page that works through all of it on the server holds up every other student meanwhile.
 *
 * `$2` is the limit. A new limit needs a line here, or the types don't match.
 */
const FILL: Record<Limited, string> = {
  tasks: `INSERT INTO tasks (user_id, title, position, status, due_date)
    SELECT $1, 'Task ' || n, 'V' || n || 'V', CASE n % 3 WHEN 0 THEN 'done' ELSE 'todo' END, current_date + n % 60 - 30
    FROM generate_series(1, $2::int) n`,
  tags: `INSERT INTO tags (user_id, name, color_token) SELECT $1, 'Tag ' || n, 'info' FROM generate_series(1, $2::int) n`,
  "note folders": `INSERT INTO note_folders (user_id, name) SELECT $1, 'Folder ' || n FROM generate_series(1, $2::int) n`,
  // All in one folder, which makes its page the longest. The texts are as long as they can be.
  notes: `INSERT INTO notes (user_id, title, excerpt, body_md, folder_id)
    SELECT $1, 'Note ' || n, 'A line', left(repeat('Words of a long note. ', 10000), ${MAX_BODY_LENGTH}), (SELECT id FROM note_folders WHERE user_id = $1 AND name = 'Folder 1') FROM generate_series(1, $2::int) n`,
  "journal entries": `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md)
    SELECT $1, n, current_date - n, 'A line' FROM generate_series(1, $2::int) n`,
  calendars: `INSERT INTO calendar_sources (user_id, name, kind, color_token)
    SELECT $1, 'Calendar ' || n, CASE n WHEN 1 THEN 'native' ELSE 'ics_upload' END, 'info' FROM generate_series(1, $2::int) n`,
  events: `INSERT INTO calendar_events (user_id, calendar_source_id, title, is_all_day, starts_at, ends_at, timezone, rrule)
    SELECT $1, id, 'Event ' || n, false, '2025-01-01T14:00Z', '2025-01-01T15:00Z', 'America/New_York', 'FREQ=DAILY'
    FROM calendar_sources, generate_series(1, $2::int) n WHERE user_id = $1 AND kind = 'native'`,
  "planned times": `INSERT INTO task_do_blocks (user_id, task_id, starts_at, ends_at)
    SELECT $1, (SELECT id FROM tasks WHERE user_id = $1 LIMIT 1), now() + n * interval '5 minutes', now() + (n + 3) * interval '5 minutes'
    FROM generate_series(1, $2::int) n`,
  reminders: `INSERT INTO reminders (user_id, title, starts_at, timezone, rrule)
    SELECT $1, 'Reminder ' || n, '2025-01-01T14:00Z', 'America/New_York', 'FREQ=DAILY' FROM generate_series(1, $2::int) n`,
  // Most of them in this week, which the history shows, and all with one task.
  "focus sessions": `INSERT INTO focus_sessions (user_id, task_id, mode, status, started_at, ended_at, actual_work_seconds, stopping_point_note)
    SELECT $1, (SELECT id FROM tasks WHERE user_id = $1 LIMIT 1), 'pomodoro', 'completed', now() - n * interval '20 seconds', now(), 1500, 'Page ' || n
    FROM generate_series(1, $2::int) n`,
  decks: `INSERT INTO flashcard_decks (user_id, name) SELECT $1, 'Deck ' || n FROM generate_series(1, $2::int) n`,
  // Full decks, with texts as long as they can be.
  flashcards: `INSERT INTO flashcards (user_id, deck_id, front_md, back_md)
    SELECT $1, (SELECT id FROM flashcard_decks WHERE user_id = $1 AND name = 'Deck ' || (n - 1) / ${LIMITS.cardsPerDeck} + 1), left(n || repeat(' **Words** of a question.', 100), ${LIMITS.side}), left(n || repeat(' *Words* of an answer.', 100), ${LIMITS.side})
    FROM generate_series(1, $2::int) n`,
  quizzes: `INSERT INTO quizzes (user_id, title, deck_id) SELECT $1, 'Quiz ' || n, (SELECT id FROM flashcard_decks WHERE user_id = $1 AND name = 'Deck 1') FROM generate_series(1, $2::int) n`,
};
/** Every imported file has its own limit, and all of them count for the page. */
const IMPORTED = `INSERT INTO calendar_events (user_id, calendar_source_id, ics_uid, title, is_all_day, starts_at, ends_at, timezone, rrule)
  SELECT $1, id, 'uid-' || n, 'Class ' || n, false, '2025-01-01T14:00Z', '2025-01-01T15:00Z', 'America/New_York', 'FREQ=DAILY'
  FROM calendar_sources, generate_series(1, $2::int) n WHERE user_id = $1 AND kind = 'ics_upload'`;

/** Every quiz has all the questions and options it can have. */
const QUESTIONS = `INSERT INTO quiz_questions (user_id, quiz_id, kind, question_md, position, options)
  SELECT $1, id, 'choice', left(n || repeat(' **Words** of a question.', 100), ${LIMITS.side}), 'V' || n || 'V',
    (SELECT jsonb_agg(jsonb_build_object('textMd', left(o || repeat(' Words of an option.', 100), ${LIMITS.side}), 'isCorrect', o = 1)) FROM generate_series(1, ${LIMITS.maxOptions}) o)
  FROM quizzes, generate_series(1, ${LIMITS.questionsPerQuiz}) n WHERE user_id = $1`;

const ATTEMPTS = `WITH attempt AS (
    INSERT INTO quiz_attempts (user_id, quiz_id, question_count, finished_at, correct_count)
    SELECT $1, id, ${LIMITS.questionsPerQuiz}, now(), 0
    FROM (SELECT id FROM quizzes WHERE user_id = $1 ORDER BY title = 'Quiz 1' DESC LIMIT ${LIMITS.attempts / LIMITS.attemptsPerQuiz}) quiz,
         generate_series(1, ${LIMITS.attemptsPerQuiz})
    RETURNING id, quiz_id
  )
  INSERT INTO quiz_attempt_responses (user_id, attempt_id, position, kind, question_md, options)
  SELECT $1, attempt.id, row_number() OVER (PARTITION BY attempt.id) - 1, kind, question_md, options FROM attempt JOIN quiz_questions USING (quiz_id)`;

/** Every task is for another date of one series, so that one series has as many as there can be. */
const FROM_DATES = `UPDATE tasks SET due_date = NULL, due_at = at, source_event_id = series,
    source_occurrence_key = to_char(at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM (SELECT id AS series FROM calendar_events WHERE user_id = $1 AND ics_uid = 'uid-1') event,
    (SELECT id AS task, (timestamp '2025-01-01 09:00' + row_number() OVER () * interval '1 day') AT TIME ZONE 'America/New_York' AS at
     FROM tasks WHERE user_id = $1) dates
  WHERE id = task`;

/** What a word in capitals stands for in an address. */
const IDS: Record<string, string> = {
  FOLDER: `SELECT id FROM note_folders WHERE user_id = $1 AND name = 'Folder 1'`,
  DECK: `SELECT id FROM flashcard_decks WHERE user_id = $1 AND name = 'Deck 1'`,
  QUIZ: `SELECT id FROM quizzes WHERE user_id = $1 AND title = 'Quiz 1'`,
  RESULT: `SELECT id FROM quiz_attempts WHERE user_id = $1 AND quiz_id = (SELECT id FROM quizzes WHERE user_id = $1 AND title = 'Quiz 1')`,
};
const PAGES = ["/", "/tasks", "/calendar", "/calendar?view=week", "/reminders", "/notes", "/notes?view=archived", "/notes?folder=FOLDER", "/api/notes/search?q=missing", "/api/notes/search?q=%C3%BCbung+note", "/journal", "/focus", "/focus/history", "/settings/tags", "/flashcards", "/flashcards/DECK", "/flashcards/DECK/study", "/flashcards/quizzes", "/flashcards/quizzes/QUIZ", "/flashcards/quizzes/QUIZ/attempts/RESULT"];
/** Far above what a page needs, even on a busy test computer. The bugs this is for took 10 to 99 seconds. */
const MAX_MS = 5_000;

test("no page takes long for a student with a full account", async ({ userPage: page, user, pool }) => {
  test.setTimeout(120_000);
  for (const [kind, sql] of Object.entries(FILL)) await pool.query(sql, [user.id, MAX_PER_USER[kind as Limited]]);
  await pool.query(IMPORTED, [user.id, MAX_SERIES]);
  await pool.query(FROM_DATES, [user.id]);
  await pool.query(QUESTIONS, [user.id]);
  await pool.query(ATTEMPTS, [user.id]);

  let pages = PAGES;
  for (const [name, sql] of Object.entries(IDS)) {
    const { rows } = await pool.query(sql, [user.id]);
    pages = pages.map((path) => path.replace(name, rows[0].id));
  }

  const slow: string[] = [];
  for (const path of pages) {
    const startedAt = performance.now();
    // Without the browser, because only the server's work holds up other students.
    const response = await page.request.get(path, { timeout: 60_000, maxRedirects: 0 });
    const ms = Math.round(performance.now() - startedAt);
    expect(response.status(), path).toBe(200);
    if (ms > MAX_MS) slow.push(`${path} took ${ms} ms`);
  }
  expect(slow).toEqual([]);
});
