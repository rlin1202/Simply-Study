import type { Page } from "@playwright/test";

import { expect, holdSaves, test } from "./test";

const isInMain = (page: Page) =>
  page.evaluate(() => Boolean(document.activeElement?.closest("main")?.checkVisibility()));

test("a link inside a page leads the keyboard into the next page", { tag: "@phone" }, async ({
  userPage: page,
  isMobile,
}) => {
  await page.goto("/");
  // Nothing takes the focus on the first page, so Tab starts at the skip link.
  await expect(page.getByRole("link", { name: "All notes" })).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();

  await page.getByRole("link", { name: "All notes" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await page.keyboard.press("Tab");
  expect(await isInMain(page)).toBe(true);

  await page.goto("/tasks");
  await page.getByRole("link", { name: "Archived tasks" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No archived tasks" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("link", { name: "Back to tasks" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No tasks yet" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();

  if (!isMobile) return;
  await page.getByRole("button", { name: "Open menu" }).press("Enter");
  await page.getByRole("dialog").getByRole("link", { name: "Journal" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No entries yet" })).toBeVisible();
  await expect.poll(() => isInMain(page)).toBe(true);
});

test("going back from a note keeps the keyboard in the page", { tag: "@phone" }, async ({
  userPage: page,
}) => {
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  // The page chose this field itself.
  await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
  await page.getByRole("link", { name: "Back" }).press("Enter");
  // Nothing was typed, so the note isn't kept.
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
});

test("a link in the sidebar keeps the focus", async ({ userPage: page }) => {
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Notes" });
  // Before React has started, the browser itself loads the next page, and that starts without a focus.
  await expect
    .poll(() => link.evaluate((node) => Object.keys(node).some((key) => key.startsWith("__reactProps$"))))
    .toBe(true);
  await link.press("Enter");
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(link).toBeFocused();
});

test("the timer never covers the task that has the focus", async ({ userPage: page, user, pool }) => {
  for (let i = 0; i < 12; i++) {
    await pool.query(
      `INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, $2, $3, current_date)`,
      [user.id, `Task ${i}`, `a${String.fromCharCode(66 + i)}`],
    );
  }
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto("/focus");
  await page.getByRole("button", { name: "Start focusing" }).click();
  await page.getByRole("button", { name: "This week" }).first().click();
  const tasks = page.getByRole("region", { name: "This week" }).getByRole("button");
  await tasks.last().focus();
  for (let i = 0; i < 11; i++) {
    await page.keyboard.press("Shift+Tab");
    const covered = await page.evaluate(() => {
      const task = document.activeElement!.getBoundingClientRect();
      const card = document.querySelector('[role="timer"]')!.closest('[data-slot="card"]')!;
      return card.getBoundingClientRect().bottom - task.top;
    });
    expect(covered).toBeLessThanOrEqual(0);
  }
});

test("a save that fails keeps the focus on what was pressed", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Essay");
  await page.context().setOffline(true);
  const add = dialog.getByRole("button", { name: "Add task" });
  await add.press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("didn't save");
  await expect(add).toBeFocused();
  await dialog.getByLabel("Title").press("Enter");
  await expect(dialog.getByRole("alert")).toContainText("didn't save");
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await page.context().setOffline(false);

  await page.goto("/focus");
  const start = page.getByRole("button", { name: "Start focusing" });
  await expect(start).toBeVisible();
  await page.context().setOffline(true);
  await start.press("Enter");
  await expect(page.getByRole("alert").filter({ hasText: "didn't reach" })).toBeVisible();
  await expect(start).toBeFocused();
});

test("removing a due date leads back to the date", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).click();
  const day = page.getByRole("button", { name: /^Due date/ });
  await day.press("Enter");
  await page.keyboard.press("Enter");
  await expect(day).not.toHaveText("Choose a day");
  await page.getByRole("button", { name: "Remove due date" }).press("Enter");
  await expect(day).toHaveText("Choose a day");
  await expect(day).toBeFocused();
});

test("the import error belongs to the field it is about", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO calendar_sources (user_id, name, kind, color_token) VALUES ($1, 'Canvas', 'ics_upload', 'info')`,
    [user.id],
  );
  await page.goto("/calendar");
  await page.getByRole("button", { name: /Import/ }).first().click();
  const preview = page.getByRole("button", { name: "Preview events" });
  await preview.press("Enter");
  const file = page.getByRole("dialog").locator("input[type=file]");
  await expect(file).toBeFocused();
  await expect(file).toHaveAccessibleDescription("Choose an .ics file.");

  await file.setInputFiles({ name: "a.ics", mimeType: "text/calendar", buffer: Buffer.from("no") });
  await preview.press("Enter");
  const target = page.getByRole("combobox", { name: /Update a calendar/ });
  await expect(target).toBeFocused();
  await expect(target).toHaveAccessibleDescription("Choose where the events should go.");
  await expect(file).toHaveAccessibleDescription("");

  await target.press("Enter");
  await page.getByRole("option", { name: "Import as new calendar" }).click();
  await preview.press("Enter");
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  await expect(preview).toBeFocused();
});

test("a retry that works leads the keyboard back to the text", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(
    `INSERT INTO notes (user_id, title) VALUES ($1, 'Essay') RETURNING id`,
    [user.id],
  );
  await page.goto(`/notes/${rows[0].id}`);
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeEditable();
  await page.route("**/api/notes/**", (route) => route.abort());
  await text.pressSequentially("Hello");
  const retry = page.getByRole("button", { name: "Retry sync" });
  await expect(retry).toBeVisible();
  const release = await holdSaves(page, "**/api/notes/**");
  await retry.press("Enter");
  release();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(text).toBeFocused();
});
