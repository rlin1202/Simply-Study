import { expect, expectAccessible, test } from "./test";

test("turn the morning email on, and off again with its link", { tag: "@phone" }, async ({ userPage: page, user, pool, browser }) => {
  await page.goto("/settings/preferences");
  const box = page.getByRole("checkbox", { name: "Morning email" });
  await box.click();
  await expect(page.getByText("Morning email turned on")).toBeVisible();
  await page.reload();
  await expect(box).toBeChecked();
  await expectAccessible(page);

  const { rows } = await pool.query("SELECT unsubscribe_token AS token FROM user_profiles WHERE user_id = $1", [user.id]);
  // Someone who reads the email on a device where they aren't signed in.
  const context = await browser.newContext();
  const signedOut = await context.newPage();
  await signedOut.goto(`/turn-off-email?token=${rows[0].token}`);
  await expectAccessible(signedOut);
  await signedOut.getByRole("button", { name: "Turn it off" }).click();
  await expect(signedOut.getByText("The morning email is off.")).toBeFocused();
  await context.close();

  await page.reload();
  await expect(box).not.toBeChecked();
});

test("a link that belongs to nobody says so", async ({ page }) => {
  await page.goto("/turn-off-email?token=a");
  await page.getByRole("button", { name: "Turn it off" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "This link doesn't work" })).toBeVisible();
});
