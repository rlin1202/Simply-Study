import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const NOTE = `INSERT INTO notes (user_id, title, body_md, excerpt, content_version, last_edited_at, folder_id, archived_at)
  SELECT $1, $2, $3, left($3, 140), 2, now() - $4 * interval '1 hour',
    (SELECT id FROM note_folders WHERE user_id = $1 AND name = 'Biology' AND $2 = 'Cells'),
    CASE WHEN $2 = 'Old lab' THEN now() END`;

test.beforeEach(async ({ user, pool }) => {
  await pool.query(`INSERT INTO note_folders (user_id, name) VALUES ($1, 'Biology')`, [user.id]);
  const notes = [
    ["Cells", `${"Words before it. ".repeat(40)}The mitochondria make ATP. ${"Words after it. ".repeat(40)}`],
    ["Essay", "About the industrial revolution"],
    ["Old lab", "Mitochondria under the microscope"],
  ];
  for (const [index, [title, body]] of notes.entries()) await pool.query(NOTE, [user.id, title, body, index]);
});

const field = (page: Page) => page.getByRole("textbox", { name: "Search all notes" });
const found = (page: Page) => page.getByRole("region", { name: "Notes found" }).getByRole("link");
const cards = (page: Page) => page.getByRole("heading", { level: 3 });
const count = (page: Page, text: string) => expect(page.getByRole("status").filter({ hasText: text })).toBeVisible();

/** The queries that were asked, and a way to hold the answers back. */
async function watchSearches(page: Page) {
  const asked: string[] = [];
  let release = () => {};
  let held = Promise.resolve();
  await page.route("**/api/notes/search?*", async (route) => {
    asked.push(new URL(route.request().url()).searchParams.get("q")!);
    await held;
    await route.continue();
  });
  return {
    asked,
    hold: () => (held = new Promise((resolve) => (release = resolve))),
    release: () => release(),
  };
}

test("search, open a note and come back to what was found", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/notes");
  await expect(cards(page)).toHaveText(["Cells", "Essay"]);
  await field(page).fill("MITOCHONDRIA");
  await count(page, "2 notes found");
  await expect(cards(page)).toHaveText(["Cells", "Old lab"]);
  await expect(found(page).first()).toContainText(/…[^…]*The mitochondria make ATP[^…]*…/);
  await expect(found(page).first()).toContainText("In folder Biology");
  await expect(found(page).first().locator("mark")).toHaveText("mitochondria");
  await expect(found(page).last()).toContainText("Archived");
  await expect(field(page)).toBeFocused();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await expect(page).toHaveURL("/notes?q=MITOCHONDRIA");
  await found(page).last().click();
  await expect(page.getByText("This note is archived.")).toBeVisible();
  await page.goBack();
  await expect(field(page)).toHaveValue("MITOCHONDRIA");
  await expect(cards(page)).toHaveText(["Cells", "Old lab"]);

  // Also by the link in the note, and after a reload.
  await found(page).first().click();
  await expect(page.getByLabel("Text", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await expect(page).toHaveURL("/notes?q=MITOCHONDRIA");
  await expect(cards(page)).toHaveText(["Cells", "Old lab"]);
  await page.reload();
  await expect(field(page)).toHaveValue("MITOCHONDRIA");
  await expect(cards(page)).toHaveText(["Cells", "Old lab"]);

  await field(page).fill("mitochondria revolution");
  await expect(page.getByRole("heading", { name: "No notes found" })).toBeVisible();
  await count(page, "0 notes found");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Clear the search" }).click();
  await expect(field(page)).toBeFocused();
  await expect(field(page)).toHaveValue("");
  await expect(page).toHaveURL("/notes");
  await expect(cards(page)).toHaveText(["Cells", "Essay"]);
});

test("a search from a folder covers all notes, and clearing it shows the folder again", async ({ userPage: page }) => {
  await page.goto("/notes");
  await page.getByRole("link", { name: "Biology", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Biology" })).toBeVisible();
  await field(page).fill("revolution");
  await expect(cards(page)).toHaveText(["Essay"]);
  await expect(page).toHaveURL(/\?folder=.+&q=revolution$/);
  await field(page).press("Escape");
  await expect(page).toHaveURL(/\?folder=[^&]+$/);
  await expect(cards(page)).toHaveText(["Cells"]);
  await expect(field(page)).toBeFocused();
});

test("the link to Notes ends the search", async ({ userPage: page }) => {
  await page.goto("/notes?q=atp");
  await expect(cards(page)).toHaveText(["Cells"]);
  await page.getByRole("link", { name: "Notes", exact: true }).first().click();
  await expect(page).toHaveURL("/notes");
  await expect(field(page)).toHaveValue("");
  await expect(cards(page)).toHaveText(["Cells", "Essay"]);
});

test("typing on doesn't pile up searches or lose letters", async ({ userPage: page }) => {
  const searches = await watchSearches(page);
  await page.goto("/notes");
  searches.hold();
  await field(page).fill("mito");
  await expect.poll(() => searches.asked).toEqual(["mito"]);
  // The pause passes for each of these, which the address shows, while the first answer is on its way.
  for (const query of ["mitoch", "mitochondria", "mitochondria atp"]) {
    await field(page).fill(query);
    await expect.poll(() => new URL(page.url()).searchParams.get("q")).toBe(query);
  }
  expect(searches.asked).toEqual(["mito"]);
  searches.release();
  await expect(cards(page)).toHaveText(["Cells"]);
  await expect(field(page)).toHaveValue("mitochondria atp");
  expect(searches.asked).toEqual(["mito", "mitochondria atp"]);

  // Letters that follow each other quickly are one search.
  await field(page).fill("");
  await field(page).pressSequentially("revolution", { delay: 20 });
  await expect(cards(page)).toHaveText(["Essay"]);
  expect(searches.asked.at(-1)).toBe("revolution");
  expect(searches.asked.length).toBeLessThan(6);
});

test("leaving right after typing doesn't change the next page's address", async ({ userPage: page }) => {
  await page.clock.install();
  await page.goto("/notes");
  await expect(field(page)).toBeVisible();
  await page.clock.pauseAt(Date.now() + 60_000);
  await field(page).fill("atp");
  await page.getByRole("link", { name: "Journal", exact: true }).first().click();
  await expect(page).toHaveURL("/journal");
  await page.clock.runFor(2_000);
  await expect(page).toHaveURL("/journal");
});

test("a search that fails says so, keeps the words and can be tried again", { tag: "@phone" }, async ({ userPage: page }) => {
  let answer: "offline" | number = "offline";
  await page.route("**/api/notes/search?*", (route) =>
    answer === "offline" ? route.abort() : answer === 200 ? route.continue() : route.fulfill({ status: answer }),
  );
  await page.goto("/notes");
  await field(page).fill("atp");
  const alert = page.getByRole("main").getByRole("alert");
  await expect(alert).toContainText("The search didn't work. Check your connection and try again.");
  await expectAccessible(page);

  answer = 503;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert).toContainText("The search took too long.");
  // The button went away while it searched.
  await expect(page.getByRole("main")).toBeFocused();
  answer = 401;
  await alert.getByRole("button", { name: "Try again" }).click();
  await expect(alert.getByRole("link", { name: "Sign in" })).toBeVisible();

  answer = 200;
  await expect(field(page)).toHaveValue("atp");
  await field(page).fill("atp make");
  await expect(cards(page)).toHaveText(["Cells"]);
  await expect(alert).toBeHidden();
});

test("a new search doesn't start with the result of one that was cleared", async ({ userPage: page }) => {
  const searches = await watchSearches(page);
  await page.goto("/notes");
  await field(page).fill("zzzz");
  await count(page, "0 notes found");
  await field(page).press("Escape");
  await expect(cards(page)).toHaveText(["Cells", "Essay"]);
  searches.hold();
  await field(page).fill("revolution");
  await expect.poll(() => searches.asked).toEqual(["zzzz", "revolution"]);
  await expect(page.getByRole("status").filter({ hasText: "found" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "No notes found" })).toBeHidden();
  searches.release();
  await expect(cards(page)).toHaveText(["Essay"]);
});

test("coming back from a note shows what was found at once", async ({ userPage: page }) => {
  const searches = await watchSearches(page);
  await page.goto("/notes");
  await field(page).fill("revolution");
  await found(page).first().click();
  await expect(page.getByLabel("Text", { exact: true })).toBeVisible();
  searches.hold();
  await page.goBack();
  await expect.poll(() => searches.asked).toEqual(["revolution", "revolution"]);
  await expect(cards(page)).toHaveText(["Essay"]);
  searches.release();
});

test("a screen reader hears each search, also with as many results as before", async ({ userPage: page }) => {
  await page.goto("/notes");
  await field(page).fill("revolution");
  await count(page, "1 note found for “revolution”");
  await field(page).fill("atp");
  await count(page, "1 note found for “atp”");
  await expect(cards(page)).toHaveText(["Cells"]);
});
