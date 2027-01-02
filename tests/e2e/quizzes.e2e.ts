import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const DECK = `WITH deck AS (INSERT INTO flashcard_decks (user_id, name) VALUES ($1, 'Capitals') RETURNING id)
  INSERT INTO flashcards (user_id, deck_id, front_md, back_md)
  SELECT $1, id, front, back FROM deck, (VALUES ('France', 'Paris'), ('Spain', 'Madrid'), ('Italy', 'Rome'), ('Japan', 'Tokyo'), ('Peru', 'Lima')) AS card (front, back)
  RETURNING deck_id`;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const field = (page: Page, name: string) => page.getByRole("dialog").getByRole("textbox", { name });
const questions = (page: Page) => page.getByRole("region", { name: /^\d+ questions?$/ }).getByRole("list").first().locator("> li");
/** Every Server Action of the page fails, as without a connection. */
const cutOff = (page: Page) =>
  page.route("**/flashcards/**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));

test("make a quiz from a deck, and change its questions", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id]);
  await page.goto(`/flashcards/${rows[0].deck_id}`);
  await button(page, "Make a quiz").click();
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Capitals");
  await expectAccessible(page);
  await button(page, "Add quiz").click();
  await expect(page).toHaveURL(/\/flashcards\/quizzes\/.+/);
  await expect(page).toHaveTitle("Capitals | Simply Study");
  await expect(questions(page)).toHaveCount(5);
  const first = questions(page).first();
  await expect(first).toContainText("4 options");
  await expect(first).not.toContainText("(correct)");
  await button(page, "Show answers").click();
  await expect(first).toContainText("(correct)");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, "New question").click();
  await field(page, "Question").fill("Which are in Europe?");
  await field(page, "Option 1").fill("Paris");
  await field(page, "Option 2").fill("Rome");
  await button(page, "Add option").press("Enter");
  await expect(field(page, "Option 3")).toBeFocused();
  await page.keyboard.type("Lima");
  for (const n of [1, 2]) await page.getByRole("checkbox", { name: `Option ${n} is correct` }).click();
  await expectAccessible(page);
  await button(page, "Add question").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button(page, "New question")).toBeFocused();
  await expect(questions(page)).toHaveCount(6);
  await expect(questions(page).last()).toContainText(/Paris\(correct\).*Rome\(correct\).*Lima$/);

  const edit = button(page, "Edit Which are in Europe?");
  await edit.click();
  await page.getByRole("checkbox", { name: "Option 1 is correct" }).click();
  await page.getByRole("checkbox", { name: "Option 2 is correct" }).click();
  await button(page, "Save").click();
  await expect(page.getByText("Tick at least one option as correct")).toBeVisible();
  await page.getByRole("checkbox", { name: "Option 2 is correct" }).click();
  await button(page, "Save").click();
  await expect(questions(page).last()).toContainText(/Paris.*Rome\(correct\).*Lima/);
  await expect(edit).toBeFocused();

  await button(page, "Delete Which are in Europe?").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(questions(page)).toHaveCount(5);
  await button(page, "Delete Capitals").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL("/flashcards/quizzes");
  await expect(page.getByRole("heading", { name: "No quizzes yet" })).toBeVisible();
});

test("write a quiz without a deck", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(DECK, [user.id]);
  await page.goto("/flashcards");
  await page.getByRole("navigation", { name: "Flashcards" }).getByRole("link", { name: "Quizzes" }).click();
  await expect(page).toHaveTitle("Quizzes | Simply Study");
  await expect(page.getByRole("heading", { name: "No quizzes yet" })).toBeVisible();
  await expectAccessible(page);
  await button(page, "New quiz").click();
  await expectAccessible(page);
  await page.getByLabel("Title", { exact: true }).fill("Midterm");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "No questions yet" })).toBeVisible();
  await expectAccessible(page);

  await button(page, "New question").click();
  await button(page, "Check yourself").click();
  await field(page, "Question").fill("What is osmosis?");
  await field(page, "Answer").fill("Water through a membrane");
  await button(page, "Add question").click();
  await expect(questions(page)).toHaveText(/What is osmosis\?You check it yourself/);

  await page.getByRole("link", { name: "Back to All quizzes" }).click();
  await expect(page.getByRole("link", { name: /^Midterm.*1 question/ })).toBeVisible();
  await expectAccessible(page);
});

test("without a connection nothing changes, and a second try adds one quiz", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id]);
  await page.goto(`/flashcards/${rows[0].deck_id}`);
  await button(page, "Make a quiz").click();
  await page.route("**/flashcards/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    // The server gets it and saves, but the answer never arrives.
    await route.fetch();
    await route.abort();
  });
  await button(page, "Add quiz").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Check your connection");
  await page.unroute("**/flashcards/**");
  await button(page, "Add quiz").click();
  await expect(questions(page)).toHaveCount(5);
  expect((await pool.query("SELECT 1 FROM quizzes WHERE user_id = $1", [user.id])).rowCount).toBe(1);

  await cutOff(page);
  await questions(page).first().getByRole("button", { name: /^Delete/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(questions(page).first().getByRole("alert")).toContainText("Check your connection");
  await button(page, "Delete Capitals").click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "The quiz wasn't deleted" })).toBeVisible();
});

test("the address of a quiz that is gone says so", async ({ userPage: page }) => {
  for (const id of ["0d3b6b0e-9c5b-4c39-8f0e-3c1f6ad0a001", "not-an-id"]) {
    await page.goto(`/flashcards/quizzes/${id}`);
    await expect(page.getByRole("heading", { name: "This quiz isn't here" })).toBeVisible();
    await expect(page).toHaveTitle(/^Quiz not found/);
  }
});

/** One question of each kind: one right option, two of them, and one to check alone. */
const QUIZ = `WITH quiz AS (INSERT INTO quizzes (user_id, title) VALUES ($1, 'Midterm') RETURNING id)
  INSERT INTO quiz_questions (user_id, quiz_id, kind, question_md, position, options)
  SELECT $1, id, kind, question, position, options::jsonb FROM quiz, (VALUES
    ('choice', 'Capital of Peru?', 'V', '[{"textMd": "Lima", "isCorrect": true}, {"textMd": "Quito", "isCorrect": false}]'),
    ('choice', 'Which are prime?', 'W', '[{"textMd": "Two", "isCorrect": true}, {"textMd": "Four", "isCorrect": false}, {"textMd": "Five", "isCorrect": true}]'),
    ('self_check', 'Osmosis?', 'X', '[{"textMd": "Water through a membrane", "isCorrect": true}]')
  ) AS question (kind, question, position, options)
  RETURNING quiz_id`;

/** Goes on until this question is open. They come in another order every time. */
async function skipTo(page: Page, text: string) {
  const main = page.getByRole("main");
  for (let n = 0; n < 3; n++) {
    // The page of the quiz lists the same questions, and can still be there.
    await expect(main.getByText(/^Question \d of 3$/)).toBeVisible();
    if (await main.getByText(text).isVisible()) return;
    const before = await main.getByText(/^Question \d of 3$/).textContent();
    await button(page, "Skip").click();
    await expect(main.getByText(before!)).toBeHidden();
  }
  await expect(main).toContainText(text);
}

test("take a quiz with the keyboard, leave it in the middle, and see the result", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  const { rows } = await pool.query(QUIZ, [user.id]);
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}`);
  await button(page, "Start quiz").click();
  await expect(page).toHaveTitle("Quiz: Midterm | Simply Study");
  const main = page.getByRole("main");
  await skipTo(page, "Capital of Peru?");
  await expect(main).toContainText("Choose one.");
  await expectAccessible(page);

  await button(page, "Check answer").click();
  await expect(main.getByRole("alert")).toHaveText("Choose an answer first.");
  await page.getByRole("radio", { name: "Quito" }).focus();
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  await expect(button(page, "Next question")).toBeFocused();
  await expect(main).toContainText("Not correct");
  await expect(main.getByRole("listitem").filter({ hasText: "Lima" })).toContainText("Right answer");
  await expect(main.getByRole("listitem").filter({ hasText: "Quito" })).toContainText("Your choice");
  await expectAccessible(page);

  // The answer is saved, so the quiz goes on with the other two.
  await page.getByRole("link", { name: "Back to Midterm" }).click();
  await button(page, "Continue quiz").click();
  await expect(main).toContainText("1 answered");
  await page.reload();
  await skipTo(page, "Which are prime?");
  await expect(main).toContainText("Choose all that apply.");
  // A click on the text works like one on the box.
  await main.getByText("Two", { exact: true }).click();
  await main.getByText("Five", { exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Five" })).toBeChecked();
  await button(page, "Check answer").click();
  await expect(main.getByText("Correct", { exact: true })).toBeVisible();

  await button(page, "Next question").click();
  await expect(main).toContainText("Osmosis?");
  await expect(main).not.toContainText("Water through a membrane");
  await expect(button(page, "Skip")).toHaveCount(0);
  await button(page, "Show answer").press("Enter");
  await expect(main).toContainText("Water through a membrane");
  await expect(button(page, "I knew it")).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  // The result waits until the student has read this.
  await expect(button(page, "See your result")).toBeFocused();
  await expect(main).toContainText("You knew it");
  await page.keyboard.press("Enter");

  const score = page.getByRole("heading", { name: "2 of 3 right" });
  await expect(score).toBeFocused();
  await expect(main).toContainText("66%");
  await expect(main.getByText("Not correct")).toHaveCount(1);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await button(page, "Take it again").click();
  await expect(main).toContainText("0 answered");
  await button(page, "Finish now").click();
  await expect(page.getByRole("heading", { name: "0 of 3 right" })).toBeVisible();
  await expect(main.getByText("Not answered")).toHaveCount(3);
  await page.getByRole("link", { name: "Back to Midterm" }).click();
  await expect(button(page, "Start quiz")).toBeVisible();
});

test("the page of a question doesn't give its answer away", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(QUIZ, [user.id]);
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}`);
  await button(page, "Start quiz").click();
  await expect(page.getByRole("main")).toContainText("0 answered");
  const html = await (await page.request.get(page.url())).text();
  expect(html).toContain("Quito");
  expect(html).not.toContain("isCorrect");
});

test("an answer that wasn't saved stays chosen, and a second try counts once", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(QUIZ, [user.id]);
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}`);
  await button(page, "Start quiz").click();
  await skipTo(page, "Capital of Peru?");
  const main = page.getByRole("main");
  const lima = page.getByRole("radio", { name: "Lima" });
  await lima.click();
  await page.route("**/attempts/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    // The server gets it and saves, but the answer never arrives.
    await route.fetch();
    await route.abort();
  });
  await button(page, "Check answer").click();
  await expect(main.getByRole("alert")).toContainText("Check your connection");
  await expect(lima).toBeChecked();
  await expect(button(page, "Check answer")).toBeFocused();
  await page.unroute("**/attempts/**");
  await button(page, "Check answer").click();
  await expect(main.getByText("Correct", { exact: true })).toBeVisible();
  await expect(main).not.toContainText("another tab");

  await cutOff(page);
  await button(page, "Finish now").click();
  await expect(main.getByRole("alert")).toContainText("The quiz didn't end");
});

test("a quiz in two tabs: the first answer counts, and the end shows in both", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(QUIZ, [user.id]);
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}`);
  await button(page, "Start quiz").click();
  await expect(page.getByRole("main")).toContainText("0 answered");
  const other = await page.context().newPage();
  await other.goto(page.url());
  for (const tab of [page, other]) await skipTo(tab, "Capital of Peru?");
  await page.getByRole("radio", { name: "Lima" }).click();
  await button(page, "Check answer").click();
  await expect(page.getByRole("main").getByText("Correct", { exact: true })).toBeVisible();
  await other.getByRole("radio", { name: "Quito" }).click();
  await button(other, "Check answer").click();
  await expect(other.getByRole("main")).toContainText("You had already answered this, and the first answer counts.");
  await expect(other.getByRole("main").getByText("Correct", { exact: true })).toBeVisible();

  await button(other, "Next question").click();
  await skipTo(other, "Which are prime?");
  await other.getByRole("checkbox", { name: "Two" }).click();
  await button(page, "Finish now").click();
  await expect(page.getByRole("heading", { name: "1 of 3 right" })).toBeVisible();
  await button(other, "Check answer").click();
  await expect(other.getByRole("heading", { name: "1 of 3 right" })).toBeFocused();
});

test("a result that is gone says so, and a quiz that is gone can't start", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(QUIZ, [user.id]);
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}/attempts/0d3b6b0e-9c5b-4c39-8f0e-3c1f6ad0a001`);
  await expect(page.getByRole("heading", { name: "This result isn't here" })).toBeVisible();
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}`);
  await expect(button(page, "Start quiz")).toBeVisible();
  await pool.query("DELETE FROM quizzes WHERE user_id = $1", [user.id]);
  await button(page, "Start quiz").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("This quiz is no longer there");
});

test("past results are listed with date and score, can be opened again and deleted", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  const { rows } = await pool.query(QUIZ, [user.id]);
  const quiz = rows[0].quiz_id;
  // 20:30 on New Year's Eve in New York, and the next year on the server.
  await pool.query("UPDATE user_profiles SET timezone = 'America/New_York' WHERE user_id = $1", [user.id]);
  await pool.query(
    `INSERT INTO quiz_attempts (user_id, quiz_id, started_at, finished_at, question_count, correct_count)
     VALUES ($1, $2, '2026-01-01T01:00:00Z', '2026-01-01T01:30:00Z', 3, 2)`,
    [user.id, quiz],
  );
  await page.goto(`/flashcards/quizzes/${quiz}`);
  const results = page.getByRole("region", { name: "Your results" });
  await expect(results.getByRole("link")).toHaveText("2 of 3 right (66%) Dec 31, 2025, 8:30 PM");

  await button(page, "Start quiz").click();
  await button(page, "Finish now").click();
  await expect(page.getByRole("heading", { name: "0 of 3 right" })).toBeVisible();
  await page.getByRole("link", { name: "Back to Midterm" }).click();
  await expect(results.getByRole("link")).toHaveCount(2);
  await expect(results.getByRole("link").first()).toContainText("0 of 3 right (0%)");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole("link", { name: "All quizzes" }).click();
  await expect(page.getByRole("link", { name: /^Midterm/ })).toContainText("Last result: 0%");
  await page.getByRole("link", { name: /^Midterm/ }).click();
  await results.getByRole("link").first().click();
  await expect(page.getByRole("heading", { name: "0 of 3 right" })).toBeVisible();
  await page.goBack();

  for (const left of [1, 0]) {
    await results.getByRole("button", { name: /^Delete/ }).first().click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(results.getByRole("link")).toHaveCount(left);
  }
  await expect(button(page, "Start quiz")).toBeFocused();
  await page.getByRole("link", { name: "All quizzes" }).click();
  await expect(page.getByRole("link", { name: /^Midterm/ })).not.toContainText("Last result");
});

test("a quiz with a long title fits on a small phone, and two quick taps don't grade an answer", async ({ userPage: page, user, pool }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const { rows } = await pool.query(QUIZ, [user.id]);
  await pool.query("UPDATE quizzes SET title = $2 WHERE user_id = $1", [user.id, "Organic chemistry: reactions and mechanisms, chapters 7-12"]);
  await pool.query("DELETE FROM quiz_questions WHERE user_id = $1 AND kind = 'choice'", [user.id]);
  await page.goto(`/flashcards/quizzes/${rows[0].quiz_id}`);
  await button(page, "Start quiz").click();
  const show = button(page, "Show answer");
  await expect(show).toBeVisible();
  await expectNoSidewaysScroll(page);
  const box = (await show.boundingBox())!;
  // The place where "I knew it" comes as well.
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height - 2);
  await expect(button(page, "I knew it")).toBeVisible();
  await expect(page.getByRole("main")).toContainText("0 answered");
});
