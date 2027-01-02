import type { Pool } from "pg";

import { NO_DATABASE_URL } from "./env";
import { cutOffText, outsideWindow } from "./screen-checks";
import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

test("write an entry, set its type and mood, and delete it", async ({ userPage: page }) => {
  await page.goto("/journal");
  await expect(page.getByRole("heading", { name: "No entries yet" })).toBeVisible();
  // An empty list offers the same button a second time, in its guidance.
  await page.getByRole("button", { name: "New entry" }).first().click();
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeFocused();
  await text.fill("Finished the lab");

  await page.getByRole("radio", { name: "Good" }).check();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("radio", { name: "Great" })).toBeChecked();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Back to Journal" }).click();
  const card = page.getByRole("link", { name: /Entry #1/ });
  await expect(card).toContainText("Great · Freeform · 3 words");
  await expect(card).toContainText("Finished the lab");
  await expectAccessible(page);

  await card.click();
  await expect(page).toHaveURL(/\/journal\/.+/);
  await page.reload();
  await expect(text).toHaveText("Finished the lab");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Delete journal entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "No entries yet" })).toBeVisible();
});

test("deleting an older entry does not renumber the others", async ({ userPage: page }) => {
  await page.goto("/journal");
  for (const number of [1, 2]) {
    await page.getByRole("button", { name: "New entry" }).first().click();
    // It gets its number with the first save.
    await expect(page.getByRole("heading", { level: 1, name: "New entry" })).toBeVisible();
    await page.getByLabel("Text", { exact: true }).fill("Text");
    await expect(page.getByRole("heading", { level: 1, name: `Entry #${number}` })).toBeVisible();
    // The page of the entry before this one is still there, hidden.
    await expect(page.getByText("Saved", { exact: true }).filter({ visible: true })).toBeVisible();
    await page.getByRole("link", { name: "Back to Journal" }).click();
  }
  await page.getByRole("link", { name: /Entry #1/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #1" })).toBeVisible();
  await page.getByRole("button", { name: "Delete journal entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "1 entry" })).toBeVisible();

  await page.getByRole("button", { name: "New entry" }).first().click();
  await page.getByLabel("Text", { exact: true }).fill("Text");
  await expect(page.getByRole("heading", { level: 1, name: "Entry #3" })).toBeVisible();
});

test("the entry fits a phone", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/journal");
  await page.getByRole("button", { name: "New entry" }).first().click();
  await expect(page.getByLabel("Text", { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});

/** Entries #1, #2, … on these days. */
async function addEntries(pool: Pool, userId: string, days: [day: string, mood: number | null][]) {
  await pool.query(
    `INSERT INTO journal_entries (user_id, entry_number, entry_date, mood_level, body_md, content_version)
     SELECT $1, n, day, mood, 'Text of ' || n, 2
     FROM unnest($2::date[], $3::int[]) WITH ORDINALITY AS t(day, mood, n)`,
    [userId, days.map(([day]) => day), days.map(([, mood]) => mood)],
  );
}

test("the calendar shows moods and leads to the entry of a day", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await addEntries(pool, user.id, [["2029-10-31", 1], ["2030-01-02", null], ["2030-01-15", 3], ["2030-01-15", 5], ["2030-01-15", null]]);
  await page.goto("/journal");
  await expect(page.getByRole("heading", { name: "5 entries" })).toBeVisible();
  const calendar = page.getByRole("table", { name: "January 2030" });
  await expect(calendar.getByRole("link")).toHaveCount(1);
  await expect(
    calendar.getByRole("button", { name: "Tuesday, January 15, mood Great, 3 entries", exact: true }),
  ).toBeVisible();
  await expect(calendar.getByRole("link", { name: "Wednesday, January 2", exact: true })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  // No empty pages between the months that have entries.
  await page.getByRole("button", { name: "Earlier month with entries, October 2029" }).press("Enter");
  await expect(page.getByRole("button", { name: "No earlier entries" })).toBeFocused();
  await page.getByRole("table", { name: "October 2029" }).getByRole("link", { name: /mood Very low/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #1 Wednesday, October 31" })).toBeVisible();
  await expect(page.getByRole("radio", { name: "Very low" })).toBeChecked();
});

test("a day with several entries lets the student choose, also with the keyboard", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await addEntries(pool, user.id, [["2030-01-02", null], ["2030-01-15", 3], ["2030-01-15", 5]]);
  await page.goto("/journal");
  const finder = page.locator("section").filter({ has: page.getByRole("table") });
  await finder.getByRole("button", { name: "Tuesday, January 15, mood Great, 2 entries" }).press("Enter");
  await expect(finder.getByText("2 entries on Jan 15, 2030")).toBeVisible();
  await expect(page.getByLabel("Find a date")).toHaveValue("2030-01-15");
  await expect(finder.getByRole("link", { name: /Entry #3/ })).toBeFocused();
  await expect(finder.getByRole("link", { name: /Entry #2/ })).toContainText("Tuesday, January 15, 2030");
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await finder.getByRole("link", { name: /Entry #2/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #2" })).toBeVisible();
  // The other one of that day is still there to choose.
  await page.goBack();
  await expect(finder.getByRole("link", { name: /Entry #3/ })).toBeVisible();
});

test("find an entry by its month or by a date", async ({ userPage: page, user, pool }) => {
  await addEntries(pool, user.id, [["2024-02-29", 2], ["2029-10-31", 1], ["2030-01-02", null], ["2030-01-15", 3]]);
  await page.goto("/journal");
  const finder = page.locator("section").filter({ has: page.getByRole("table") });
  const date = page.getByLabel("Find a date");
  const found = finder.getByRole("listitem").getByRole("link");

  await page.getByRole("combobox", { name: "Month" }).click();
  await expect(page.getByRole("option")).toHaveText(["January 2030", "October 2029", "February 2024"]);
  await page.getByRole("option", { name: "February 2024" }).click();
  await expect(page.getByRole("table", { name: "February 2024" })).toBeVisible();

  // Typed as month, day and year, which goes through the years 2, 20 and 202.
  await date.pressSequentially("10312029");
  await expect(date).toHaveValue("2029-10-31");
  await expect(finder.getByText("1 entry on Oct 31, 2029")).toBeVisible();
  await expect(found).toHaveCount(1);
  await expect(page.getByRole("table", { name: "October 2029" })).toBeVisible();
  await expect(date).toBeFocused();

  await date.fill("2029-12-24");
  await expect(finder.getByText("No entry on Dec 24, 2029. The nearest ones:")).toBeVisible();
  await expect(found).toHaveText([/Wednesday, October 31, 2029/, /Wednesday, January 2, 2030/]);
  await date.fill("2020-01-01");
  await expect(finder.getByText("No entry on Jan 1, 2020. The nearest one:")).toBeVisible();
  await expect(found).toHaveText([/Thursday, February 29, 2024/]);
  await found.click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #1" })).toBeVisible();
});

test("an entry leads to its month", async ({ userPage: page, user, pool }) => {
  await addEntries(pool, user.id, [["2029-10-31", 1], ["2030-01-02", null]]);
  await page.goto("/journal");
  await expect(page.getByRole("table", { name: "January 2030" })).toBeVisible();
  // The second time, the month of the page that Next.js kept is another one again.
  for (let time = 0; time < 2; time++) {
    await page.getByRole("link", { name: /Entry #1/ }).click();
    await page.getByRole("link", { name: "All of October 2029" }).click();
    await expect(page.getByRole("table", { name: "October 2029" })).toBeVisible();
    await page.getByRole("button", { name: /^Later month/ }).click();
    await expect(page.getByRole("table", { name: "January 2030" })).toBeVisible();
  }
});

test("a mood can be taken back, and the keyboard keeps its place", async ({ userPage: page, user, pool }) => {
  await addEntries(pool, user.id, [["2030-01-15", 4]]);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #1/ }).click();
  await page.getByRole("button", { name: "Clear mood" }).press("Enter");
  await expect(page.getByText("Not set")).toBeVisible();
  await expect(page.getByRole("radio", { name: "Very low" })).toBeFocused();
  await expect(page.getByRole("radio", { checked: true })).toHaveCount(0);
  await expect
    .poll(async () => (await pool.query(`SELECT mood_level FROM journal_entries WHERE user_id = $1`, [user.id])).rows)
    .toEqual([{ mood_level: null }]);
});

test("turn the page to the entry before and after, and keep what was typed", async ({
  userPage: page,
  user,
  pool,
}) => {
  await addEntries(pool, user.id, [["2030-01-02", null], ["2030-01-15", 3]]);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #2/ }).click();
  const text = page.getByLabel("Text", { exact: true });
  await text.press("End");
  await page.keyboard.type(", changed");
  await expect(page.getByRole("link", { name: /Newer entry/ })).toHaveCount(0);
  await page.getByRole("link", { name: "Older entry: Wed, Jan 2" }).click();
  await expect(text).toHaveText("Text of 1");
  await page.getByRole("link", { name: "Newer entry: Tue, Jan 15" }).click();
  await expect(text).toHaveText("Text of 2, changed");
  // Next.js keeps the page before it, hidden.
  await expect(page.getByText("Saved", { exact: true }).filter({ visible: true })).toBeVisible();
});

test("every line of the text stands on a line of the paper", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await addEntries(pool, user.id, [["2030-01-15", null]]);
  await pool.query(`UPDATE journal_entries SET body_md = $2 WHERE user_id = $1`, [
    user.id,
    "# Big\n## Medium\n### Small\nPlain **bold**\n\n- [ ] Task\n- Item\n1. One\nEnd",
  ]);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #1/ }).click();
  await expect(page.getByLabel("Text", { exact: true })).toBeEditable();
  const offsets = await page.locator(".ruled").evaluate((area) => {
    const top = area.getBoundingClientRect().top;
    const lines = [...area.querySelectorAll("p, h2, h3, h4")];
    return lines.map((line) => Math.round(line.getBoundingClientRect().bottom - top) % 28);
  });
  expect(offsets).toEqual(Array(9).fill(0));
});

test("an entry that can't load says so, and what was typed comes back", async ({ userPage: page, user, pool }) => {
  await addEntries(pool, user.id, [["2030-01-02", null], ["2030-01-15", 3]]);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #2/ }).click();
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeEditable();
  await page.route("**/api/journal/**", (route) => route.abort());
  await text.fill("Typed before the outage");
  await expect(page.getByText("Saved locally — retrying")).toBeVisible();

  // The same page from the server whose database is down.
  const { pathname } = new URL(page.url());
  const isEntry = (url: URL) => url.pathname === pathname;
  await page.route(isEntry, async (route) => {
    const { search } = new URL(route.request().url());
    await route.fulfill({ response: await route.fetch({ url: `${NO_DATABASE_URL}${pathname}${search}` }) });
  });
  await page.reload();
  await expect(page.getByRole("alert").filter({ hasText: "this entry" })).toBeVisible();
  await expect(text).toHaveCount(0);

  await page.unroute(isEntry);
  await page.unroute("**/api/journal/**");
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(text).toHaveText("Typed before the outage");
  await expect(page.getByRole("link", { name: "Older entry: Wed, Jan 2" })).toBeVisible();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
});

// A phone shows only two loose lines of that edge, so there the text cursor has to do.
test("the edge of the page shows that the text has the focus", async ({
  userPage: page,
  user,
  pool,
}) => {
  await addEntries(pool, user.id, [["2030-01-15", 3]]);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #1/ }).click();
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeEditable();
  /** The sides of the nearest box around the text that has a border, and their color. */
  const edge = () =>
    text.evaluate((field) => {
      for (let box = field.parentElement; box; box = box.parentElement) {
        const { borderWidth, borderColor } = getComputedStyle(box);
        if (borderWidth === "1px") return borderColor;
      }
      return null;
    });
  const calm = await edge();
  expect(calm).not.toBeNull();
  await text.focus();
  await expect.poll(edge).not.toBe(calm);
  expect(await edge()).not.toBeNull();
});

test("write about a focus session after it ends, and find the entry from the history", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `WITH task AS (INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V') RETURNING id)
     INSERT INTO focus_sessions (user_id, task_id, mode, status, current_phase, phase_started_at, started_at)
     SELECT $1, id, 'pomodoro', 'running', 'work', now() - interval '20 minutes', now() - interval '20 minutes' FROM task`,
    [user.id],
  );
  await page.goto("/focus");
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByRole("button", { name: "End session" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByText("Your session is saved.")).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Write about this session" }).click();

  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeFocused();
  await expect(page.getByRole("combobox", { name: "Type" })).toHaveText("Session reflection");
  await expect(page.getByRole("button", { name: "Task Essay" })).toBeVisible();
  const session = page.getByRole("link", { name: /· 20 min$/ });
  await expect(session).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  // Typed without a connection. After a reload, the first save still knows the session.
  await page.route("**/api/journal/**", (route) => route.abort());
  await text.fill("The second argument was hard");
  await expect(page.getByText("Saved locally — retrying")).toBeVisible();
  await page.goto("/journal");
  await page.unroute("**/api/journal/**");
  await page.getByRole("link", { name: "Open and save it" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #1" })).toBeVisible();
  await expect(text).toHaveText("The second argument was hard");

  await session.click();
  await expect(page).toHaveURL(/\/focus\/history\?week=/);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);
  await page.getByRole("link", { name: /^Open journal entry: Essay, / }).click();
  await expect(text).toHaveText("The second argument was hard");
});

test("choose the task of an entry, and keep writing after it was deleted", async ({ userPage: page, user, pool }) => {
  await addEntries(pool, user.id, [["2030-01-15", null]]);
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, archived_at)
     VALUES ($1, 'Essay', 'V', 'todo', NULL), ($1, 'Lab report', 'W', 'todo', NULL), ($1, 'Archived', 'X', 'todo', now())`,
    [user.id],
  );
  const saved = () =>
    pool
      .query(`SELECT title, body_md FROM journal_entries e LEFT JOIN tasks t ON t.id = e.task_id WHERE e.user_id = $1`, [user.id])
      .then(({ rows }) => rows);
  await page.goto("/journal");
  await page.getByRole("link", { name: /Entry #1/ }).click();
  await page.getByRole("button", { name: "Task No task" }).click();
  await expect(page.getByRole("option")).toHaveText(["No task", "Essay", "Lab report"]);
  await page.getByRole("combobox", { name: "Search tasks" }).fill("lab");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Task Lab report" })).toBeFocused();
  await expect.poll(saved).toEqual([{ title: "Lab report", body_md: "Text of 1" }]);

  await pool.query(`DELETE FROM tasks WHERE user_id = $1 AND title = 'Lab report'`, [user.id]);
  await page.getByLabel("Text", { exact: true }).fill("Without it");
  await expect.poll(saved).toEqual([{ title: null, body_md: "Without it" }]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Task No task" })).toBeVisible();
});

test("the task list of an entry can be read on a small phone, and opens at the chosen task", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await addEntries(pool, user.id, [["2030-01-15", null]]);
  await pool.query(`UPDATE journal_entries SET entry_type = 'session_reflection' WHERE user_id = $1`, [user.id]);
  await pool.query(
    `INSERT INTO tasks (user_id, title, position)
     SELECT $1, 'Problem set ' || n || ' for introduction to statistics', 'V' || n || 'V' FROM generate_series(101, 140) n`,
    [user.id],
  );
  await pool.query(
    `UPDATE journal_entries SET task_id = (SELECT id FROM tasks WHERE user_id = $1 ORDER BY position DESC LIMIT 1) WHERE user_id = $1`,
    [user.id],
  );
  const { rows } = await pool.query(`SELECT id FROM journal_entries WHERE user_id = $1`, [user.id]);
  await page.goto(`/journal/${rows[0].id}`);
  for (const width of [320, 412, 1024]) {
    await page.setViewportSize({ width, height: 660 });
    await expect(page.getByLabel("Text", { exact: true })).toBeEditable();
    expect(await cutOffText(page, ["Problem set 140 for introduction to statistics"])).toEqual([]);
    await page.getByRole("button", { name: /^Task Problem set 140/ }).click();
    const list = page.getByRole("listbox", { name: "Task" });
    await expect(list.getByRole("option", { selected: true })).toHaveText(/Problem set 140/);
    await expect(list.getByRole("option", { selected: true })).toBeInViewport({ ratio: 0.99 });
    expect((await list.boundingBox())!.width).toBeGreaterThan(240);
    await expect.poll(() => outsideWindow(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(list).toHaveCount(0);
  }
});

test("the focus ring of an entry under the month isn't cut off", async ({ userPage: page, user, pool }) => {
  await addEntries(pool, user.id, [["2030-01-15", 3], ["2030-01-15", 5]]);
  await page.goto("/journal");
  await page.getByRole("button", { name: /^Tuesday, January 15/ }).press("Enter");
  const found = page.getByRole("link", { name: /Entry #2/ }).first();
  await expect(found).toBeFocused();
  /** The smallest room beside it, up to the next box that cuts off what is outside. */
  const room = await found.evaluate((link) => {
    const ring = link.getBoundingClientRect();
    let box = link.parentElement!;
    while (getComputedStyle(box).overflowX === "visible") box = box.parentElement!;
    const { left } = box.getBoundingClientRect();
    return Math.min(ring.left - left, left + box.clientWidth - ring.right);
  });
  expect(room).toBeGreaterThanOrEqual(4);
});
