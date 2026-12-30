import { expect, expectAccessible, test } from "./test";

test("add a repeating reminder, edit it and delete it", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/reminders");
  await expect(page.getByRole("heading", { name: "No reminders yet" })).toBeVisible();
  await page.getByRole("button", { name: "New reminder" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Remind me to").fill("Water the plants");
  await dialog.getByLabel("Time (optional)").fill("11:59 PM");
  await dialog.getByRole("combobox", { name: "Repeats" }).click();
  await page.getByRole("option", { name: "Every day" }).click();
  await expectAccessible(page, "[role=dialog]");
  await dialog.getByRole("button", { name: "Add reminder" }).click();

  const coming = page.getByRole("region", { name: "Coming up" });
  await expect(coming.getByText("Every day")).toBeVisible();
  await expect(page.getByRole("button", { name: "New reminder" })).toBeFocused();
  await expectAccessible(page);

  const edit = page.getByRole("button", { name: "Edit Water the plants" });
  await edit.click();
  await dialog.getByLabel("Remind me to").fill("Water the cactus");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(coming.getByText("Water the cactus")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit Water the cactus" })).toBeFocused();

  await page.getByRole("button", { name: "Delete Water the cactus" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No reminders yet" })).toBeVisible();
  await expect(page.getByRole("button", { name: "New reminder" })).toBeFocused();
});

test("a reminder shows up while the student is on another page", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, done_until)
     VALUES ($1, 'Call home', date_trunc('minute', now()) + interval '20 minutes', 'America/New_York', now())`,
    [user.id],
  );
  await page.clock.install();
  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "No notes yet" })).toBeVisible();
  await expect(page.getByText("Call home")).toHaveCount(0);
  // The server's clock can't be moved, so it still says that this time hasn't come.
  await page.clock.fastForward("21:00");
  await expect(page.getByText("Call home", { exact: true })).toBeVisible();
  await expectAccessible(page);
  await page.getByRole("button", { name: /^Done ?: Call home$/ }).click();
  await expect(page.getByText("This reminder is no longer there")).toBeVisible();
});

test("Home lists what is due, and Done can be undone", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, rrule, done_until)
     VALUES ($1, 'Take a break', date_trunc('minute', now()) - interval '5 minutes', 'America/New_York', 'FREQ=DAILY', now() - interval '1 hour')`,
    [user.id],
  );
  await page.goto("/");
  const panel = page.getByRole("region", { name: "Reminders" });
  await panel.getByRole("button", { name: "Done: Take a break" }).click();
  await expect(panel).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).focus();
  await page.keyboard.press("Enter");
  await expect(panel.getByRole("button", { name: "Done: Take a break" })).toBeFocused();
  await expectAccessible(page);
  await panel.getByRole("link", { name: "All reminders" }).click();
  await expect(page.getByRole("region", { name: "Due now" }).getByText("Every day")).toBeVisible();
});

test("a message is gone after signing out", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, done_until)
     VALUES ($1, 'Private thing', now() - interval '5 minutes', 'UTC', now() - interval '1 hour')`,
    [user.id],
  );
  await page.goto("/notes");
  await expect(page.getByText("Private thing", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).not.toHaveURL(/notes/);
  await expect(page.getByText("Private thing")).toHaveCount(0);
});

test("a reminder without a time shows in the calendar", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/reminders");
  await page.getByRole("button", { name: "New reminder" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Remind me to").fill("Buy milk");
  await dialog.getByRole("button", { name: "Add reminder" }).click();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("Buy milk", { exact: true })).toBeVisible();

  await page.goto("/calendar");
  const edit = page.getByRole("button", { name: "Edit Buy milk" });
  await expect(edit).toBeVisible();
  await expect(page.getByRole("region", { name: "Upcoming" }).getByText("Buy milk")).toBeVisible();
  await expectAccessible(page);
  await edit.click();
  await dialog.getByLabel("Remind me to").fill("Buy bread");
  await expectAccessible(page, "[role=dialog]");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("button", { name: "Edit Buy bread" })).toBeFocused();

  await page.getByRole("button", { name: "Week", exact: true }).click();
  await page.getByRole("button", { name: /^Buy bread, reminder, All day/ }).click();
  await expect(page.getByRole("heading", { name: "Buy bread" })).toBeFocused();
  await expectAccessible(page);
});
