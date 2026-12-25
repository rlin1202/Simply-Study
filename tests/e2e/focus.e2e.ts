import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

async function startSession(page: Page) {
  await page.goto("/focus");
  await page.getByRole("button", { name: "Start focusing" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
}

const timer = (page: Page) => page.getByRole("timer", { name: "Time left" });

test("run, pause and end a session", async ({ userPage: page }) => {
  await startSession(page);
  // The seconds must not be read out one by one.
  await expect(timer(page)).toHaveAttribute("aria-live", "off");
  await expect(timer(page)).toHaveText(/^24:5\d$/);
  await page.getByRole("textbox", { name: "Scratchpad" }).fill("mean = 4.2");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeFocused();
  const pausedAt = await timer(page).innerText();
  // Long enough for a timer that still runs to show another second.
  await page.waitForTimeout(1_500);
  await expect(timer(page)).toHaveText(pausedAt);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(timer(page)).not.toHaveText(pausedAt);

  await page.getByRole("button", { name: "End session" }).click();
  await page.getByLabel("Where I stopped").fill("Question 4b");
  await page.getByLabel("First step next time").fill("Redo the t-test");
  await expectAccessible(page);
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByText("Pick up where you left off")).toBeVisible();
  await expect(page.getByText("Question 4b")).toBeVisible();
});

test("a phase that ended while away waits for an answer", async ({ userPage: page, user, pool }) => {
  await startSession(page);
  // Moves the start back, which is the same to the timer as 25 minutes passing.
  await pool.query(
    `UPDATE focus_sessions SET phase_started_at = now() - interval '26 minutes' WHERE user_id = $1`,
    [user.id],
  );
  await page.reload();
  await expect(page.getByText("Resume or end?")).toBeVisible();
  await expect(page.getByText("Your work phase finished while you were away.")).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("heading", { name: "Break" })).toBeVisible();
  // The planned 25 minutes, not the 26 that passed.
  await expect(page.getByText("Completed: 25 min work")).toBeVisible();
});

test("coming back from another page asks before the timer moves on", async ({ userPage: page, user, pool }) => {
  await startSession(page);
  // A link keeps the Focus page in memory. Loading an address would start it from scratch.
  await page.getByRole("link", { name: "Notes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Notes" })).toBeVisible();
  await page.getByRole("link", { name: "Focus" }).click();
  await expect(page.getByText("This session is still open.")).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  const { rows } = await pool.query(`SELECT current_phase FROM focus_sessions WHERE user_id = $1`, [user.id]);
  expect(rows).toEqual([{ current_phase: "work" }]);
});

test("the timer fits a phone", { tag: "@phone" }, async ({ userPage: page }) => {
  await startSession(page);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});
