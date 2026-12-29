import type { Page } from "@playwright/test";

import { expect, test } from "./test";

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
  await expect(page.getByText("No archived tasks")).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
  await page.getByRole("link", { name: "Back to tasks" }).press("Enter");
  await expect(page.getByText("No tasks yet")).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();

  if (!isMobile) return;
  await page.getByRole("button", { name: "Open menu" }).press("Enter");
  await page.getByRole("dialog").getByRole("link", { name: "Journal" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No entries yet" })).toBeVisible();
  await expect.poll(() => isInMain(page)).toBe(true);
});

test("going back from a note keeps the keyboard in the page", { tag: "@phone" }, async ({
  userPage: page,
  isMobile,
}) => {
  test.skip(!isMobile, "A large screen shows the list next to the note, without a way back.");
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  // The page chose this field itself.
  await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
  await page.getByRole("link", { name: "Back" }).press("Enter");
  await expect(page.getByRole("link", { name: /Untitled note/ })).toBeVisible();
  await expect(page.getByRole("main")).toBeFocused();
});

test("a link in the sidebar keeps the focus", async ({ userPage: page }) => {
  await page.goto("/");
  const link = page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Notes" });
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
