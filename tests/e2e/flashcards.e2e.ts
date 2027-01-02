import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const DECK = `INSERT INTO flashcard_decks (user_id, name) VALUES ($1, $2) RETURNING id`;
/** Cards "Front 1" to "Front n", the last one the newest. */
const CARDS = `INSERT INTO flashcards (user_id, deck_id, front_md, back_md, created_at)
  SELECT $1, $2, 'Front ' || n, 'Back ' || n, now() - ($3::int - n) * interval '1 second' FROM generate_series(1, $3::int) n`;

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const side = (page: Page, name: "Front" | "Back") => page.getByRole("dialog").getByRole("textbox", { name });
const cards = (page: Page) => page.getByRole("region", { name: /^[\d,]+ cards?$/ }).getByRole("listitem");
const confirmDelete = (page: Page) => page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
/** Every Server Action of the page fails, as without a connection. */
const cutOff = (page: Page) =>
  page.route("**/flashcards**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));

test("make a deck, write cards in it, change one and delete all", { tag: "@phone" }, async ({ userPage: page, isMobile }) => {
  await page.goto("/");
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Flashcards" }).filter({ visible: true }).click();
  await expect(page.getByRole("heading", { name: "No decks yet" })).toBeVisible();
  await expect(page).toHaveTitle("Flashcards | Simply Study");
  await expectAccessible(page);

  await button(page, "New deck").first().click();
  await page.getByLabel("Name", { exact: true }).fill("Biology");
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/flashcards\/.+/);
  await expect(page).toHaveTitle("Biology | Simply Study");
  await expect(page.getByRole("heading", { name: "No cards in this deck yet" })).toBeVisible();

  await button(page, "New card").click();
  await side(page, "Front").fill("What do mitochondria make?");
  await side(page, "Back").fill("ATP");
  await expectAccessible(page);
  await button(page, "Add and write another").click();
  // The form is empty again, with the cursor at its start.
  await expect(side(page, "Front")).toBeFocused();
  await page.keyboard.type("What do ribosomes make?");
  await side(page, "Back").fill("Protein");
  await button(page, "Add card").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await expect(button(page, "New card")).toBeFocused();
  await expect(cards(page)).toHaveText([/ribosomes.*Protein/, /mitochondria.*ATP/]);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  const edit = button(page, "Edit What do mitochondria make?");
  await edit.click();
  await side(page, "Back").fill("Energy, as ATP");
  await button(page, "Save").click();
  await expect(cards(page).nth(1)).toContainText("Energy, as ATP");
  await expect(edit).toBeFocused();

  await button(page, "Delete What do mitochondria make?").click();
  await expect(page.getByRole("alertdialog")).toContainText("This can't be undone");
  await confirmDelete(page);
  await expect(cards(page)).toHaveCount(1);
  // Its button went with the card, so another one has the focus.
  await expect(page.getByRole("main").locator(":focus")).toBeVisible();

  await button(page, "Delete Biology").click();
  await expect(page.getByRole("alertdialog")).toContainText("with its 1 card");
  await confirmDelete(page);
  await expect(page).toHaveURL("/flashcards");
  await expect(page.getByRole("heading", { name: "No decks yet" })).toBeVisible();
  // Back must not show the deck that is gone.
  await page.goBack();
  // The deck's own step is the list now, so this is what was open before the deck.
  await expect(page.getByRole("heading", { name: "No decks yet" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Biology" })).toHaveCount(0);
});

test("formatted cards keep their lists and links", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await pool.query(`INSERT INTO flashcards (user_id, deck_id, front_md, back_md) VALUES ($1, $2, $3, $4)`, [
    user.id, rows[0].id, "Name **two** organelles", "- Nucleus\n- https://example.org/cells\n\n<img src=x onerror=alert(1)>",
  ]);
  await page.goto(`/flashcards/${rows[0].id}`);
  const card = cards(page).filter({ hasText: "organelles" });
  await expect(card.locator("strong")).toHaveText("two");
  await expect(card.getByRole("link", { name: "https://example.org/cells" })).toHaveAttribute("rel", /noopener/);
  await expect(card.locator("img")).toHaveCount(0);
  await expect(button(page, "Edit Name two organelles")).toBeVisible();
});

test("a long deck shows its newest cards first, and the rest when asked", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await pool.query(CARDS, [user.id, rows[0].id, 53]);
  await page.goto(`/flashcards/${rows[0].id}`);
  await expect(cards(page)).toHaveCount(50);
  await expect(cards(page).first()).toContainText("Front 53");
  await button(page, "Show all").press("Enter");
  await expect(cards(page)).toHaveCount(53);
  await expect(button(page, "Edit Front 3")).toBeFocused();
});

test("without a connection nothing changes, and every button says so", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await pool.query(CARDS, [user.id, rows[0].id, 2]);
  await page.goto(`/flashcards/${rows[0].id}`);
  await expect(cards(page)).toHaveCount(2);
  await cutOff(page);

  await button(page, "Delete Front 1").click();
  await confirmDelete(page);
  await expect(cards(page).nth(1).getByRole("alert")).toContainText("Check your connection");
  await button(page, "Delete Biology").click();
  await confirmDelete(page);
  await expect(page.getByRole("alert").filter({ hasText: "The deck wasn't deleted" })).toBeVisible();

  await button(page, "New card").click();
  await side(page, "Front").fill("Osmosis");
  await side(page, "Back").fill("Water through a membrane");
  await button(page, "Add card").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Check your connection");
  await expect(side(page, "Front")).toHaveText("Osmosis");
  await expect(button(page, "Add card")).toBeFocused();
  await page.unroute("**/flashcards**");
  await page.keyboard.press("Enter");
  await expect(cards(page)).toHaveText([/Osmosis/, /Front 2/, /Front 1/]);
});

test("a card whose first answer got lost is there once", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await page.goto(`/flashcards/${rows[0].id}`);
  await button(page, "New card").click();
  await side(page, "Front").fill("Osmosis");
  await side(page, "Back").fill("Water through a membrane");
  await page.route("**/flashcards/**", async (route) => {
    if (route.request().method() !== "POST") return route.continue();
    // The server gets it and saves, but the answer never arrives.
    await route.fetch();
    await route.abort();
  });
  await button(page, "Add card").click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Check your connection");
  await page.unroute("**/flashcards/**");
  await button(page, "Add card").click();
  await expect(cards(page)).toHaveCount(1);
});

test("the address of a deck that is gone says so", async ({ userPage: page }) => {
  for (const id of ["0d3b6b0e-9c5b-4c39-8f0e-3c1f6ad0a001", "not-an-id"]) {
    await page.goto(`/flashcards/${id}`);
    await expect(page.getByRole("heading", { name: "This deck isn't here" })).toBeVisible();
    await expect(page).toHaveTitle(/^Deck not found/);
  }
});

test("study a deck with the keyboard, leave it in the middle, and go to the end", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await pool.query(CARDS, [user.id, rows[0].id, 3]);
  await page.goto(`/flashcards/${rows[0].id}`);
  await page.getByRole("link", { name: "Study" }).click();
  await expect(page).toHaveTitle("Study Biology | Simply Study");
  const main = page.getByRole("main");
  await expect(main).toContainText("Front 1");
  await expectAccessible(page);

  const turn = button(page, "Show the back");
  await turn.press("Enter");
  await expect(main).toContainText("Back 1");
  await expect(button(page, "Show the front")).toBeFocused();
  await expectAccessible(page);
  await page.keyboard.press("ArrowRight");
  await expect(main).toContainText("Front 2");
  await expect(main).not.toContainText("Back 2");
  // A click anywhere on the card turns it too.
  await main.getByText("Front 2").click();
  await expect(main).toContainText("Back 2");

  // A typo is corrected, and the round goes on where it was.
  await page.getByRole("link", { name: "Back to Biology" }).click();
  await button(page, "Edit Front 2").click();
  await side(page, "Front").fill("Question 2");
  await button(page, "Save").click();
  await expect(page.getByRole("dialog")).toBeHidden();
  await page.getByRole("link", { name: "Study" }).click();
  await expect(main).toContainText("Card 2 of 3");

  await button(page, "Next card").click();
  await button(page, "Finish").click();
  await expect(page.getByText("You went through 3 cards.")).toBeVisible();
  await expect(button(page, "Study again")).toBeFocused();
  await expectAccessible(page);
  await page.getByRole("link", { name: "Open the deck" }).click();
  await page.getByRole("link", { name: "Study" }).click();
  await expect(main).toContainText("Card 1 of 3");
});

test("studying an empty or a missing deck says what to do", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await page.goto(`/flashcards/${rows[0].id}/study`);
  await page.getByRole("link", { name: "Open the deck" }).click();
  await expect(page.getByRole("heading", { name: "No cards in this deck yet" })).toBeVisible();
  await page.goto("/flashcards/not-an-id/study");
  await expect(page.getByRole("heading", { name: "This deck isn't here" })).toBeVisible();
});

test("Back from a new deck leads to the list, with the deck in it", async ({ userPage: page }) => {
  await page.goto("/flashcards");
  // A slow answer once left the steps of the form in the history.
  await page.route("**/flashcards", async (route) => {
    const response = await route.fetch();
    await new Promise((done) => setTimeout(done, route.request().method() === "POST" ? 300 : 0));
    await route.fulfill({ response });
  });
  await button(page, "New deck").first().click();
  await page.getByLabel("Name", { exact: true }).fill("Biology");
  await button(page, "Add deck").click();
  await expect(page.getByRole("heading", { name: "No cards in this deck yet" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/flashcards");
  await expect(page.getByRole("link", { name: /^Biology/ })).toBeVisible();
});

test("the form for a card always opens with the cursor in the front", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(DECK, [user.id, "Biology"]);
  await page.goto(`/flashcards/${rows[0].id}`);
  // The second time the editor is there at once, and its first button would come before the text.
  for (let time = 0; time < 2; time++) {
    await button(page, "New card").click();
    await expect(side(page, "Front")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
  }
});

test("a long name and text in two directions fit on a small phone", async ({ userPage: page, user, pool }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const name = "Organic chemistry two: reactions of carbonyl compounds (2027)";
  const { rows } = await pool.query(DECK, [user.id, name.slice(0, 60)]);
  await pool.query(`INSERT INTO flashcards (user_id, deck_id, front_md, back_md) VALUES ($1, $2, 'ما هي العاصمة؟', 'باريس.')`, [
    user.id, rows[0].id,
  ]);
  await page.goto(`/flashcards/${rows[0].id}`);
  await expect(cards(page).getByText("العاصمة؟")).toHaveCSS("unicode-bidi", "plaintext");
  await expectNoSidewaysScroll(page);
  await page.goto(`/flashcards/${rows[0].id}/study`);
  await expect(button(page, "Show the back")).toBeVisible();
  await expect(page.getByRole("link", { name: `Back to ${name.slice(0, 60)}` })).toBeVisible();
  await expectNoSidewaysScroll(page);
});
