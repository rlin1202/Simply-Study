import { readdirSync, readFileSync } from "node:fs";
import type { Page } from "@playwright/test";

import { chooseNew, expect, test, typedIn } from "./test";

/**
 * On a phone, Back is the usual way to close something. It left the page, and what was typed in the
 * form was gone without a question. So every form in a `FormDialog` is tried here.
 */

type Form = {
  /** The file with its `<FormDialog>`. A new one fails the first test until it is listed here. */
  file: string;
  name: string;
  path: string;
  /** What the form needs besides a task. */
  sql?: string;
  open: (page: Page) => Promise<void>;
  /** The field to type in, and the button that saves. */
  field: string;
  text: string;
  save: string;
  /** Saving opens another page, which is one more step. */
  leadsOn?: boolean;
};

const DECK = `WITH deck AS (INSERT INTO flashcard_decks (user_id, name) VALUES ($1, 'Biology') RETURNING id)
  INSERT INTO flashcards (user_id, deck_id, front_md, back_md) SELECT $1, id, 'Mitochondria', 'Make ATP' FROM deck`;
const TASK = `INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V')`;

const FORMS: Form[] = [
  {
    file: "app/(app)/calendar/event-dialog.tsx",
    name: "New event",
    path: "/calendar",
    open: (page) => chooseNew(page, "Event"),
    field: "Title",
    text: "Study group",
    save: "Add event",
  },
  {
    file: "app/(app)/reminders/reminder-dialog.tsx",
    name: "New reminder",
    path: "/reminders",
    open: (page) => page.getByRole("button", { name: "New reminder" }).first().click(),
    field: "Remind me to",
    text: "Call home",
    save: "Add reminder",
  },
  {
    file: "app/(app)/tasks/task-dialog.tsx",
    name: "New task",
    path: "/tasks",
    open: (page) => page.getByRole("button", { name: "New task" }).first().click(),
    field: "Title",
    text: "Lab report",
    save: "Add task",
  },
  {
    file: "app/(app)/tasks/plan-dialog.tsx",
    name: "Plan time",
    path: "/tasks",
    async open(page) {
      await page.getByRole("link", { name: "Essay" }).filter({ visible: true }).click();
      await page.getByRole("button", { name: "Plan time" }).click();
    },
    field: "Start time",
    text: "11:15 PM",
    save: "Plan time",
  },
  {
    file: "app/(app)/settings/tags/edit-tag-dialog.tsx",
    name: "Edit tag",
    path: "/settings/tags",
    sql: `INSERT INTO tags (user_id, name, color_token) VALUES ($1, 'Math', 'info')`,
    open: (page) => page.getByRole("button", { name: "Edit Math" }).click(),
    field: "Name",
    text: "Algebra",
    save: "Save",
  },
  {
    file: "app/(app)/calendar/edit-calendar-dialog.tsx",
    name: "Edit calendar",
    path: "/calendar",
    sql: `INSERT INTO calendar_sources (user_id, name, kind, color_token) VALUES ($1, 'Canvas', 'ics_upload', 'info')`,
    open: (page) => page.getByRole("button", { name: "Edit Canvas" }).click(),
    field: "Name",
    text: "Fall classes",
    save: "Save",
  },
  {
    file: "app/(app)/notes/folder-dialog.tsx",
    name: "Rename folder",
    path: "/notes",
    sql: `INSERT INTO note_folders (user_id, name) VALUES ($1, 'Biology')`,
    async open(page) {
      // As below, not with a click.
      await page.goto((await page.getByRole("link", { name: "Biology" }).getAttribute("href"))!);
      await page.getByRole("button", { name: "Rename Biology" }).click();
    },
    field: "Name",
    text: "Botany",
    save: "Save",
  },
  {
    file: "app/(app)/flashcards/name-dialog.tsx",
    name: "New deck",
    path: "/flashcards",
    async open(page) {
      await page.getByRole("button", { name: "New deck" }).first().click();
    },
    field: "Name",
    text: "Biology",
    save: "Add deck",
    leadsOn: true,
  },
  {
    file: "app/(app)/flashcards/name-dialog.tsx",
    name: "Rename deck",
    path: "/flashcards",
    sql: DECK,
    async open(page) {
      // As below, not with a click.
      await page.goto((await page.getByRole("link", { name: /^Biology/ }).getAttribute("href"))!);
      await page.getByRole("button", { name: "Rename Biology" }).click();
    },
    field: "Name",
    text: "Botany",
    save: "Save",
  },
  {
    file: "app/(app)/flashcards/[deckId]/card-dialog.tsx",
    name: "Edit card",
    path: "/flashcards",
    sql: DECK,
    async open(page) {
      await page.goto((await page.getByRole("link", { name: /^Biology/ }).getAttribute("href"))!);
      await page.getByRole("button", { name: "Edit Mitochondria" }).click();
      await expect(page.getByRole("textbox", { name: "Front" })).toBeEditable();
    },
    field: "Front",
    text: "Ribosomes",
    save: "Save",
  },
  {
    file: "app/(app)/flashcards/quizzes/new-quiz-dialog.tsx",
    name: "New quiz",
    path: "/flashcards/quizzes",
    open: (page) => page.getByRole("button", { name: "New quiz" }).click(),
    field: "Title",
    text: "Midterm",
    save: "Add quiz",
    leadsOn: true,
  },
  {
    file: "app/(app)/flashcards/quizzes/[quizId]/question-dialog.tsx",
    name: "Edit question",
    path: "/flashcards/quizzes",
    sql: `WITH quiz AS (INSERT INTO quizzes (user_id, title) VALUES ($1, 'Midterm') RETURNING id)
      INSERT INTO quiz_questions (user_id, quiz_id, kind, question_md, position, options)
      SELECT $1, id, 'self_check', 'Osmosis', 'V', '[{"textMd": "Water", "isCorrect": true}]' FROM quiz`,
    async open(page) {
      await page.goto((await page.getByRole("link", { name: /^Midterm/ }).getAttribute("href"))!);
      await page.getByRole("button", { name: "Edit Osmosis" }).click();
      await expect(page.getByRole("textbox", { name: "Question" })).toBeEditable();
    },
    field: "Question",
    text: "Diffusion",
    save: "Save",
  },
  {
    file: "components/rich-text/link-dialog.tsx",
    name: "Add link",
    path: "/journal",
    sql: `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md) VALUES ($1, 1, '2030-01-15', 'Hello')`,
    async open(page) {
      // Not with a click: before React has started, the browser would load the page itself, too late.
      await page.goto((await page.getByRole("link", { name: /Entry #1/ }).getAttribute("href"))!);
      await page.getByRole("button", { name: "Link", exact: true }).click();
    },
    field: "Address",
    text: "wikipedia.org",
    save: "Save link",
  },
];

/** These lose something other than typed text, or nothing. Their tests are further down. */
const OTHERS = [
  "app/(app)/calendar/upload-dialog.tsx",
  "app/(app)/focus/end-session-dialog.tsx",
  // Only buttons, see note-folders.e2e.ts.
  "app/(app)/notes/move-dialog.tsx",
];

test("every form in a dialog is on the list", () => {
  const files = ["app", "components"]
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`),
    )
    .filter((file) => file.endsWith(".tsx") && readFileSync(file, "utf8").includes("<FormDialog"));
  expect(files.sort()).toEqual([...new Set(FORMS.map(({ file }) => file)), ...OTHERS].sort());
});

test("no form is in a dialog without this protection", () => {
  const files = ["app", "components"]
    .flatMap((folder) =>
      readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`),
    )
    .filter((file) => file.endsWith(".tsx"))
    .filter((file) => {
      const text = readFileSync(file, "utf8");
      return text.includes("<DialogContent") && /<(form|Input|Textarea)\b/.test(text);
    });
  expect(files).toEqual([]);
});

/**
 * Two quick presses, the second before the browser has done the first, as on a busy phone. Fails if
 * the page before this one starts to load.
 */
async function pressBackTwice(page: Page) {
  let isLeaving = false;
  const leave = () => (isLeaving = true);
  await page.exposeFunction("leaving", leave);
  const currentStep = () =>
    page.evaluate(() => (window as unknown as { navigation: { currentEntry: { index: number } } }).navigation.currentEntry.index);
  const before = await currentStep();
  await page.evaluate(() => {
    window.addEventListener("beforeunload", () => (window as unknown as { leaving(): void }).leaving());
    history.back();
    history.back();
  });
  // Neither press got lost.
  await expect.poll(currentStep).toBe(before - 2);
  expect(isLeaving).toBe(false);
}

const question = (page: Page) => page.getByRole("alertdialog", { name: "Discard your changes?" });

for (const { name, path, sql, open, field, text, save, leadsOn = false } of FORMS) {
  test.describe(name, { tag: "@phone" }, () => {
    test.beforeEach(async ({ userPage: page, user, pool }) => {
      await pool.query(TASK, [user.id]);
      if (sql) await pool.query(sql, [user.id]);
      await page.goto("/notes");
      await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
      await page.goto(path);
      await open(page);
    });
    const form = (page: Page) => page.getByRole("dialog", { name });
    const input = (page: Page) => form(page).getByLabel(field, { exact: true });

    test("Back asks before it drops what was typed", async ({ userPage: page }) => {
      const address = page.url();
      await input(page).fill(text);
      await page.goBack();
      await expect(question(page)).toBeVisible();

      // Back closes what is on top, however often it is pressed.
      await page.goBack();
      await expect(question(page)).toBeHidden();
      await expect.poll(() => typedIn(input(page))).toBe(text);
      await page.goBack();
      await question(page).getByRole("button", { name: "Keep editing" }).click();
      await expect.poll(() => typedIn(input(page))).toBe(text);
      expect(page.url()).toBe(address);

      await page.goBack();
      await question(page).getByRole("button", { name: "Discard" }).click();
      await expect(form(page)).toBeHidden();
      expect(page.url()).toBe(address);
    });

    test("two quick presses of Back keep what was typed", async ({ userPage: page }) => {
      await input(page).fill(text);
      await pressBackTwice(page);
      await expect.poll(() => typedIn(input(page))).toBe(text);
    });

    test("Back closes an untouched form, and the next one leaves", async ({ userPage: page }) => {
      const address = page.url();
      await expect(input(page)).toBeVisible();
      await page.goBack();
      await expect(form(page)).toBeHidden();
      expect(page.url()).toBe(address);
      await page.goBack();
      await expect(page).not.toHaveURL(address);
    });

    test("saving leaves no extra step behind", async ({ userPage: page }) => {
      const address = page.url();
      await input(page).fill(text);
      // The form has three steps, and the one that is added below takes the place of the first.
      const steps = (await page.evaluate(() => history.length)) - 2;
      await form(page).getByRole("button", { name: save, exact: true }).click();
      await expect(form(page)).toBeHidden();
      if (leadsOn) await expect(page).not.toHaveURL(address);
      // The steps are taken away a moment after the form. Until then this only looks: a step that is
      // added while the browser is on its way back would change where it ends up.
      await expect.poll(() => page.evaluate(() => "formStep" in (history.state ?? {}))).toBe(false);
      const length = await page.evaluate(() => {
        history.pushState(null, "");
        return history.length;
      });
      expect(length).toBe(leadsOn ? steps + 1 : steps);
    });

    test("a reload asks first", async ({ userPage: page }) => {
      await input(page).fill(text);
      // Chromium hears of a new `beforeunload` listener a moment later, and a reload before that asks
      // nothing. A person never is that fast: they have seen the letters first.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => setTimeout(done))));
      const asked = page.waitForEvent("dialog");
      const reload = page.reload({ timeout: 5_000 }).catch(() => null);
      const dialog = await asked;
      expect(dialog.type()).toBe("beforeunload");
      await dialog.dismiss();
      await reload;
      await expect.poll(() => typedIn(input(page))).toBe(text);
    });
  });
}

const ICS = Buffer.from(
  ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", "UID:essay", "SUMMARY:Essay"]
    .concat("DTSTART;VALUE=DATE:20300115", "END:VEVENT", "END:VCALENDAR", "")
    .join("\r\n"),
);

test("Back asks before it drops a chosen calendar file", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar");
  const openImport = page.getByRole("button", { name: "Import", exact: true });
  await openImport.click();
  const form = page.getByRole("dialog");
  // Nothing to lose yet.
  await expect(form).toHaveAccessibleName("Import a calendar");
  await page.goBack();
  await expect(form).toBeHidden();
  await expect(openImport).toBeFocused();
  await expect(page).toHaveURL("/calendar");

  await openImport.click();
  await page.getByLabel("Choose a file").setInputFiles({ name: "fall.ics", mimeType: "text/calendar", buffer: ICS });
  await page.getByRole("button", { name: "Preview events" }).click();
  await page.getByLabel("Calendar name").fill("Fall classes");
  await page.goBack();
  const discard = page.getByRole("alertdialog", { name: "Discard this import?" });
  await discard.getByRole("button", { name: "Keep choosing" }).click();
  await expect(page.getByLabel("Calendar name")).toHaveValue("Fall classes");

  // While it is being saved, Back can't stop it any more, so the dialog stays until it is known.
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route("/calendar", async (route) => {
    if (route.request().method() === "POST") await held;
    await route.continue();
  });
  await page.getByRole("button", { name: "Import 1 event" }).click();
  await page.goBack();
  await page.goBack();
  await expect(discard).toBeHidden();
  await expect(form).toBeVisible();
  answer();
  await expect(form).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit Fall classes" })).toBeVisible();
  await expect(page).toHaveURL("/calendar");
});

test("two quick presses of Back don't interrupt an import", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await page.goto("/notes");
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Choose a file").setInputFiles({ name: "fall.ics", mimeType: "text/calendar", buffer: ICS });
  await page.getByRole("button", { name: "Preview events" }).click();
  // The server is busy with it until the transaction ends.
  const other = await pool.connect();
  try {
    await other.query("BEGIN");
    await other.query("SELECT 1 FROM \"user\" WHERE id = $1 FOR UPDATE", [user.id]);
    const sent = page.waitForRequest((request) => request.method() === "POST");
    await page.getByRole("button", { name: "Import 1 event" }).click();
    await sent;
    await pressBackTwice(page);
  } finally {
    await other.query("ROLLBACK");
    other.release();
  }
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page.getByRole("button", { name: "Edit fall" })).toBeVisible();
  await expect(page).toHaveURL("/calendar");
});

test("an import whose answer got lost can be sent again without a second calendar", async ({ userPage: page }) => {
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Choose a file").setInputFiles({ name: "fall.ics", mimeType: "text/calendar", buffer: ICS });
  await page.getByRole("button", { name: "Preview events" }).click();
  const send = page.getByRole("button", { name: "Import 1 event" });
  await page.route("/calendar", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    // The server gets it and saves, but the answer never arrives.
    await route.fetch();
    await route.abort();
  });
  await send.click();
  await expect(page.getByRole("alert").filter({ hasText: "may already be saved" })).toBeVisible();
  await expect(send).toBeFocused();
  await page.unroute("/calendar");
  await send.click();
  await expect(page.getByText("Your earlier try had already saved this calendar")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit fall" })).toHaveCount(1);
});

test("Back keeps the notes for the end of a session", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at)
     VALUES ($1, 'pomodoro', 'running', 'work', now())`,
    [user.id],
  );
  await page.goto("/focus");
  const end = page.getByRole("button", { name: "End session" });
  await end.click();
  await page.getByLabel("Where I stopped").fill("Question 4b");
  await page.goBack();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(page).toHaveURL("/focus");
  await expect(end).toBeFocused();
  await end.click();
  await expect(page.getByLabel("Where I stopped")).toHaveValue("Question 4b");
});

// The month is a popover, and on a short screen a dialog over the form.
for (const height of [800, 600]) {
  test(`Back closes the date picker before the form on a screen of ${height}px`, async ({ userPage: page }) => {
    await page.setViewportSize({ width: 390, height });
    await page.goto("/tasks");
    await page.getByRole("button", { name: "New task" }).first().click();
    const form = page.getByRole("dialog", { name: "New task" });
    await form.getByRole("button", { name: /^Due date/ }).click();
    const month = page.getByRole("grid");
    await expect(month.locator(":focus")).toBeVisible();
    await page.goBack();
    await expect(month).toBeHidden();
    await expect(form.getByRole("button", { name: /^Due date/ })).toBeFocused();
    await page.goBack();
    await expect(form).toBeHidden();
    await expect(page).toHaveURL("/tasks");
  });
}

test("an event saved in another month opens that month, and Back returns", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  await chooseNew(page, "Event");
  const form = page.getByRole("dialog", { name: "New event" });
  await form.getByLabel("Title", { exact: true }).fill("Exam");
  await form.getByRole("button", { name: /^Day|^Starts|^Date/ }).first().click();
  await page.getByRole("button", { name: /next month/i }).click();
  await page.getByRole("button", { name: /February 12/ }).click();
  await form.getByRole("button", { name: "Add event" }).click();
  await expect(form).toBeHidden();
  await expect(page).toHaveURL(/date=2030-02-12/);
  await expect(page.getByRole("region", { name: "Tuesday, February 12" }).getByText("Exam")).toBeVisible();
  await expect(page.locator('[data-day="2030-02-12"]')).toBeFocused();
  await page.goBack();
  await expect(page).toHaveURL(/date=2030-01-15/);
});

test("saving on another day shows that day without loading the page again", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  let loads = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest()) loads++;
  });
  for (const day of [16, 17, 17]) {
    await chooseNew(page, "Event");
    const form = page.getByRole("dialog", { name: "New event" });
    await form.getByLabel("Title", { exact: true }).fill(`Lab ${day}`);
    await form.getByRole("button", { name: /^Day|^Starts|^Date/ }).first().click();
    await page.getByRole("button", { name: new RegExp(`January ${day}`) }).click();
    await form.getByRole("button", { name: "Add event" }).click();
    await expect(form).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`date=2030-01-${day}`));
    await expect(page.locator(`[data-day="2030-01-${day}"]`)).toBeFocused();
    await expect(page.getByRole("heading", { name: `Lab ${day}` }).first()).toBeVisible();
  }
  // A day opens with what the page knows, which is where an old copy of it would show.
  await page.locator('[data-day="2030-01-16"]').click();
  await expect(page.getByRole("heading", { name: "Lab 16" })).toBeVisible();
  expect(loads).toBe(0);
});

test("a day chosen right after a save opens on a slow connection", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `WITH source AS (
       INSERT INTO calendar_sources (user_id, name, kind, color_token)
       VALUES ($1, 'Mine', 'native', 'info') RETURNING id
     )
     INSERT INTO calendar_events (user_id, calendar_source_id, title, is_all_day, start_date, end_date)
     SELECT $1, id, 'Lab', true, '2030-01-22', '2030-01-23' FROM source`,
    [user.id],
  );
  // If Next.js hears that the form's step goes away, it asks for the page again, and a day chosen
  // meanwhile stays closed or loads everything anew.
  await page.route(/_rsc=/, async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 300));
    await route.continue();
  });
  await page.goto("/calendar?date=2030-01-15");
  let loads = 0;
  page.on("request", (request) => {
    if (request.isNavigationRequest()) loads++;
  });
  await page.locator('[data-day="2030-01-22"]').click();
  await page.getByRole("button", { name: "Edit Lab" }).click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Title").fill("Exam");
  await form.getByRole("button", { name: "Save" }).click();
  await expect(form).toBeHidden();
  await page.locator('[data-day="2030-01-24"]').click();
  await expect(page.getByRole("region", { name: "Thursday, January 24" })).toBeVisible();
  expect(loads).toBe(0);
});
