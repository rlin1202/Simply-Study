import type { Page } from "@playwright/test";

import { expect, test } from "./test";

/*
 * Next.js drops the Focus page when an action leads to another page, and once three other pages were
 * open. Back then builds it from what the server sent before.
 */

const startButton = (page: Page) => page.getByRole("button", { name: "Start focusing" });
const endButton = (page: Page) => page.getByRole("button", { name: "End session" });
const returning = (page: Page) => page.getByText("Resume or end?");

/** As the server sent it, the page has an open session. */
async function openWithSession(page: Page) {
  await page.goto("/focus");
  await startButton(page).click();
  await expect(endButton(page)).toBeVisible();
  await page.reload();
  await expect(returning(page)).toBeVisible();
}

async function endSession(page: Page) {
  await endButton(page).click();
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(startButton(page)).toBeVisible();
}

/** Visits so many pages that Next.js no longer keeps Focus, and goes back to the first of them. */
async function goFarAndBack(page: Page) {
  const names = ["Tasks", "Calendar", "Notes", "Journal"];
  for (const name of names) {
    await page.getByRole("link", { name, exact: true }).first().click();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }
  for (const name of ["Notes", "Calendar", "Tasks"]) {
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
  }
}

test("a session that has ended stays over after writing about it and Back", async ({ userPage: page }) => {
  await openWithSession(page);
  await endSession(page);
  await page.getByRole("button", { name: "Write about this session" }).click();
  await expect(page.getByLabel("Text", { exact: true })).toBeFocused();
  await page.goBack();
  await expect(startButton(page)).toBeVisible();
  await expect(returning(page)).toBeHidden();
});

test("a session that has ended stays over after Back from several pages", async ({ userPage: page }) => {
  await openWithSession(page);
  await endSession(page);
  await goFarAndBack(page);
  await page.goBack();
  await expect(startButton(page)).toBeVisible();
  await expect(returning(page)).toBeHidden();
});

test("a session that was started, its scratchpad and its last notes are there after several pages", async ({ userPage: page }) => {
  await page.goto("/focus");
  await startButton(page).click();
  const scratchpad = page.getByRole("textbox", { name: "Scratchpad" });
  await scratchpad.fill("mean = 4.2");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await endButton(page).click();
  await page.getByLabel("Where I stopped").fill("Page 4");
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Leave focus" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await goFarAndBack(page);
  // Home, and then Focus.
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.goBack();

  await expect(returning(page)).toBeVisible();
  await expect(scratchpad).toHaveValue("mean = 4.2");
  await endButton(page).click();
  await expect(page.getByLabel("Where I stopped")).toHaveValue("Page 4");
});

test("the scratchpad of another tab stays after several pages, once this tab has shown it", async ({ userPage: page, user, pool }) => {
  await page.goto("/focus");
  await startButton(page).click();
  const scratchpad = page.getByRole("textbox", { name: "Scratchpad" });
  await scratchpad.fill("mean = 4.2");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Leave focus" }).click();
  await goFarAndBack(page);
  await pool.query("UPDATE focus_sessions SET scratchpad_md = 'from the other tab' WHERE user_id = $1", [user.id]);
  await page.getByRole("link", { name: "Focus", exact: true }).first().click();
  await expect(scratchpad).toHaveValue("from the other tab");

  await page.getByRole("link", { name: "Leave focus" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await goFarAndBack(page);
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(scratchpad).toHaveValue("from the other tab");
});

test("a saved scratchpad stays after several pages when the page got newer tasks meanwhile", async ({ userPage: page, user, pool }) => {
  await page.goto("/focus");
  await startButton(page).click();
  const scratchpad = page.getByRole("textbox", { name: "Scratchpad" });
  await scratchpad.fill("mean = 4.2");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // Opening the week asks the server for the page again, which keeps what is on the screen.
  await pool.query("INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, 'Lab report', 'V', current_date)", [user.id]);
  await page.getByRole("button", { name: "This week" }).click();
  await expect(page.getByText("Lab report")).toBeVisible();

  await page.getByRole("link", { name: "Leave focus" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await goFarAndBack(page);
  await page.goBack();
  await expect(page).toHaveURL("/");
  await page.goBack();
  await expect(scratchpad).toHaveValue("mean = 4.2");
});
