import type { Page } from "@playwright/test";

import { expect, expectAccessible, test } from "./test";

const SECTIONS = [
  {
    path: "/notes",
    name: "Note",
    newOne: "New note",
    noneYet: "No notes yet",
    insert: `INSERT INTO notes (user_id, title, body_md, excerpt, content_version) VALUES ($1, 'Cells', 'Text', 'Text', 2)`,
    link: /^Cells/,
    /** What Undo gives the focus to. */
    focused: (page: Page) => page.getByRole("button", { name: "Actions for Cells" }),
    table: "notes",
  },
  {
    path: "/journal",
    name: "Entry",
    newOne: "New entry",
    noneYet: "No entries yet",
    insert: `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version) VALUES ($1, 7, '2027-01-04', 'Text', 2)`,
    link: /Entry #7/,
    focused: (page: Page) => page.getByRole("link", { name: /Entry #7/ }),
    table: "journal_entries",
  },
];

const text = (page: Page) => page.getByLabel("Text", { exact: true });
/** The message that was pressed is still fading out when the next one comes. */
const undo = (page: Page, message: string) =>
  page.getByRole("listitem").filter({ hasText: message }).getByRole("button", { name: "Undo" });
/** On a phone it is in the menu of a note. */
async function deleteOpen(page: Page) {
  const button = page.getByRole("button", { name: /^Delete (note|journal entry)$/ });
  if (await button.isVisible()) await button.click();
  else {
    await page.getByRole("button", { name: /^Actions for/ }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
  }
  const question = page.getByRole("alertdialog");
  await expect(question).toContainText("You can undo this right after.");
  await question.getByRole("button", { name: "Delete" }).click();
}

for (const { path, name, newOne, noneYet, insert, link, focused, table } of SECTIONS) {
  test(`${path}: Undo after deleting brings it back to the list`, { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    await page.getByRole("link", { name: link }).click();
    await expect(text(page)).toHaveText("Text");
    await deleteOpen(page);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    await expect(page.getByText(`${name} deleted`)).toBeVisible();
    await expectAccessible(page);

    await undo(page, `${name} deleted`).click();
    await expect(page.getByText(`${name} restored`)).toBeVisible();
    await expect(focused(page)).toBeFocused();
    await page.getByRole("link", { name: link }).click();
    await text(page).fill("Text after Undo");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  });

  test(`${path}: Undo that fails says so, and works once the connection is back`, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    await page.getByRole("link", { name: link }).click();
    await expect(text(page)).toBeVisible();
    await deleteOpen(page);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    const isAction = (method: string) => method === "POST";
    await page.route("**/*", (route) => (isAction(route.request().method()) ? route.abort() : route.continue()));
    await undo(page, `${name} deleted`).click();
    await expect(page.getByText(`The ${name.toLowerCase()} is still deleted. Check your connection`)).toBeVisible();
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    await page.unroute("**/*");
    await undo(page, "is still deleted").click();
    await expect(page.getByRole("link", { name: link })).toBeVisible();

    // Really gone, as on a full account.
    await page.getByRole("link", { name: link }).click();
    await expect(text(page)).toBeVisible();
    await deleteOpen(page);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    await pool.query(`DELETE FROM ${table} WHERE user_id = $1`, [user.id]);
    await undo(page, `${name} deleted`).click();
    await expect(page.getByText("It can't be brought back any more.")).toBeVisible();
  });

  test(`${path}: Undo brings back text that was never saved`, async ({ userPage: page }) => {
    await page.goto(path);
    await page.getByRole("button", { name: newOne }).first().click();
    await expect(text(page)).toBeVisible();
    await page.route("**/api/**", (route) => route.abort());
    await text(page).fill("Written on the train");
    await expect(page.getByText("Saved locally")).toBeVisible();
    await deleteOpen(page);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    await expect(page.getByRole("link", { name: "Open and save it" })).toHaveCount(0);
    await page.unroute("**/api/**");
    await undo(page, `${name} deleted`).click();
    await page.getByRole("link", { name: "Open and save it" }).click();
    await expect(text(page)).toHaveText("Written on the train");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  });

  test(`${path}: Undo whose answer got lost works the second time, also for text that wasn't saved`, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    await page.getByRole("link", { name: link }).click();
    await expect(text(page)).toBeEditable();
    await page.route("**/api/**", (route) => route.abort());
    await text(page).fill("Written on the train");
    await expect(page.getByText("Saved locally")).toBeVisible();
    await deleteOpen(page);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    // The server gets it, and then the connection drops.
    await page.route("**/*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      await route.abort();
    });
    await undo(page, `${name} deleted`).click();
    await expect(page.getByText("Check your connection")).toBeVisible();
    await page.unrouteAll({ behavior: "wait" });
    await undo(page, "is still deleted").click();
    await expect(page.getByText(`${name} restored`)).toBeVisible();
    await page.getByRole("link", { name: link }).first().click();
    await expect(text(page)).toHaveText("Written on the train");
  });

  test(`${path}: a delete whose answer got lost can still be undone after the second try`, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    await page.getByRole("link", { name: link }).click();
    await expect(text(page)).toBeVisible();
    // The server gets it, and then the connection drops.
    await page.route("**/*", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      await route.fetch();
      await route.abort();
    });
    await deleteOpen(page);
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText("Try again.");
    await page.unroute("**/*");
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    await undo(page, `${name} deleted`).click();
    await expect(page.getByText(`${name} restored`)).toBeVisible();
    await expect(page.getByRole("link", { name: link })).toBeVisible();
  });

  test(`${path}: deleting an open one never says that another tab did it`, async ({ userPage: page, user, pool }) => {
    const { rows } = await pool.query(`${insert} RETURNING id`, [user.id]);
    await page.goto(`${path}/${rows[0].id}`);
    await expect(text(page)).toBeEditable();
    // The list takes its time, so the page of the deleted one stays for a while.
    let showList = () => {};
    const isShown = new Promise<void>((resolve) => (showList = resolve));
    await page.route((url) => url.pathname === path, async (route) => {
      await isShown;
      await route.continue();
    });
    await deleteOpen(page);
    await expect(page.getByText(`${name} deleted`)).toBeVisible();
    await expect(text(page)).toBeVisible();
    await expect(page.getByText("was deleted")).toHaveCount(0);
    await expect(page.getByText("Not saved")).toHaveCount(0);
    showList();
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
  });

  test(`${path}: unsaved text comes back and is saved after a delete whose answer got lost`, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    await page.getByRole("link", { name: link }).click();
    await expect(text(page)).toBeEditable();
    await page.route("**/api/**", (route) => route.abort());
    await text(page).fill("Written on the train");
    await expect(page.getByText("Saved locally")).toBeVisible();
    await page.unroute("**/api/**");
    await page.route("**/*", async (route) => {
      if (route.request().method() !== "POST" || route.request().url().includes("/api/")) return route.continue();
      await route.fetch();
      await route.abort();
    });
    // The editor goes on after the failed delete, and its save hears that the text is gone.
    const refused = page.waitForResponse((response) => response.url().includes("/api/"));
    await deleteOpen(page);
    await refused;
    const question = page.getByRole("alertdialog");
    await expect(question).toContainText("Try again.");
    await page.unrouteAll({ behavior: "wait" });
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    await undo(page, `${name} deleted`).click();
    await expect(page.getByText(`${name} restored`)).toBeVisible();
    await page.getByRole("link", { name: link }).first().click();
    await expect(text(page)).toHaveText("Written on the train");
    await text(page).fill("And at home");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const { rows } = await pool.query(`SELECT body_md FROM ${table} WHERE user_id = $1`, [user.id]);
    expect(rows).toEqual([{ body_md: "And at home" }]);
  });

  // A prefetch of the list removes nothing, because it never reaches the database: prefetch.e2e.ts.
  test(`${path}: opening the list removes what was deleted more than a day ago`, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    const rows = async () => (await pool.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [user.id])).rows.length;
    const deletedSince = (hours: number) =>
      pool.query(`UPDATE ${table} SET deleted_at = now() - $2 * interval '1 hour' WHERE user_id = $1`, [user.id, hours]);
    await deletedSince(23);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    expect(await rows()).toBe(1);

    await deletedSince(25);
    await page.goto(path);
    await expect(page.getByRole("heading", { name: noneYet })).toBeVisible();
    expect(await rows()).toBe(0);
  });
}
