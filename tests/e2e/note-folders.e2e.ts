import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const NOTE = `INSERT INTO notes (user_id, title, body_md, excerpt, content_version, last_edited_at, folder_id)
  SELECT $1, $2, 'Text', 'Text', 2, now() - $3 * interval '1 hour', (SELECT id FROM note_folders WHERE user_id = $1 AND name = $4)`;
const FOLDER = `INSERT INTO note_folders (user_id, name) VALUES ($1, $2)`;

const views = (page: Page) => page.getByRole("navigation", { name: "Folders" });
const openView = (page: Page, name: string) => views(page).getByRole("link", { name, exact: true }).click();
const current = (page: Page) => views(page).locator("[aria-current=page]");
const menuOf = (page: Page, title: string) => page.getByRole("button", { name: `Actions for ${title}` });
async function choose(page: Page, title: string, item: string) {
  await menuOf(page, title).click();
  await page.getByRole("menuitem", { name: item }).click();
}
const cards = (page: Page) => page.getByRole("heading", { level: 3 });
const text = (page: Page) => page.getByLabel("Text", { exact: true });
const saved = (page: Page) => page.getByText("Saved", { exact: true });
/** Every Server Action of the page fails, as without a connection. */
const cutOff = (page: Page) =>
  page.route("**/notes**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));

test("make a folder, write a note in it, rename it and delete it", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/notes");
  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Biology");
  await expectAccessible(page);
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/notes\?folder=.+/);
  await expect(page.getByRole("heading", { name: "This folder is empty" })).toBeVisible();
  await expect(current(page)).toHaveText("Biology");
  await expectAccessible(page);

  await page.getByRole("button", { name: "New note" }).first().click();
  await expect(text(page)).toBeVisible();
  // Nothing is saved yet that could be moved.
  await menuOf(page, "Untitled note").click();
  await expect(page.getByRole("menuitem", { name: "Move to folder" })).toBeDisabled();
  await page.keyboard.press("Escape");
  await text(page).fill("Mitochondria make ATP.");
  await expect(saved(page)).toBeVisible();
  await menuOf(page, "Untitled note").click();
  await expect(page.getByRole("menuitem", { name: "Move to folder" })).toBeEnabled();
  await page.keyboard.press("Escape");
  // The way back leads to the folder.
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await expect(page).toHaveURL(/\/notes\?folder=.+/);
  await expect(cards(page)).toHaveText(["Untitled note"]);

  await page.getByRole("button", { name: "Rename Biology" }).click();
  const field = page.getByLabel("Name", { exact: true });
  await expect(field).toHaveValue("Biology");
  await field.fill("Botany");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("heading", { name: "Botany" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Rename Botany" })).toBeFocused();

  await page.getByRole("button", { name: "Delete Botany" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("The note in it stays");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page).toHaveURL("/notes");
  await expect(views(page).getByRole("link")).toHaveText(["All notes", "Archived"]);
  await expect(cards(page)).toHaveText(["Untitled note"]);
  await expect(current(page)).toBeFocused();
});

test("pin, move, archive and delete a note from its card", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(FOLDER, [user.id, "Biology"]);
  for (const [index, title] of ["Cells", "Essay", "Lab"].entries()) await pool.query(NOTE, [user.id, title, index, null]);
  await page.goto("/notes");
  await expect(cards(page)).toHaveText(["Cells", "Essay", "Lab"]);

  await menuOf(page, "Lab").focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "Actions for Lab" })).toBeVisible();
  await expectAccessible(page, "[role=menu]");
  await page.getByRole("menuitem", { name: "Pin" }).press("Enter");
  await expect(cards(page)).toHaveText(["Lab", "Cells", "Essay"]);
  // The card has moved, and the keyboard with it.
  await expect(menuOf(page, "Lab")).toBeFocused();
  await expectAccessible(page);

  await choose(page, "Essay", "Move to folder");
  const dialog = page.getByRole("dialog", { name: "Move to a folder" });
  await expectAccessible(page);
  await page.goBack();
  await expect(dialog).toBeHidden();
  await expect(menuOf(page, "Essay")).toBeFocused();
  await choose(page, "Essay", "Move to folder");
  await dialog.getByRole("button", { name: "Biology" }).click();
  await expect(dialog).toBeHidden();
  await expect(menuOf(page, "Essay")).toBeFocused();
  await expect(page.getByRole("link", { name: /^Essay.*In folder Biology/ })).toBeVisible();

  await choose(page, "Essay", "Archive");
  await expect(cards(page)).toHaveText(["Lab", "Cells"]);
  await expect(current(page)).toBeFocused();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(cards(page)).toHaveText(["Lab", "Cells", "Essay"]);
  await expect(menuOf(page, "Essay")).toBeFocused();

  await choose(page, "Essay", "Delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(cards(page)).toHaveText(["Lab", "Cells"]);
  await expect(current(page)).toBeFocused();
});

test("an archived note says so, can be changed, and comes back", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(NOTE, [user.id, "Cells", 0, null]);
  await page.goto("/notes");
  await page.getByRole("link", { name: /^Cells/ }).click();
  await expect(text(page)).toBeVisible();
  const notice = page.getByText("This note is archived.");
  await expect(notice).toBeHidden();
  await text(page).fill("Typed just before");
  await choose(page, "Cells", "Archive");
  await expect(notice).toBeVisible();
  // Next.js takes the title away for a moment while it loads the page again.
  await expect(page).toHaveTitle(/Cells/);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await expect(saved(page)).toBeVisible();
  await text(page).fill("Typed in the archive");
  await expect(saved(page)).toBeVisible();

  await page.getByRole("link", { name: "Back to Notes" }).click();
  await openView(page, "Archived");
  await expect(page).toHaveURL("/notes?view=archived");
  await expect(cards(page)).toHaveText(["Cells"]);
  await page.getByRole("link", { name: /^Cells/ }).click();
  await expect(text(page)).toHaveText("Typed in the archive");
  await page.getByRole("button", { name: "Restore" }).click();
  await expect(notice).toBeHidden();
  await expect(menuOf(page, "Cells")).toBeFocused();
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await expect(page.getByRole("heading", { name: "No archived notes" })).toBeVisible();
});

test("an open note can be deleted on a phone, also one that was never saved", { tag: "@phone" }, async ({
  userPage: page,
  isMobile,
}) => {
  test.skip(!isMobile, "a larger screen has a button for it");
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  await expect(text(page)).toBeVisible();
  await page.route("**/api/**", (route) => route.abort());
  await text(page).fill("Never mind");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await expect(page.getByRole("button", { name: "Delete note" })).toBeHidden();
  await choose(page, "Untitled note", "Delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Open and save it" })).toHaveCount(0);
});

test("without a connection nothing changes, and every button says so", async ({ userPage: page, user, pool }) => {
  await pool.query(FOLDER, [user.id, "Biology"]);
  await pool.query(NOTE, [user.id, "Cells", 0, null]);
  await page.goto("/notes");
  await menuOf(page, "Cells").waitFor();
  await cutOff(page);

  for (const item of ["Pin", "Archive"]) {
    await choose(page, "Cells", item);
    const problem = page.getByRole("alertdialog", { name: "Nothing was changed" });
    await expect(problem).toContainText("Check your connection");
    await problem.getByRole("button", { name: "OK" }).click();
    await expect(menuOf(page, "Cells")).toBeFocused();
  }
  await choose(page, "Cells", "Move to folder");
  await page.getByRole("dialog").getByRole("button", { name: "Biology" }).click();
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Check your connection");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "New folder" }).click();
  const field = page.getByLabel("Name", { exact: true });
  await field.fill("History");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toContainText("Check your connection");
  await expect(field).toHaveValue("History");
  await expect(field).toBeFocused();
  await page.unroute("**/notes**");
  await page.keyboard.press("Enter");
  await expect(current(page)).toHaveText("History");

  await cutOff(page);
  await page.getByRole("button", { name: "Delete History" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText("Check your connection");
  await expect(current(page)).toHaveText("History");
});

test("a note that was started offline in a folder still goes there", async ({ userPage: page, user, pool }) => {
  await pool.query(FOLDER, [user.id, "Biology"]);
  await page.goto("/notes");
  await openView(page, "Biology");
  await expect(page.getByRole("heading", { name: "Biology" })).toBeVisible();
  await page.getByRole("button", { name: "New note" }).first().click();
  await expect(text(page)).toBeVisible();
  await page.route("**/api/**", (route) => route.abort());
  await text(page).fill("Written on the train");
  await expect(page.getByText("Saved locally")).toBeVisible();
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await openView(page, "All notes");
  await expect(page).toHaveURL("/notes");
  await page.unroute("**/api/**");

  await page.getByRole("link", { name: "Open and save it" }).click();
  await expect(text(page)).toHaveText("Written on the train");
  await expect(saved(page)).toBeVisible();
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await expect(page.getByRole("link", { name: /^Untitled note.*In folder Biology/ })).toBeVisible();
});

test("the address of a folder that is gone shows all notes", async ({ userPage: page, user, pool }) => {
  await pool.query(NOTE, [user.id, "Cells", 0, null]);
  for (const folder of ["0d3b6b0e-9c5b-4c39-8f0e-3c1f6ad0a001", "not-an-id", ""]) {
    await page.goto(`/notes?folder=${folder}`);
    await expect(page.getByText("That folder isn't there any more.")).toBeVisible();
    await expect(cards(page)).toHaveText(["Cells"]);
    await expect(current(page)).toHaveText("All notes");
  }
});

test("the folders stay on one line on a phone, and the open one is in sight", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
  isMobile,
}) => {
  await pool.query(`INSERT INTO note_folders (user_id, name) SELECT $1, 'Folder ' || n FROM generate_series(10, 40) n`, [user.id]);
  const { rows } = await pool.query(`SELECT id FROM note_folders WHERE user_id = $1 AND name = 'Folder 38'`, [user.id]);
  await page.goto(`/notes?folder=${rows[0].id}`);
  await expect(current(page)).toHaveText("Folder 38");
  await expect(current(page)).toBeInViewport({ ratio: 1 });
  await expectNoSidewaysScroll(page);
  const { height } = (await views(page).boundingBox())!;
  if (isMobile) expect(height).toBeLessThan(70);
  else expect(height).toBeGreaterThan(70);
});

test("Undo after archiving gives the focus to the open note, and leaves it alone later", async ({ userPage: page, user, pool }) => {
  for (const [index, title] of ["Cells", "Essay", "Lab"].entries()) await pool.query(NOTE, [user.id, title, index, null]);
  await page.goto("/notes");
  await page.getByRole("link", { name: /^Cells/ }).click();
  await expect(text(page)).toBeVisible();
  await choose(page, "Cells", "Archive");
  const notice = page.getByText("This note is archived.");
  await expect(notice).toBeVisible();
  // The buttons for formatting have an "Undo" too, once the editor has loaded.
  const message = page.getByRole("listitem").filter({ hasText: "Note archived" });
  await message.getByRole("button", { name: "Undo" }).press("Enter");
  await expect(notice).toBeHidden();
  await expect(page.getByText("Note archived")).toBeHidden();
  await expect(menuOf(page, "Cells")).toBeFocused();

  await page.getByRole("link", { name: "Back to Notes" }).click();
  await choose(page, "Essay", "Archive");
  await expect(cards(page)).toHaveText(["Cells", "Lab"]);
  await expect(current(page)).toBeFocused();
});

test("Undo during a search gives the focus back to the search, and leaves it alone later", async ({ userPage: page, user, pool }) => {
  for (const [index, title] of ["Cells", "Essay", "Lab"].entries()) await pool.query(NOTE, [user.id, title, index, null]);
  await page.goto("/notes");
  await choose(page, "Cells", "Archive");
  await expect(cards(page)).toHaveText(["Essay", "Lab"]);
  const search = page.getByRole("textbox", { name: "Search all notes" });
  await search.fill("lab");
  await expect(cards(page)).toHaveText(["Lab"]);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("Note restored")).toBeVisible();
  await expect(page.getByText("Note archived")).toBeHidden();
  await expect(search).toBeFocused();

  await search.press("Escape");
  await expect(cards(page)).toHaveText(["Cells", "Essay", "Lab"]);
  await choose(page, "Lab", "Archive");
  await expect(cards(page)).toHaveText(["Cells", "Essay"]);
  await expect(current(page)).toBeFocused();
});

test("each folder has its own title, and a screen reader hears it", async ({ userPage: page, user, pool }) => {
  await pool.query(FOLDER, [user.id, "Biology"]);
  await page.goto("/notes");
  await expect(page).toHaveTitle("Notes | Simply Study");
  // Next.js announces some of them correctly by itself, and the app then stays silent.
  const heard = () =>
    page.evaluate(
      () =>
        document.querySelector("p[role=status][aria-live=polite]:not(main *)")?.textContent ||
        document.querySelector("next-route-announcer")?.shadowRoot?.textContent,
    );
  for (const [link, title] of [["Biology", "Notes in Biology"], ["Archived", "Archived notes"], ["Biology", "Notes in Biology"], ["All notes", "Notes"]]) {
    await openView(page, link);
    await expect(page).toHaveTitle(`${title} | Simply Study`);
    await expect.poll(heard).toBe(`${title} | Simply Study`);
  }

  await page.getByRole("button", { name: "New folder" }).click();
  await page.getByLabel("Name", { exact: true }).fill("History");
  await page.keyboard.press("Enter");
  await expect(page.getByText("Folder added")).toBeVisible();
  await expect(page).toHaveTitle("Notes in History | Simply Study");
  await expect.poll(heard).toBe("Notes in History | Simply Study");
});

test("the name of a folder is whole in its heading and in the list to move to", async ({ userPage: page, user, pool }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  const name = "Introduction to Comparative Literature 2";
  await pool.query(FOLDER, [user.id, name]);
  await pool.query(NOTE, [user.id, "Cells", 0, name]);
  await page.goto("/notes");
  await openView(page, name);
  const isCut = (element: HTMLElement) => element.scrollWidth > element.clientWidth;
  const heading = page.getByRole("heading", { level: 2, name });
  await expect(heading).toBeVisible();
  expect(await heading.evaluate(isCut)).toBe(false);
  await expectNoSidewaysScroll(page);
  await choose(page, "Cells", "Move to folder");
  expect(await page.getByRole("dialog").getByText(name).evaluate(isCut)).toBe(false);
});

test("fifty folders leave room for the notes, and the open one is in sight", async ({ userPage: page, user, pool }) => {
  await page.setViewportSize({ width: 780, height: 300 });
  await pool.query(`INSERT INTO note_folders (user_id, name) SELECT $1, 'Introduction to the subject ' || n FROM generate_series(10, 59) n`, [user.id]);
  await pool.query(NOTE, [user.id, "Cells", 0, "Introduction to the subject 58"]);
  await page.goto("/notes");
  await expect(cards(page)).toHaveText(["Cells"]);
  expect((await cards(page).boundingBox())!.y).toBeLessThan(600);

  const folder = views(page).getByRole("link", { name: "Introduction to the subject 58" });
  await folder.press("Enter");
  await expect(current(page)).toHaveText("Introduction to the subject 58");
  await expect(current(page)).toBeInViewport({ ratio: 1 });
  await page.reload();
  await expect(current(page)).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => window.scrollY)).toBe(0);
});
