import type { Page } from "@playwright/test";

import { expect, test } from "./test";

const remove = (name: string | RegExp) => async (page: Page) => {
  await page.getByRole("button", { name }).first().click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
};

/** What ends by opening another page. A student who has gone somewhere else by then must stay there. */
const ACTIONS: { name: string; sql: string; path: (id: string) => string; press: (page: Page) => Promise<void> }[] = [
  {
    name: "a deck is being deleted",
    sql: `INSERT INTO flashcard_decks (user_id, name) VALUES ($1, 'Biology') RETURNING id`,
    path: (id) => `/flashcards/${id}`,
    press: remove("Delete Biology"),
  },
  {
    name: "a quiz is starting",
    sql: `WITH quiz AS (INSERT INTO quizzes (user_id, title) VALUES ($1, 'Midterm') RETURNING id)
      INSERT INTO quiz_questions (user_id, quiz_id, kind, question_md, position, options)
      SELECT $1, id, 'self_check', 'Osmosis', 'V', '[{"textMd": "Water", "isCorrect": true}]' FROM quiz RETURNING quiz_id AS id`,
    path: (id) => `/flashcards/quizzes/${id}`,
    press: (page) => page.getByRole("button", { name: "Start quiz" }).click(),
  },
  {
    name: "a folder is being deleted",
    sql: `INSERT INTO note_folders (user_id, name) VALUES ($1, 'Biology') RETURNING id`,
    path: (id) => `/notes?folder=${id}`,
    press: remove(/^Delete/),
  },
];

for (const { name, sql, path, press } of ACTIONS) {
  test(`a click on another page counts while ${name}`, async ({ userPage: page, user, pool }) => {
    const { rows } = await pool.query(sql, [user.id]);
    await page.goto(path(rows[0].id));
    const { promise: mayAnswer, resolve: answer } = Promise.withResolvers<void>();
    await page.route("**/*", async (route) => {
      if (route.request().method() === "POST") await mayAnswer;
      await route.continue();
    });
    const posts = page.waitForRequest((request) => request.method() === "POST");
    await press(page);
    const post = await posts;
    await page.getByRole("link", { name: "Calendar" }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/calendar/);
    answer();
    await (await post.response())?.finished();
    await expect(page.getByRole("heading", { level: 1, name: "Calendar" })).toBeVisible();
    // Opening one more page shows that nothing else is on its way.
    await page.getByRole("link", { name: "Settings" }).filter({ visible: true }).first().click();
    await expect(page).toHaveURL(/\/settings/);
  });
}
