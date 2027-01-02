import { readdirSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { Pool } from "pg";

import { coveredFocus, cutOffText, missingIds, outsideWindow } from "./screen-checks";
import { chooseNew, expect, expectNoSidewaysScroll, test } from "./test";

/**
 * Opens every screen with a full account at six sizes and looks for the layout and keyboard
 * problems that axe can't see. A new page fails the first test until it is listed here.
 */

/** The phone project has a touch screen, which makes buttons and fields larger. */
const PHONE_SIZES = [
  { width: 320, height: 640 },
  // A Galaxy S23 with the bars of its browser, and the size of most Android phones.
  { width: 360, height: 660 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
];
const DESKTOP_SIZES = [
  { width: 1024, height: 768 },
  { width: 1280, height: 800 },
];

type Ids = { note: string; folder: string; entry: string; deck: string; quiz: string; attempt: string };
type Screen = {
  /** The folder of its page in `app/`, without route groups. */
  route: string;
  name?: string;
  path?: (ids: Ids) => string;
  signedOut?: boolean;
  /** What has to happen before the check: SQL for this user, then steps on the page. */
  sql?: string;
  open?: (page: Page) => Promise<void>;
};

const SESSION = (phase: string, minutesAgo: number) =>
  `INSERT INTO focus_sessions (user_id, task_id, mode, status, current_phase, phase_started_at)
   SELECT $1, id, 'pomodoro', 'running', '${phase}', now() - interval '${minutesAgo} minutes'
   FROM tasks WHERE user_id = $1 AND archived_at IS NULL ORDER BY length(title) DESC LIMIT 1`;
const WEEK_OF_SESSIONS = `INSERT INTO focus_sessions (user_id, task_id, mode, status, started_at, ended_at, actual_work_seconds, stopping_point_note, next_action_note)
  SELECT $1, t.id, 'custom', 'completed', now() - n * interval '1 minute', now(), n * 9000, repeat('Page 112, collisions. ', 8), 'Redo example 4.3 without looking'
  FROM generate_series(1, 4) n
  LEFT JOIN (SELECT id FROM tasks WHERE user_id = $1 ORDER BY length(title) DESC LIMIT 1) t ON n < 3`;
/** Without it, their messages would cover something on every other page for a minute. */
const REMINDERS_DUE = `UPDATE reminders SET done_until = now() - interval '1 day' WHERE user_id = $1`;
const showWeek = (page: Page) =>
  page.getByRole("button", { name: "This week" }).filter({ visible: true }).first().click();

const SCREENS: Screen[] = [
  { route: "/", sql: REMINDERS_DUE },
  {
    route: "/",
    name: "new date",
    async open(page) {
      await page.getByRole("button", { name: /^New date/ }).filter({ visible: true }).first().click();
      await page.getByRole("menuitem", { name: "Choose a day…" }).click();
      await page.getByRole("dialog").waitFor();
    },
  },
  { route: "/tasks" },
  {
    route: "/tasks",
    name: "task form",
    async open(page) {
      await page.getByRole("button", { name: "New task" }).first().click();
      await page.getByRole("button", { name: /Due date/ }).click();
      await page.keyboard.press("Enter");
      await page.getByLabel("Time (optional)").waitFor();
    },
  },
  {
    route: "/tasks",
    name: "task form with a formatted description",
    sql: `UPDATE tasks SET description_md = E'# Sources\\n- [ ] Ask the library\\n- [x] Read chapter 7\\n\\nhttps://example.org/a-very-long-address' WHERE user_id = $1`,
    async open(page) {
      await page.getByRole("link", { name: /Read chapter 7/ }).filter({ visible: true }).first().click();
      await page.getByRole("button", { name: "Edit" }).click();
      await page.getByRole("textbox", { name: "Description" }).and(page.locator("[contenteditable=true]")).click();
    },
  },
  {
    route: "/tasks",
    name: "filter",
    sql: `UPDATE tasks SET priority = 'medium' WHERE user_id = $1`,
    async open(page) {
      await page.getByRole("button", { name: "Filter" }).click();
      await page.getByRole("checkbox", { name: "Medium" }).click();
      await page.getByText(/^Showing/).waitFor();
    },
  },
  {
    route: "/tasks",
    name: "time columns",
    async open(page) {
      await page.getByRole("button", { name: "New task" }).first().click();
      await page.getByRole("button", { name: /Due date/ }).click();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Choose a time" }).click();
      await page.getByRole("listbox", { name: "Hour" }).waitFor();
    },
  },
  {
    route: "/tasks",
    name: "task view",
    sql: `WITH task AS (
            UPDATE tasks SET priority = 'high', description_md = repeat(E'A line of text.\n\n', 12)
            WHERE user_id = $1 RETURNING id
          )
          INSERT INTO task_subtasks (user_id, task_id, title, position)
          SELECT $1, id, 'Read chapter 7 and write down three questions', 'V' FROM task`,
    async open(page) {
      await page.getByRole("link", { name: /^Read chapter 7/ }).filter({ visible: true }).click();
      await page.getByRole("dialog").getByRole("checkbox").waitFor();
    },
  },
  {
    route: "/tasks",
    name: "tag color picker",
    async open(page) {
      await page.getByRole("button", { name: "New task" }).first().click();
      await page.getByRole("button", { name: /^Color/ }).click();
      // It is shown beside the hex code, on one line.
      await page.getByLabel("New tag").fill("Introduction to Psychology");
      await page.getByRole("slider", { name: "Hue" }).waitFor();
    },
  },
  { route: "/tasks/archived" },
  { route: "/calendar", path: () => "/calendar?date=2030-01-15" },
  { route: "/calendar", name: "week", path: () => "/calendar?date=2030-01-15&view=week" },
  { route: "/calendar", name: "day", path: () => "/calendar?date=2030-01-15&view=day" },
  {
    route: "/calendar",
    name: "a date of a repeating event with a task",
    path: () => "/calendar?date=2030-01-15",
    sql: `WITH series AS (UPDATE calendar_events SET rrule = 'FREQ=WEEKLY' WHERE user_id = $1 RETURNING id, title)
          INSERT INTO tasks (user_id, title, position, due_date, source_event_id, source_occurrence_key)
          SELECT $1, title, 'V' || row_number() OVER () || 'V', '2030-01-20', id, '2030-01-15' FROM series`,
    async open(page) {
      await page.getByRole("link", { name: /^In your tasks: / }).first().waitFor();
    },
  },
  {
    route: "/calendar",
    name: "event form",
    path: () => "/calendar?date=2030-01-15",
    async open(page) {
      await chooseNew(page, "Event");
      await page.getByRole("button", { name: "Choose the start time" }).click();
      await page.getByRole("listbox", { name: "Hour" }).waitFor();
    },
  },
  {
    route: "/calendar",
    name: "new menu",
    path: () => "/calendar?date=2030-01-15",
    async open(page) {
      await page.getByRole("button", { name: "New", exact: true }).click();
      await page.getByRole("menuitem", { name: "Task" }).waitFor();
    },
  },
  {
    route: "/calendar",
    name: "repeating event form",
    path: () => "/calendar?date=2030-01-31",
    async open(page) {
      await chooseNew(page, "Event");
      await page.getByRole("combobox", { name: "Repeats" }).click();
      await page.getByRole("option", { name: "Every week" }).click();
      await page.getByRole("button", { name: /^Last day/ }).waitFor();
    },
  },
  {
    route: "/calendar",
    name: "imported calendar form",
    path: () => "/calendar?date=2030-01-15",
    async open(page) {
      await page.getByRole("button", { name: "Edit Canvas" }).click();
      await page.getByRole("combobox", { name: "Color" }).waitFor();
    },
  },
  {
    route: "/calendar",
    name: "planned time form",
    path: () => "/calendar?date=2030-01-15",
    async open(page) {
      await page.getByRole("button", { name: /^Change planned time/ }).first().click();
      await page.getByRole("combobox", { name: "How long" }).waitFor();
    },
  },
  { route: "/reminders", sql: REMINDERS_DUE },
  {
    route: "/reminders",
    name: "form",
    async open(page) {
      await page.getByRole("button", { name: "New reminder" }).click();
      await page.getByRole("combobox", { name: "Repeats" }).click();
      await page.getByRole("option", { name: "Every week" }).click();
      await page.getByRole("button", { name: "Choose a time" }).click();
      await page.getByRole("listbox", { name: "Hour" }).waitFor();
    },
  },
  { route: "/notes" },
  { route: "/notes", name: "folder", path: ({ folder }) => `/notes?folder=${folder}` },
  {
    route: "/notes",
    name: "new folder",
    async open(page) {
      await page.getByRole("button", { name: "New folder" }).click();
      await page.getByLabel("Name", { exact: true }).waitFor();
    },
  },
  {
    route: "/notes",
    name: "move a note",
    async open(page) {
      await page.getByRole("button", { name: /^Actions for/ }).first().click();
      await page.getByRole("menuitem", { name: "Move to folder" }).click();
      await page.getByRole("dialog").waitFor();
    },
  },
  {
    route: "/notes",
    name: "archived",
    path: () => "/notes?view=archived",
    sql: `UPDATE notes SET archived_at = now() WHERE user_id = $1`,
  },
  {
    route: "/notes",
    name: "search",
    path: () => "/notes?q=e",
    sql: `UPDATE notes SET archived_at = now() WHERE user_id = $1`,
    open: (page) => page.getByRole("region", { name: "Notes found" }).waitFor(),
  },
  {
    route: "/notes",
    name: "nothing found",
    path: () => "/notes?q=missing%20words",
    open: (page) => page.getByRole("heading", { name: "No notes found" }).waitFor(),
  },
  { route: "/notes/[noteId]", path: ({ note }) => `/notes/${note}` },
  {
    route: "/notes/[noteId]",
    name: "archived",
    path: ({ note }) => `/notes/${note}`,
    sql: `UPDATE notes SET archived_at = now() WHERE user_id = $1`,
  },
  { route: "/journal" },
  {
    route: "/journal",
    name: "a date without an entry",
    async open(page) {
      await page.getByLabel("Find a date").fill("2020-02-29");
      await page.getByText("No entry on Feb 29, 2020.").waitFor();
    },
  },
  { route: "/journal/[entryId]", path: ({ entry }) => `/journal/${entry}` },
  {
    route: "/journal/[entryId]",
    name: "about a session and a long task",
    path: ({ entry }) => `/journal/${entry}`,
    sql: `WITH session AS (
            INSERT INTO focus_sessions (user_id, mode, status, actual_work_seconds) VALUES ($1, 'custom', 'completed', 36000) RETURNING id
          )
          UPDATE journal_entries SET focus_session_id = (SELECT id FROM session),
            task_id = (SELECT id FROM tasks WHERE user_id = $1 ORDER BY length(title) DESC LIMIT 1)
          WHERE user_id = $1`,
  },
  { route: "/flashcards" },
  { route: "/flashcards/[deckId]", path: ({ deck }) => `/flashcards/${deck}` },
  {
    route: "/flashcards/[deckId]",
    name: "card form",
    path: ({ deck }) => `/flashcards/${deck}`,
    async open(page) {
      await page.getByRole("button", { name: /^Edit / }).first().click();
      await expect(page.getByRole("textbox", { name: "Front" })).toBeEditable();
    },
  },
  { route: "/flashcards/[deckId]/study", path: ({ deck }) => `/flashcards/${deck}/study` },
  {
    route: "/flashcards/[deckId]/study",
    name: "back of a card",
    path: ({ deck }) => `/flashcards/${deck}/study`,
    open: (page) => page.getByRole("button", { name: "Show the back" }).click(),
  },
  { route: "/flashcards/quizzes" },
  {
    route: "/flashcards/quizzes",
    name: "form",
    async open(page) {
      await page.getByRole("button", { name: "New quiz" }).click();
      await page.getByRole("combobox", { name: "Questions from" }).click();
      await page.getByRole("option").nth(1).click();
      await page.getByRole("combobox", { name: "Number of questions" }).waitFor();
    },
  },
  {
    route: "/flashcards/quizzes/[quizId]",
    path: ({ quiz }) => `/flashcards/quizzes/${quiz}`,
    open: (page) => page.getByRole("button", { name: "Show answers" }).click(),
  },
  {
    route: "/flashcards/quizzes/[quizId]",
    name: "question form",
    path: ({ quiz }) => `/flashcards/quizzes/${quiz}`,
    async open(page) {
      await page.getByRole("button", { name: /^Edit / }).first().click();
      await expect(page.getByRole("textbox", { name: "Question" })).toBeEditable();
    },
  },
  {
    route: "/flashcards/quizzes/[quizId]/attempts/[attemptId]",
    path: ({ quiz, attempt }) => `/flashcards/quizzes/${quiz}/attempts/${attempt}`,
  },
  {
    route: "/flashcards/quizzes/[quizId]/attempts/[attemptId]",
    name: "graded",
    path: ({ quiz, attempt }) => `/flashcards/quizzes/${quiz}/attempts/${attempt}`,
    async open(page) {
      // At the second size another question is open.
      await page.getByRole("radio").last().click();
      await page.getByRole("button", { name: "Check answer" }).click();
      await page.getByRole("button", { name: /^(Next question|See your result)$/ }).waitFor();
    },
  },
  {
    route: "/flashcards/quizzes/[quizId]/attempts/[attemptId]",
    name: "result",
    path: ({ quiz, attempt }) => `/flashcards/quizzes/${quiz}/attempts/${attempt}`,
    sql: `WITH answered AS (
            UPDATE quiz_attempt_responses SET chosen = ARRAY[position], is_correct = position = 0, answered_at = now()
            WHERE user_id = $1 AND position < 3
          )
          UPDATE quiz_attempts SET finished_at = now(), correct_count = 1 WHERE user_id = $1 AND finished_at IS NULL`,
  },
  { route: "/focus" },
  {
    route: "/focus",
    name: "task list",
    async open(page) {
      await page.getByRole("combobox", { name: /Task/ }).click();
      await page.getByRole("listbox").waitFor();
    },
  },
  {
    route: "/focus",
    name: "long task chosen",
    async open(page) {
      await page.getByRole("combobox", { name: /Task/ }).click();
      await page.getByRole("option", { name: /^Read chapter 7/ }).click();
      await page.getByRole("combobox", { name: /Task/ }).filter({ hasText: "Read chapter 7" }).waitFor();
    },
  },
  { route: "/focus", name: "working", sql: SESSION("work", 1) },
  {
    route: "/focus",
    name: "long break",
    sql: `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at, paused_at, planned_long_break_minutes, completed_work_phases)
          VALUES ($1, 'pomodoro', 'paused', 'break', now(), now(), 20, 4)`,
  },
  {
    route: "/focus",
    name: "break",
    sql: SESSION("break", 1),
    async open(page) {
      // Large screens show the week without a button.
      if (page.viewportSize()!.width < 1024) await showWeek(page);
    },
  },
  {
    route: "/focus",
    name: "flowtime",
    open: async (page) => page.getByRole("button", { name: "Flowtime" }).click(),
  },
  {
    route: "/focus",
    name: "flowtime, away for an hour",
    sql: `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at, last_active_at, planned_work_minutes, planned_break_minutes)
          VALUES ($1, 'flowtime', 'running', 'work', now() - interval '2 hours', now() - interval '1 hour', NULL, NULL)`,
    async open(page) {
      await page.getByRole("button", { name: "End session" }).click();
      await page.getByRole("radio").first().waitFor();
    },
  },
  { route: "/focus/history" },
  {
    route: "/focus/history",
    name: "a week with sessions",
    sql: WEEK_OF_SESSIONS,
  },
  {
    route: "/focus/history",
    name: "delete",
    sql: WEEK_OF_SESSIONS,
    async open(page) {
      await page.getByRole("button", { name: /^Delete session/ }).first().click();
      await page.getByRole("alertdialog").waitFor();
    },
  },
  { route: "/settings/profile" },
  { route: "/settings/preferences" },
  { route: "/settings/tags" },
  {
    route: "/settings/tags",
    name: "color picker",
    async open(page) {
      await page.getByRole("button", { name: "Edit Introduction to Psychology" }).click();
      await page.getByRole("button", { name: /^Color/ }).click();
      await page.getByRole("slider", { name: "Hue" }).waitFor();
    },
  },
  { route: "/settings/account" },
  { route: "/welcome", sql: `UPDATE "user" SET username = NULL WHERE id = $1` },
  { route: "/landing", path: () => "/", signedOut: true },
  { route: "/login", signedOut: true },
  { route: "/sign-up", signedOut: true },
  { route: "/forgot-password", signedOut: true },
  { route: "/turn-off-email", path: () => "/turn-off-email?token=a", signedOut: true },
  { route: "/reset-password", path: () => "/reset-password?token=a", signedOut: true },
];

/** Pages that only send the visitor on. */
const REDIRECTS = ["/settings"];

const TITLES = [
  "Prepare presentation on thermodynamics",
  "Email Professor Whittaker about the extension",
  "Read chapter 7 and write down three questions for Thursday's seminar",
  "Finish lab report",
  "Buy notebook",
  "Statistics worksheet",
  "Revise vocabulary",
  "Group meeting notes",
];
const TAGS = ["Introduction to Psychology", "Math"];

/** Every kind of thing a student can make, with long and short names. */
async function fillAccount(pool: Pool, userId: string): Promise<Ids> {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, due_date, archived_at)
     SELECT $1, title, 'V' || n, CASE n % 4 WHEN 0 THEN 'in_progress' ELSE 'todo' END,
            (now() AT TIME ZONE 'America/New_York')::date + n::int - 4,
            CASE WHEN copy = 2 THEN now() END
     FROM unnest($2::text[]) WITH ORDINALITY AS t (title, n), generate_series(1, 2) copy`,
    [userId, TITLES],
  );
  await pool.query(
    `WITH new_tags AS (
       INSERT INTO tags (user_id, name, color_token)
       SELECT $1, name, 'info' FROM unnest($2::text[]) name RETURNING id
     )
     INSERT INTO task_tags (user_id, task_id, tag_id)
     SELECT $1, tasks.id, new_tags.id FROM tasks, new_tags WHERE tasks.user_id = $1`,
    [userId, TAGS],
  );
  await pool.query(
    `WITH source AS (
       INSERT INTO calendar_sources (user_id, name, kind, color_token)
       VALUES ($1, 'Canvas', 'ics_upload', 'info') RETURNING id
     )
     INSERT INTO calendar_events (user_id, calendar_source_id, title, is_all_day, start_date, end_date)
     SELECT $1, source.id, title, true, '2030-01-15', '2030-01-16'
     FROM source, unnest($2::text[]) title`,
    [userId, TITLES],
  );
  await pool.query(
    `INSERT INTO task_do_blocks (user_id, task_id, starts_at, ends_at)
     SELECT user_id, id, '2030-01-15T10:00Z', '2030-01-15T11:00Z' FROM tasks WHERE user_id = $1`,
    [userId],
  );
  // Two are over, two come once, and the rest repeat.
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, rrule, done_until)
     SELECT $1, title, date_trunc('minute', now()) + (n - 2.5) * interval '5 hours', 'America/New_York',
            CASE WHEN n > 4 THEN 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR' END, now()
     FROM unnest($2::text[]) WITH ORDINALITY AS t (title, n)`,
    [userId, TITLES],
  );
  const folders = await pool.query(
    `INSERT INTO note_folders (user_id, name) SELECT $1, name FROM unnest($2::text[]) name RETURNING id`,
    [userId, TAGS],
  );
  const notes = await pool.query(
    `INSERT INTO notes (user_id, title, body_md, excerpt, content_version, folder_id, pinned_at)
     SELECT $1, title, repeat(E'A line of text.\n', 60), 'A line of text.', 2, $3, CASE n WHEN 3 THEN now() END
     FROM unnest($2::text[]) WITH ORDINALITY AS t (title, n) RETURNING id`,
    [userId, TITLES, folders.rows[0].id],
  );
  const entries = await pool.query(
    `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version)
     SELECT $1, n, '2030-01-15', repeat(E'A line of text.\n', 60), 2
     FROM generate_series(1, 8) n RETURNING id`,
    [userId],
  );
  const decks = await pool.query(
    `INSERT INTO flashcard_decks (user_id, name) SELECT $1, name FROM unnest($2::text[]) name RETURNING id`,
    [userId, TITLES],
  );
  await pool.query(
    `INSERT INTO flashcards (user_id, deck_id, front_md, back_md)
     SELECT $1, $2, title, repeat(E'A line of text.\n\n', 3) || '- ' || title FROM unnest($3::text[]) title`,
    [userId, decks.rows[0].id, TITLES],
  );
  const quizzes = await pool.query(
    `INSERT INTO quizzes (user_id, deck_id, title) SELECT $1, $2, title FROM unnest($3::text[]) title RETURNING id`,
    [userId, decks.rows[1].id, TITLES],
  );
  await pool.query(
    `INSERT INTO quiz_questions (user_id, quiz_id, kind, question_md, position, options)
     SELECT $1, $2, CASE n WHEN 3 THEN 'self_check' ELSE 'choice' END, title, 'V' || n,
            (SELECT jsonb_agg(jsonb_build_object('textMd', answer, 'isCorrect', answer = title)) FROM unnest($3::text[]) answer WHERE n <> 3 OR answer = title)
     FROM unnest($3::text[]) WITH ORDINALITY AS t (title, n)`,
    [userId, quizzes.rows[0].id, TITLES.slice(0, 6)],
  );
  const attempts = await pool.query(
    `INSERT INTO quiz_attempts (user_id, quiz_id, question_count) VALUES ($1, $2, 6) RETURNING id`,
    [userId, quizzes.rows[0].id],
  );
  // Older results, for the lists. Without answers, because no test opens them.
  await pool.query(
    `INSERT INTO quiz_attempts (user_id, quiz_id, question_count, finished_at, correct_count)
     SELECT $1, $2, 50, now() - n * interval '1 day', 50 - n FROM generate_series(0, 6) n`,
    [userId, quizzes.rows[0].id],
  );
  await pool.query(
    `INSERT INTO quiz_attempt_responses (user_id, attempt_id, position, kind, question_md, options)
     SELECT $1, $2, n - 1, 'choice', title,
            (SELECT jsonb_agg(jsonb_build_object('textMd', answer, 'isCorrect', answer = title)) FROM unnest($3::text[]) answer)
     FROM unnest($3::text[]) WITH ORDINALITY AS t (title, n)`,
    [userId, attempts.rows[0].id, TITLES.slice(0, 6)],
  );
  return { attempt: attempts.rows[0].id, quiz: quizzes.rows[0].id, note: notes.rows[0].id, folder: folders.rows[0].id, entry: entries.rows[0].id, deck: decks.rows[0].id };
}

test("every page is on the list", () => {
  const routes = readdirSync("app", { recursive: true, encoding: "utf8" })
    .filter((file) => file.endsWith("page.tsx"))
    .map((file) => {
      const folders = file.split("/").slice(0, -1);
      return "/" + folders.filter((folder) => !folder.startsWith("(")).join("/");
    });
  const listed = new Set([...SCREENS.map(({ route }) => route), ...REDIRECTS]);
  expect(routes.sort()).toEqual([...listed].sort());
});

for (const { route, name, path = () => route, signedOut, sql, open } of SCREENS) {
  test(`${route}${name ? ` (${name})` : ""} fits every size and shows the focus`, { tag: "@phone" }, async ({
    page,
    userPage,
    user,
    pool,
    isMobile,
  }) => {
    const ids = await fillAccount(pool, user.id);
    if (signedOut) await page.context().clearCookies();
    if (sql) await pool.query(sql, [user.id]);
    await userPage.emulateMedia({ reducedMotion: "reduce" });

    const problems: string[] = [];
    for (const size of isMobile ? PHONE_SIZES : DESKTOP_SIZES) {
      await page.setViewportSize(size);
      await page.goto(path(ids));
      // Pages stream in, and every one of them has loaded once nothing says "busy".
      await expect(page.getByRole("heading").filter({ visible: true }).first()).toBeVisible();
      await expect(page.locator("[data-slot=skeleton]").filter({ visible: true })).toHaveCount(0);
      expect(new URL(page.url()).pathname).toBe(new URL(path(ids), page.url()).pathname);
      await open?.(page);

      await expectNoSidewaysScroll(page);
      const found = [
        ...(await cutOffText(page, [...TITLES, ...TAGS, "A line of text."])),
        ...(await outsideWindow(page)),
        ...(await missingIds(page)),
        ...(await coveredFocus(page)),
      ];
      problems.push(...found.map((problem) => `${size.width}x${size.height}: ${problem}`));
    }
    expect(problems).toEqual([]);
  });
}
