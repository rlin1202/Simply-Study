import { expect, expectAccessible, test } from "./test";

test("a signed-out visitor is sent to the login page", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/tasks");

  await expect(page).toHaveURL("/login");
  await expect(page.getByRole("button", { name: "Continue with Google" })).toBeVisible();
  await expectAccessible(page);
});

test("the login page explains why an email was refused", async ({ page }) => {
  await page.goto("/login?error=email_not_verified");

  await expect(page.getByRole("alert").filter({ hasText: "isn't verified" })).toBeVisible();
});

test("signing out ends the session", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/login");

  await page.goto("/tasks");
  await expect(page).toHaveURL("/login");
});
