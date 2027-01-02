import type { Page } from "@playwright/test";
import type { Pool } from "pg";

import { expect, expectAccessible, test } from "./test";

/** One late task with everything in it, and an empty one below it. */
async function addTasks(pool: Pool, userId: string) {
  await pool.query(
    `WITH essay AS (
       INSERT INTO tasks (user_id, title, position, status, priority, due_date, description_md)
       VALUES ($1, 'Essay', 'F', 'todo', 'high', (now() AT TIME ZONE 'America/New_York')::date - 3,
               'Keep it **short**') RETURNING id
     ), plain AS (
       INSERT INTO tasks (user_id, title, position, status) VALUES ($1, 'Reading', 'V', 'todo')
     )
     INSERT INTO task_subtasks (user_id, task_id, title, position)
     SELECT $1, id, step, key FROM essay, (VALUES ('Outline', 'F'), ('Draft', 'V')) s (step, key)`,
    [userId],
  );
}
const view = (page: Page, name = "Essay") => page.getByRole("dialog", { name });
const openEssay = async (page: Page) => {
  await page.getByRole("link", { name: "Essay", exact: true }).click();
  await expect(view(page).getByText("short")).toBeVisible();
};

test("read a task, tick a step, and close it with Back", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  await page.goto("/tasks");
  await openEssay(page);
  await expect(page).toHaveURL(/\?task=/);
  await expectAccessible(page);

  await view(page).getByText("Draft").click();
  await expect(view(page).getByText("Checklist · 1 of 2")).toBeVisible();
  // At once, while the tick may still be on its way.
  await page.goBack();
  await expect(view(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tasks$/);
  await expect(page.getByText("1/2")).toBeVisible();
  await expect(page.getByRole("link", { name: "Essay", exact: true })).toBeFocused();
  await expect
    .poll(async () => (await pool.query(`SELECT 1 FROM task_subtasks WHERE user_id = $1 AND is_completed`, [user.id])).rowCount)
    .toBe(1);

  await page.reload();
  await openEssay(page);
  await expect(view(page).getByRole("checkbox", { name: "Draft" })).toBeChecked();
});

test("edit from the view leads back to it", async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  await page.goto("/tasks");
  await page.getByRole("link", { name: "Essay", exact: true }).press("Enter");
  await view(page).getByRole("button", { name: "Edit" }).click();
  await expect(page.getByLabel("Title")).toBeFocused();
  await page.getByLabel("Title").fill("Essay two");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(view(page, "Essay two").getByText("short")).toBeVisible();

  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Move to Complete" }).click();
  await expect(view(page, "Essay two").getByText("Complete", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(view(page, "Essay two")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Essay two" })).toBeFocused();
});

test("archive and delete from the view", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  const count = async (where: string) =>
    (await pool.query(`SELECT 1 FROM tasks WHERE user_id = $1 AND ${where}`, [user.id])).rowCount;
  await page.goto("/tasks");

  await page.getByRole("link", { name: "Reading" }).click();
  await page.getByRole("button", { name: "More actions" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Task archived")).toBeVisible();
  await expect(page.getByRole("link", { name: "Reading" })).toHaveCount(0);
  expect(await count("archived_at IS NOT NULL")).toBe(1);

  await openEssay(page);
  await view(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Cancel" }).click();
  await expect(view(page).getByRole("button", { name: "Delete" })).toBeFocused();
  await view(page).getByRole("button", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Task deleted")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(await count("title = 'Essay'")).toBe(0);
});

test("Back closes the question about deleting too", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  await page.goto("/tasks");
  await openEssay(page);
  await view(page).getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("alertdialog")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
  await expect(view(page)).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Essay", exact: true })).toBeFocused();
  // The question belongs to that visit, so it doesn't come back with the view.
  await page.goForward();
  await expect(view(page).getByText("short")).toBeVisible();
  await expect(page.getByRole("alertdialog")).toHaveCount(0);
});

test("a task on Home opens, and closing it stays on the board", async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  // Opened and closed once before, so the board has a step in the history that is not this one's.
  await page.goto("/tasks");
  await openEssay(page);
  await view(page).getByRole("button", { name: "Close" }).click();
  await expect(view(page)).toHaveCount(0);

  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: /^Essay Past due/ }).filter({ visible: true }).click();
  await expect(view(page).getByText("short")).toBeVisible();
  await view(page).getByRole("button", { name: "Close" }).click();
  await expect(view(page)).toHaveCount(0);
  await expect(page).toHaveURL(/\/tasks$/);
});

test("the link of a step opens in a new tab and doesn't tick the step", async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  await pool.query(
    `UPDATE task_subtasks SET title = 'Read http://localhost:3200/login first' WHERE user_id = $1 AND title = 'Draft'`,
    [user.id],
  );
  await page.goto("/tasks");
  await openEssay(page);
  const [tab] = await Promise.all([
    page.waitForEvent("popup"),
    view(page).getByRole("link", { name: "http://localhost:3200/login" }).click(),
  ]);
  await tab.close();
  await expect(view(page).getByText("Checklist · 0 of 2")).toBeVisible();
  // The rest of the text still ticks it.
  await view(page).getByText("first").click({ position: { x: 5, y: 5 } });
  await expect(view(page).getByText("Checklist · 1 of 2")).toBeVisible();
});

test("a card can still be dragged by its title", async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  await page.goto("/tasks");
  await page
    .getByRole("link", { name: "Essay", exact: true })
    .dragTo(page.getByRole("region", { name: "Complete" }));
  await expect(page.getByRole("region", { name: "Complete" }).getByText("Essay")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("cards stay where they are when their dates appear", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addTasks(pool, user.id);
  // On a line of its own beside the checklist and the priority, because its year is shown.
  await pool.query(`UPDATE tasks SET due_date = '2020-12-29' WHERE user_id = $1 AND title = 'Essay'`, [user.id]);
  await pool.query(
    `WITH books AS (INSERT INTO tasks (user_id, title, position, status, due_date) VALUES ($1, 'Books', 'P', 'todo', '2099-12-29'))
     INSERT INTO tasks (user_id, title, position, status) VALUES ($1, 'Last', 'X', 'todo')`,
    [user.id],
  );
  let load = () => {};
  const mayLoad = new Promise<void>((resolve) => (load = resolve));
  await page.route("**/_next/static/**/*.js", async (route) => (await mayLoad, await route.continue()));
  await page.goto("/tasks", { waitUntil: "commit" });
  const last = page.getByRole("link", { name: "Last" });
  await expect(last).toBeVisible();
  await expect(page.getByText("Past due ·")).not.toBeVisible();
  const before = await last.boundingBox();
  load();
  await expect(page.getByText("Past due · Dec 29, 2020")).toBeVisible();
  await expect(page.getByText("Due Dec 29, 2099")).toBeVisible();
  expect(await last.boundingBox()).toEqual(before);
});
