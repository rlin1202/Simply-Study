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

test("login does not blame the password when the server can't be reached", async ({ page }) => {
  await page.goto("/login");
  await page.route("**/api/auth/**", (route) => route.abort());
  await page.getByLabel("Username or email").fill("ada");
  await page.getByLabel("Password").fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Check your connection" })).toBeVisible();
});

test("signing out offline says that you are still signed in", async ({ userPage: page, context }) => {
  await page.goto("/tasks");
  await context.setOffline(true);
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByText("you are still signed in")).toBeVisible();
  await expect(page).toHaveURL("/tasks");
});

test("an unknown address leads back to the app", { tag: "@phone" }, async ({ page }) => {
  await page.goto("/nope");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Go to Home" })).toHaveAttribute("href", "/");
  await expectAccessible(page);
});
