import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

async function addTask(page: Page, title: string) {
  await page.getByRole("button", { name: "New task" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Add task" }).click();
  await expect(page.getByRole("heading", { level: 3, name: title })).toBeVisible();
}

const column = (page: Page, name: string) => page.getByRole("region", { name });

test("add, edit, move and delete a task", async ({ userPage: page, user, pool }) => {
  await page.goto("/tasks");
  await addTask(page, "History essay");

  await page.getByRole("button", { name: "Actions for History essay" }).click();
  await page.getByRole("menuitem", { name: "Edit" }).click();
  await page.getByLabel("Title", { exact: true }).fill("History essay draft");
  await page.getByRole("button", { name: "Add step" }).click();
  await page.keyboard.type("Find sources");
  await expectAccessible(page);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(column(page, "To-Do").getByText("0/1")).toBeVisible();

  await page.getByRole("button", { name: "Actions for History essay draft" }).click();
  await page.getByRole("menuitem", { name: "Move to Complete" }).click();
  const complete = column(page, "Complete");
  await expect(complete.getByText("History essay draft")).toBeVisible();
  // The board shows the move before it is saved, and a reload before that would cancel the save.
  await expect
    .poll(async () => (await pool.query(`SELECT status FROM tasks WHERE user_id = $1`, [user.id])).rows)
    .toEqual([{ status: "done" }]);
  await page.reload();
  await expect(complete.getByText("History essay draft")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Actions for History essay draft" }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "No tasks yet" })).toBeVisible();
});

test("move a card with the keyboard and keep focus on it", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await addTask(page, "Lab report");

  const menu = page.getByRole("button", { name: "Actions for Lab report" });
  await menu.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menuitem", { name: "Edit" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("menuitem", { name: "Move to In-Progress" })).toBeFocused();
  await page.keyboard.press("Enter");

  await expect(column(page, "In-Progress").getByText("Lab report")).toBeVisible();
  await expect(menu).toBeFocused();
});

test("archive a task and restore it", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await addTask(page, "Old reading");
  await page.getByRole("button", { name: "Actions for Old reading" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.getByText("Task archived")).toBeVisible();

  await page.getByRole("link", { name: "Archived tasks" }).click();
  await page.getByRole("button", { name: "Restore Old reading" }).click();
  await expect(page.getByRole("heading", { name: "No archived tasks" })).toBeVisible();

  await page.getByRole("link", { name: "Back to tasks" }).click();
  await expect(column(page, "To-Do").getByText("Old reading")).toBeVisible();
});

test("one column at a time on a phone", { tag: "@phone" }, async ({ userPage: page, isMobile }) => {
  test.skip(!isMobile, "Larger screens show every column.");
  await page.goto("/tasks");
  await addTask(page, "Essay");
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);

  await page.getByRole("button", { name: "Actions for Essay" }).click();
  await page.getByRole("menuitem", { name: "Move to Complete" }).click();
  await expect(column(page, "To-Do").getByText("Nothing here")).toBeVisible();
  await page.getByRole("tab", { name: "Complete" }).click();
  await expect(page.getByRole("heading", { level: 3, name: "Essay" })).toBeVisible();
});

test("moving a card away on a phone stays in place, and can be undone", { tag: "@phone" }, async ({
  userPage: page,
  isMobile,
  user,
  pool,
}) => {
  test.skip(!isMobile, "Larger screens show where the card went.");
  await pool.query(
    `INSERT INTO tasks (user_id, title, position) SELECT $1, 'Task ' || n, chr(64 + n) FROM generate_series(1, 20) n`,
    [user.id],
  );
  const saved = async () =>
    (await pool.query(`SELECT status FROM tasks WHERE user_id = $1 AND title = 'Task 20'`, [user.id])).rows[0].status;
  await page.goto("/tasks");
  const menu = page.getByRole("button", { name: "Actions for Task 20" });
  await menu.scrollIntoViewIfNeeded();
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(200);
  await menu.click();
  await page.getByRole("menuitem", { name: "Move to Complete" }).click();

  await expect(page.getByText("Moved to Complete", { exact: true })).toBeVisible();
  // The card above is the last one now, and still where the student was looking.
  await expect(page.getByRole("button", { name: "Actions for Task 19" })).toBeFocused();
  await expect(page.getByRole("button", { name: "Actions for Task 19" })).toBeInViewport();
  expect(await saved()).toBe("done");

  await page.getByRole("button", { name: "Undo" }).click();
  await expect(menu).toBeFocused();
  await expect(page.getByRole("heading", { level: 3 }).filter({ visible: true }).last()).toHaveText("Task 20");
  await expect.poll(saved).toBe("todo");
});

test("signing out in another tab does not take a new task away", async ({
  userPage: page,
  user,
  pool,
}) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByLabel("Title").fill("Lab report");
  await pool.query(`DELETE FROM session WHERE user_id = $1`, [user.id]);
  await page.getByRole("button", { name: "Add task" }).click();

  await expect(page.getByRole("alert").filter({ hasText: "signed out" })).toBeVisible();
  await expect(page.getByLabel("Title")).toHaveValue("Lab report");
  await expect(page).toHaveURL("/tasks");
});

test("filter the board, and keep it through a reload and an open task", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, priority, due_date)
     VALUES ($1, 'Essay', 'F', 'todo', 'high', (now() AT TIME ZONE 'America/New_York')::date),
            ($1, 'Reading', 'V', 'todo', 'low', NULL)`,
    [user.id],
  );
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Filter" }).click();
  await page.getByRole("checkbox", { name: "High" }).click();
  await expect(page.getByText("Showing 1 of 2")).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("combobox", { name: "Due" }).click();
  await page.getByRole("option", { name: "Today" }).click();
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL("/tasks?priority=high&due=today");
  await expect(page.getByRole("link", { name: "Reading" })).toHaveCount(0);

  await page.reload();
  await expect(page.getByText("Showing 1 of 2")).toBeVisible();
  await page.getByRole("link", { name: "Essay" }).click();
  await expect(page.getByRole("dialog", { name: "Essay" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL("/tasks?priority=high&due=today");

  await page.getByRole("button", { name: "Clear filter" }).click();
  await expect(page.getByRole("link", { name: "Reading" })).toBeVisible();
  await expect(page).toHaveURL("/tasks");
  await expect(page.getByRole("button", { name: "Filter" })).toBeFocused();
});
