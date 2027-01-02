import { readdirSync, readFileSync } from "node:fs";
import type { Locator, Page } from "@playwright/test";

import { chooseNew, expect, test, typedIn } from "./test";

/**
 * A form sends what was in it when the student pressed Save, and then closes. On a slow connection
 * there is time to type more, which would be lost without a word. So every form is sent here while
 * the server's answer is held back, and none of its fields may take a change until then.
 */

type Form = {
  /** The file with its `<form>`. A new one fails the first test until it is listed here. */
  file: string;
  name?: string;
  path: string;
  sql?: string;
  open: (page: Page) => Promise<void>;
  button: string;
  /** Where the form is, if `open` leaves the page at `path`. */
  staysAt?: RegExp;
  /** For a form in a dialog: why it is left out of the last test, which opens it again while it saves. */
  notAgain?: string;
  /** What is saved, if that isn't the whole form. */
  part?: (form: Locator) => Locator;
};

const press = (name: string | RegExp) => (page: Page) => page.getByRole("button", { name }).first().click();
const CALENDAR = `INSERT INTO calendar_sources (user_id, name, kind, color_token) VALUES ($1, 'Canvas', 'ics_upload', 'info')`;
const DECK = `INSERT INTO flashcard_decks (user_id, name) VALUES ($1, 'Biology')`;
const TASK = `INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V')`;

const FORMS: Form[] = [
  {
    file: "app/(app)/tasks/task-form.tsx",
    path: "/tasks",
    async open(page) {
      await press("New task")(page);
      await page.getByLabel("Title", { exact: true }).fill("Essay");
      await expect(page.getByRole("textbox", { name: "Description" })).toBeEditable();
    },
    button: "Add task",
  },
  {
    file: "app/(app)/tasks/task-form.tsx",
    name: "new tag",
    path: "/tasks",
    async open(page) {
      await press("New task")(page);
      await press(/^Color/)(page);
      await page.getByLabel("New tag").fill("Math");
    },
    button: "Add tag",
    part: (form) => form.getByRole("group", { name: "Tags" }),
  },
  {
    file: "app/(app)/tasks/plan-dialog.tsx",
    path: "/tasks",
    sql: TASK,
    async open(page) {
      await page.getByRole("link", { name: "Essay" }).filter({ visible: true }).click();
      await press("Plan time")(page);
    },
    notAgain: "the task has to load first, and that waits for the save",
    button: "Plan time",
  },
  {
    file: "app/(app)/calendar/event-form.tsx",
    path: "/calendar",
    async open(page) {
      await chooseNew(page, "Event");
      await page.getByLabel("Title", { exact: true }).fill("Lecture");
    },
    button: "Add event",
  },
  {
    file: "app/(app)/calendar/edit-calendar-dialog.tsx",
    path: "/calendar",
    sql: CALENDAR,
    open: press("Edit Canvas"),
    button: "Save",
  },
  {
    file: "app/(app)/reminders/reminder-form.tsx",
    path: "/reminders",
    async open(page) {
      await press("New reminder")(page);
      await page.getByLabel("Remind me to").fill("Call home");
    },
    button: "Add reminder",
  },
  {
    file: "app/(app)/notes/folder-dialog.tsx",
    path: "/notes",
    async open(page) {
      await press("New folder")(page);
      await page.getByLabel("Name", { exact: true }).fill("Biology");
    },
    button: "Add folder",
  },
  {
    file: "app/(app)/flashcards/name-dialog.tsx",
    path: "/flashcards",
    async open(page) {
      await press("New deck")(page);
      await page.getByLabel("Name", { exact: true }).fill("Chemistry");
    },
    button: "Add deck",
  },
  {
    file: "app/(app)/flashcards/[deckId]/card-dialog.tsx",
    path: "/flashcards",
    sql: DECK,
    async open(page) {
      if (page.url().endsWith("/flashcards")) await page.getByRole("link", { name: /^Biology/ }).click();
      await press("New card")(page);
      await page.getByRole("textbox", { name: "Front" }).fill("Mitochondria");
      await page.getByRole("textbox", { name: "Back" }).fill("Make ATP");
    },
    staysAt: /\/flashcards\/.+/,
    button: "Add card",
  },
  {
    file: "app/(app)/flashcards/quizzes/new-quiz-dialog.tsx",
    path: "/flashcards/quizzes",
    async open(page) {
      await press("New quiz")(page);
      await page.getByLabel("Title", { exact: true }).fill("Midterm");
    },
    button: "Add quiz",
  },
  {
    file: "app/(app)/flashcards/quizzes/[quizId]/question-dialog.tsx",
    path: "/flashcards/quizzes",
    sql: `INSERT INTO quizzes (user_id, title) VALUES ($1, 'Midterm')`,
    async open(page) {
      if (page.url().endsWith("/quizzes")) await page.getByRole("link", { name: /^Midterm/ }).click();
      await press("New question")(page);
      await page.getByRole("textbox", { name: "Question" }).fill("Is 2 prime?");
      await page.getByRole("textbox", { name: "Option 1" }).fill("Yes");
      await page.getByRole("textbox", { name: "Option 2" }).fill("No");
      await page.getByRole("checkbox", { name: "Option 1 is correct" }).click();
    },
    staysAt: /\/flashcards\/quizzes\/.+/,
    button: "Add question",
  },
  {
    file: "app/(app)/flashcards/quizzes/[quizId]/attempts/[attemptId]/question-card.tsx",
    path: "/flashcards/quizzes",
    sql: `WITH quiz AS (INSERT INTO quizzes (user_id, title) VALUES ($1, 'Midterm') RETURNING id)
      INSERT INTO quiz_questions (user_id, quiz_id, kind, question_md, position, options)
      SELECT $1, id, 'choice', 'Is 2 prime?', 'V', '[{"textMd": "Yes", "isCorrect": true}, {"textMd": "No", "isCorrect": false}]' FROM quiz`,
    async open(page) {
      await page.getByRole("link", { name: /^Midterm/ }).click();
      await press("Start quiz")(page);
      await page.getByRole("radio", { name: "Yes" }).click();
    },
    button: "Check answer",
  },
  {
    file: "app/(app)/settings/tags/edit-tag-dialog.tsx",
    path: "/settings/tags",
    sql: `INSERT INTO tags (user_id, name, color_token) VALUES ($1, 'Math', 'info')`,
    async open(page) {
      await press("Edit Math")(page);
      await press(/^Color/)(page);
    },
    button: "Save",
  },
  {
    file: "app/(app)/settings/profile/profile-form.tsx",
    path: "/settings/profile",
    open: (page) => page.getByLabel("First name").fill("Grace"),
    button: "Save",
  },
  {
    file: "app/(app)/settings/preferences/focus-lengths-form.tsx",
    path: "/settings/preferences",
    open: async () => {},
    button: "Save",
  },
  {
    file: "app/(app)/focus/end-session-dialog.tsx",
    path: "/focus",
    sql: `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at)
          VALUES ($1, 'pomodoro', 'running', 'work', now())`,
    open: press("End session"),
    button: "End session",
    notAgain: "there is one session, and its dialog still waits for the same save",
  },
];

/** Forms in a dialog that closes itself once it is saved. */
const inDialog = ({ file, part }: Form) =>
  !part && /FormDialog|task-form|event-form|reminder-form/.test(file + readFileSync(file, "utf8"));

/** Forms that may stay open for changes, and why nothing is lost. */
const EXCEPTIONS: Record<string, string> = {
  "app/(app)/calendar/upload-form.tsx": "nothing is typed, and the next step shows which events were read",
  "app/(app)/calendar/upload-checklist.tsx": "nothing is typed",
  "app/(app)/focus/start-form.tsx": "nothing is typed but the lengths, and the timer shows them",
  "app/(app)/settings/account/sign-out-all-button.tsx": "no fields",
  "app/turn-off-email/turn-off-form.tsx": "no fields",
  "components/editor/create-button.tsx": "no fields",
  "components/shell/sign-out-button.tsx": "no fields",
  "components/rich-text/link-dialog.tsx": "sends nothing",
  "app/login/password-form.tsx": "leads to another page",
  "app/sign-up/sign-up-form.tsx": "leads to another page",
  "app/welcome/welcome-form.tsx": "leads to another page",
  "app/forgot-password/forgot-password-form.tsx": "the message names the address it was sent to",
  "app/reset-password/reset-password-form.tsx": "leads to another page",
};

test("every form is on the list", () => {
  const files = ["app", "components"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`),
  );
  const forms = files.filter((file) => file.endsWith(".tsx") && /<form\b/.test(readFileSync(file, "utf8")));
  const listed = new Set([...FORMS.map(({ file }) => file), ...Object.keys(EXCEPTIONS)]);
  expect(forms.sort()).toEqual([...listed].sort());
});

/** The names of the fields that a student could still change. */
const openFields = (form: Locator) =>
  form.evaluate((element) =>
    [...element.querySelectorAll<HTMLInputElement>("input, textarea, [role=combobox], [role=checkbox], [contenteditable=true]")]
      // Radix keeps a hidden copy of its fields for forms without JavaScript.
      .filter((field) => field.ariaHidden !== "true" && field.checkVisibility())
      .filter((field) => !field.matches(":disabled, [aria-disabled=true]") && !field.readOnly)
      .map((field) => field.ariaLabel ?? field.labels?.[0]?.textContent ?? field.tagName),
  );

for (const { file, name, path, sql, open, button, part = (form: Locator) => form } of FORMS) {
  test(`${file.split("/").at(-1)}${name ? ` (${name})` : ""} takes no change while it saves`, async ({
    userPage: page,
    user,
    pool,
  }) => {
    if (sql) await pool.query(sql, [user.id]);
    await page.goto(path);
    await open(page);
    const submit = page.getByRole("button", { name: button, exact: true });
    const form = part(page.locator("form").filter({ has: submit }));
    // Or the check below could pass because it finds no fields at all.
    expect(await openFields(form)).not.toEqual([]);

    const answer = Promise.withResolvers<void>();
    await page.route("**", async (route) => {
      if (route.request().method() === "POST") await answer.promise;
      await route.continue();
    });
    const sent = page.waitForRequest((request) => request.method() === "POST");
    await form.getByRole("button", { name: button, exact: true }).click();
    await sent;
    await expect.poll(() => openFields(form)).toEqual([]);
    answer.resolve();
  });
}

for (const { file, path, sql, open, button, staysAt = new RegExp(`${path}$`) } of FORMS.filter((form) => inDialog(form) && !form.notAgain)) {
  test(`${file.split("/").at(-1)} stays open when it was opened again before the first save ended`, async ({
    userPage: page,
    user,
    pool,
  }) => {
    if (sql) await pool.query(sql, [user.id]);
    await page.goto(path);
    await open(page);
    const answer = Promise.withResolvers<void>();
    await page.route("**", async (route) => {
      if (route.request().method() === "POST") await answer.promise;
      await route.continue();
    });
    const dialog = page.getByRole("dialog");
    const sent = page.waitForRequest((request) => request.method() === "POST");
    await dialog.getByRole("button", { name: button, exact: true }).click();
    await sent;

    await dialog.getByRole("button", { name: "Close" }).click();
    const discard = page.getByRole("button", { name: "Discard" });
    await expect(discard.or(page.locator("body:not(:has([role=dialog]))")).first()).toBeVisible();
    if (await discard.isVisible()) await discard.click();
    await expect(dialog).toHaveCount(0);

    await open(page);
    const field = dialog.getByRole("textbox").first();
    await field.fill("Typed later");
    answer.resolve();
    // The message comes at the moment in which the form would close.
    await expect(page.locator("[data-sonner-toast]").first()).toBeVisible();
    await expect.poll(() => typedIn(field)).toBe("Typed later");
    await expect(page).toHaveURL(staysAt);
  });
}
