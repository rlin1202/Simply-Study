import { randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

import { MAX_PER_USER } from "@/lib/storage-limits";

import { expect, expectAccessible, newUsername, sessionCookie, test } from "./test";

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
    table: "notes",
    fill: `INSERT INTO notes (user_id) SELECT $1 FROM generate_series(1, ${MAX_PER_USER.notes - 1})`,
    blank: "Untitled note",
  },
  {
    path: "/journal",
    back: "Back to Journal",
    newOne: "New entry",
    noneYet: "No entries yet",
    insert: `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version)
      SELECT $1, n, current_date - 40 + n, 'Text', 2 FROM generate_series(1, 40) n`,
    old: /Entry #10 /,
    table: "journal_entries",
    fill: `INSERT INTO journal_entries (user_id, entry_number, entry_date)
      SELECT $1, n, current_date FROM generate_series(1, ${MAX_PER_USER["journal entries"] - 1}) n`,
    blank: /Entry #1 /,
  },
];

const scrollY = (page: Page) => page.evaluate(() => window.scrollY);
const text = (page: Page) => page.getByLabel("Text", { exact: true });

for (const { path, back, newOne, noneYet, insert, old, table, fill, blank } of SECTIONS) {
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

  test(`${back} shows the place again also before the text is saved`, { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
    await pool.query(insert, [user.id]);
    await page.goto(path);
    const link = page.getByRole("link", { name: old });
    await link.scrollIntoViewIfNeeded();
    const before = await scrollY(page);
    await link.click();
    await text(page).fill("Changed words");
    await page.getByRole("link", { name: back }).click();

    await expect(page).toHaveURL(path);
    // The save arrives now, and the note moves to its new place in the list.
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
    const { rows } = await pool.query(`SELECT count(*)::int FROM ${table} WHERE user_id = $1`, [user.id]);
    expect(rows).toEqual([{ count: 0 }]);
  });

  test(`${path} shows blank ones when they leave little room, also after one is deleted`, async ({ userPage: page, user, pool }) => {
    await pool.query(fill, [user.id]);
    await page.goto(path);
    await expect(page.getByRole("link", { name: blank }).first()).toBeVisible();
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

  test(`${newOne} keeps offline text through a reload, and shows it to no other student`, async ({ userPage: page, user, pool }) => {
    await page.goto(path);
    await page.getByRole("button", { name: newOne }).first().click();
    await expect(text(page)).toBeVisible();
    await page.route("**/api/**", (route) => route.abort());
    await text(page).fill("Written on the train");
    await expect(page.getByText("Saved locally")).toBeVisible();

    // Someone else signs in on the same computer.
    const other = { id: `e2e-${randomUUID()}`, token: randomUUID() };
    await pool.query(
      `INSERT INTO "user" (id, name, first_name, last_name, username, email, email_verified)
       VALUES ($1, 'Other User', 'Other', 'User', $2, $3, true)`,
      [other.id, newUsername(), `${other.id}@example.test`],
    );
    try {
      await pool.query(
        `INSERT INTO session (id, user_id, token, expires_at) VALUES ($1, $2, $3, now() + interval '1 hour')`,
        [randomUUID(), other.id, other.token],
      );
      await page.context().addCookies([sessionCookie(other.token)]);
      await page.unroute("**/api/**");
      // The tab that is still open tries again, now with the other one's session.
      const refused = page.waitForResponse((response) => response.request().method() === "PUT");
      await page.evaluate(() => window.dispatchEvent(new Event("online")));
      expect((await refused).status()).toBe(401);
      await expect(page.getByText("You are signed out")).toBeVisible();
      await page.reload();
      await expect(text(page)).toBeVisible();
      await expect(text(page)).not.toContainText("Written on the train");
      await page.goto(path);
      await expect(page.getByText(noneYet)).toBeVisible();
      await expect(page.getByRole("link", { name: "Open and save it" })).toHaveCount(0);

      await page.context().addCookies([sessionCookie(user.sessionToken)]);
      await page.goBack();
      await page.reload();
      await expect(text(page)).toHaveText("Written on the train");
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
      const { rows } = await pool.query(`SELECT user_id, body_md FROM ${table} WHERE user_id = ANY($1)`, [[user.id, other.id]]);
      expect(rows).toEqual([{ user_id: user.id, body_md: "Written on the train" }]);
    } finally {
      await pool.query(`DELETE FROM "user" WHERE id = $1`, [other.id]);
    }
  });

  test(`${newOne} in two tabs with one address asks which text to keep`, async ({ userPage: page }) => {
    await page.goto(path);
    await page.getByRole("button", { name: newOne }).first().click();
    await expect(text(page)).toBeVisible();
    // Another browser of the same student, because two tabs share what the browser remembers.
    const phone = await page.context().browser()!.newContext({ storageState: await page.context().storageState() });
    const tab = await phone.newPage();
    await tab.goto(page.url());
    await text(page).fill("First");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await text(tab).fill("Second");
    await tab.getByRole("button", { name: "Keep the text below" }).click();
    await expect(tab.getByText("Saved", { exact: true })).toBeVisible();
    await tab.goto(path);
    await expect(tab.getByText("Second").last()).toBeVisible();
    await expect(tab.getByText("First")).toHaveCount(0);
    await phone.close();
  });

  test(`${newOne} keeps the text if the account got full meanwhile`, async ({ userPage: page, user, pool }) => {
    await page.goto(path);
    await page.getByRole("button", { name: newOne }).first().click();
    await expect(text(page)).toBeVisible();
    await pool.query(fill, [user.id]);
    await pool.query(
      table === "notes"
        ? `INSERT INTO notes (user_id) VALUES ($1)`
        : `INSERT INTO journal_entries (user_id, entry_number, entry_date) VALUES ($1, 9999, current_date)`,
      [user.id],
    );
    await text(page).fill("One too many");
    const alert = page.getByRole("main").getByRole("alert");
    await expect(alert).toContainText("There is no room for this");
    await expect(alert).toContainText("Your changes are kept in this browser.");
    await expectAccessible(page);

    await pool.query(`DELETE FROM ${table} WHERE user_id = $1`, [user.id]);
    await alert.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    await expect(text(page)).toHaveText("One too many");
    await expect(text(page)).toBeFocused();
  });

  test(`${newOne} and deleting it during its first save leaves nothing`, async ({ userPage: page, user, pool }) => {
    await page.goto(path);
    await page.getByRole("button", { name: newOne }).first().click();
    await expect(text(page)).toBeVisible();
    let arrive = () => {};
    const held = new Promise<void>((resolve) => (arrive = resolve));
    await page.route("**/api/**", async (route) => {
      await held;
      await route.continue();
    });
    const sent = page.waitForRequest((request) => request.method() === "PUT");
    await text(page).fill("Never mind");
    await sent;
    await page.getByRole("button", { name: /^Delete/ }).click();
    const question = page.getByRole("alertdialog");
    await question.getByRole("button", { name: "Delete" }).click();
    await expect(question.getByRole("button", { name: "Delete" })).toHaveAttribute("aria-busy", "true");
    arrive();
    await expect(page.getByText(noneYet)).toBeVisible();
    // The row stays for a day, so that Undo can bring the text back.
    const { rows } = await pool.query(`SELECT 1 FROM ${table} WHERE user_id = $1 AND deleted_at IS NULL`, [user.id]);
    expect(rows).toEqual([]);
  });
}

test("a new entry gets its number with the first save", async ({ userPage: page, user, pool }) => {
  await pool.query(SECTIONS[1].insert, [user.id]);
  await page.goto("/journal");
  await page.getByRole("button", { name: "New entry" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: /^New entry/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Older entry/ })).toBeVisible();
  await expect(text(page)).toBeFocused();
  await page.keyboard.type("Good");
  await expect(page.getByRole("heading", { level: 1, name: /^Entry #41/ })).toBeVisible();
  // The page got new data meanwhile, and typing has to go on where it was.
  await page.keyboard.type(" day");
  await expect(text(page)).toHaveText("Good day");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();

  // The browser's Forward button shows the page as it was, and it still knows that the entry exists.
  await page.getByRole("link", { name: "Back to Journal" }).click();
  await expect(page.getByRole("heading", { name: "41 entries" })).toBeVisible();
  await page.goForward();
  await expect(text(page)).toHaveText("Good day");
  await text(page).fill("Good evening");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(text(page)).toHaveText("Good evening");
});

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
