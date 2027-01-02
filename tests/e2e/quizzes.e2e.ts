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
