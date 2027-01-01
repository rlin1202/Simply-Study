import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

async function writeNote(page: Page, title: string, text: string) {
  // An empty list offers the same button a second time, in its guidance.
  await page.getByRole("button", { name: "New note" }).first().click();
  await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
  // The old title goes away a moment before the new one is there, and axe wants one.
  await expect(page).toHaveTitle(/Untitled note/);
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Text", { exact: true }).fill(text);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

test("write a note, find it again and delete it", async ({ userPage: page }) => {
  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expectAccessible(page);

  await writeNote(page, "Cell biology", "Mitochondria make ATP.");
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await expectAccessible(page);
  await page.getByRole("link", { name: /Cell biology/ }).click();
  await expect(page).toHaveURL(/\/notes\/.+/);
  await page.reload();
  await expect(page.getByLabel("Text", { exact: true })).toHaveText("Mitochondria make ATP.");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Delete note" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  // The button that was pressed is gone, so the keyboard continues from the top of the page.
  await expect(page.getByRole("main")).toBeFocused();
});

test("text can't be typed into a note before the page can save it", async ({ userPage: page }) => {
  await page.goto("/notes");
  await writeNote(page, "Lecture 3", "Hash tables");
  const text = page.getByLabel("Text", { exact: true });

  let load = () => {};
  const scripts = new Promise<void>((resolve) => (load = resolve));
  await page.route("**/*.js*", (route) => scripts.then(() => route.continue()));
  await page.reload({ waitUntil: "commit" });
  // The text can already be read, but there is no field yet.
  await expect(page.getByText("Hash tables")).toBeVisible();
  await expect(text).toHaveCount(0);
  load();
  await text.fill("Hash tables and trees");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("the keyboard continues in the text after a conflict", async ({ userPage: page, pool, user }) => {
  await page.goto("/notes");
  await writeNote(page, "Lecture 3", "Mine");
  // The other change arrives while the next save is on its way. Any earlier, and the page could
  // still load it after the first save, which is correct but leaves no conflict to solve.
  await page.route(
    "**/api/notes/**",
    async (route) => {
      await pool.query(
        `UPDATE notes SET body_md = 'Theirs', content_version = content_version + 1 WHERE user_id = $1`,
        [user.id],
      );
      await route.continue();
    },
    { times: 1 },
  );
  const text = page.getByLabel("Text", { exact: true });
  await text.fill("Mine, changed");
  await page.getByRole("button", { name: "Keep the text below" }).click();
  await expect(text).toBeFocused();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("typing offline is kept and saved after a reload", async ({ userPage: page }) => {
  await page.goto("/notes");
  await writeNote(page, "Lecture 3", "Before the train");
  const text = page.getByLabel("Text", { exact: true });

  // Only the save fails. With the whole browser offline, the reload would fail too.
  await page.route("**/api/notes/**", (route) => route.abort());
  await text.fill("Before the train, and in the tunnel");
  await expect(page.getByText("Saved locally — retrying")).toBeVisible();

  await page.unroute("**/api/notes/**");
  await page.reload();
  await expect(text).toHaveText("Before the train, and in the tunnel");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

test("an open note has the page to itself", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/notes");
  await writeNote(page, "Reading list", "Chapter 4");
  const row = page.getByRole("link", { name: /Reading list/ });
  await expect(row).toBeHidden();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);

  await page.getByRole("link", { name: "Back" }).click();
  await expect(row).toBeVisible();
  await expect(page.getByLabel("Text", { exact: true })).toBeHidden();
});

test("a title is one line of text that wraps, and Enter leads to the text", { tag: "@phone" }, async ({
  userPage: page,
}) => {
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  const title = page.getByLabel("Title", { exact: true });
  await expect(title).toBeFocused();
  // fill() replaces the text at once, like pasting two lines.
  await title.fill("Why enzymes\nspeed up a reaction");
  await expect(title).toHaveValue("Why enzymes speed up a reaction");
  const height = () => title.evaluate((field) => field.clientHeight);
  const before = await height();
  await title.fill("Why enzymes speed up a reaction ".repeat(5).trim());
  expect(await height()).toBeGreaterThan(before);
  expect(await title.evaluate((field) => field.scrollHeight - field.clientHeight)).toBeLessThanOrEqual(1);

  await title.press("Enter");
  await expect(page.getByLabel("Text", { exact: true })).toBeFocused();
  await expect(title).not.toHaveValue(/\n/);
  await expectNoSidewaysScroll(page);
});

test("a full account is told to make room", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(`INSERT INTO notes (user_id, title) SELECT $1, 'Note ' || n FROM generate_series(1, 1000) n`, [
    user.id,
  ]);
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note" }).click();
  await expect(page.getByRole("alertdialog")).toContainText("the limit of 1,000 notes");
  await expectAccessible(page);
  await page.getByRole("button", { name: "OK" }).click();
  await expect(page.getByRole("button", { name: "New note" })).toBeFocused();
  await expect(page).toHaveURL("/notes");
});
