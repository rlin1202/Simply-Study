import type { Page } from "@playwright/test";

import { expect, test } from "./test";

/** The links are where a visitor would have to scroll to. */
const SECTIONS = [
  {
    path: "/notes",
    back: "Back to Notes",
    newOne: "New note",
    noneYet: "No notes yet",
    insert: `INSERT INTO notes (user_id, title, body_md, content_version, last_edited_at)
      SELECT $1, 'Page ' || n, 'Text', 2, now() - n * interval '1 hour' FROM generate_series(1, 40) n`,
    old: /^Page 30/,
  },
  {
    path: "/journal",
    back: "Back to Journal",
    newOne: "New entry",
    noneYet: "No entries yet",
    insert: `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version)
      SELECT $1, n, current_date - 40 + n, 'Text', 2 FROM generate_series(1, 40) n`,
    old: /Entry #10 /,
  },
];

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const text = (page: Page) => page.getByLabel("Text", { exact: true });

for (const { path, back, newOne, noneYet, insert, old } of SECTIONS) {
  test(`${back} shows the place in the list again`, { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    const link = page.getByRole("link", { name: old });
    await link.scrollIntoViewIfNeeded();
    const before = await scrollY(page);
    expect(before).toBeGreaterThan(300);
    await link.click();
    await expect(text(page)).toBeVisible();
    // The list has to show what was changed, although the browser goes back to it.
    await text(page).fill("Changed words");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: back }).click();

    await expect(page).toHaveURL(path);
    await expect(page.getByText("Changed words").last()).toBeAttached();
    await expect.poll(() => scrollY(page)).toBe(before);
  });

  test(`${newOne} and ${back} leave nothing behind`, async ({ userPage: page, user, pool }) => {
    await page.goto(path);
    for (let i = 0; i < 2; i++) {
      await page.getByRole("button", { name: newOne }).first().click();
      await expect(text(page)).toBeVisible();
      await page.getByRole("link", { name: back }).click();
      await expect(page.getByText(noneYet)).toBeVisible();
    }
    const table = path === "/notes" ? "notes" : "journal_entries";
    const { rows } = await pool.query(`SELECT 1 FROM ${table} WHERE user_id = $1`, [user.id]);
    expect(rows).toHaveLength(1);
  });

  test(`${newOne} without a connection can be found again`, async ({ userPage: page }) => {
    await page.goto(path);
    await page.getByRole("button", { name: newOne }).first().click();
    await expect(text(page)).toBeVisible();
    await page.route("**/api/**", (route) => route.abort());
    await text(page).fill("Written on the train");
    await page.getByRole("link", { name: back }).click();
    await expect(page.getByText(noneYet)).toBeVisible();
    await page.unroute("**/api/**");

    await page.getByRole("link", { name: "Open and save it" }).click();
    await expect(text(page)).toHaveText("Written on the train");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await page.getByRole("link", { name: back }).click();
    await expect(page.getByText("Written on the train").last()).toBeAttached();
    await expect(page.getByRole("link", { name: "Open and save it" })).toHaveCount(0);
  });
}

test("Back to Journal leads to the list after turning pages, and from Home", async ({ userPage: page, user, pool }) => {
  await pool.query(SECTIONS[1].insert, [user.id]);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #40 / }).click();
  await page.getByRole("link", { name: /^Older entry/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: /Entry #39/ })).toBeVisible();
  await page.getByRole("link", { name: "Back to Journal" }).click();
  await expect(page).toHaveURL("/journal");
  await expect(page.getByRole("heading", { name: "40 entries" })).toBeVisible();

  await page.goto("/");
  await page.getByRole("link", { name: /Entry #40/ }).click();
  await expect(text(page)).toBeVisible();
  await page.getByRole("link", { name: "Back to Journal" }).click();
  await expect(page).toHaveURL("/journal");
});
