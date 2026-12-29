import { BASE_URL } from "./env";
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
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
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

for (const { path, field } of [
  { path: "/login", field: "Password" },
  { path: "/sign-up", field: "Password" },
  { path: "/reset-password?token=abc", field: "New password" },
]) {
  test(`a password sent from ${path} before its JavaScript loads stays out of the address`, async ({
    page,
  }) => {
    await page.route("**/*.js*", (route) => route.abort());
    await page.goto(path);
    await page.getByLabel(field, { exact: true }).fill("correct horse battery");
    const sent = page.waitForRequest((request) => request.method() === "POST");
    await page.getByLabel(field, { exact: true }).press("Enter");
    await sent;
    await page.waitForLoadState("domcontentloaded");

    expect(page.url()).toBe(new URL(path, page.url()).href);
    await expect(page.getByLabel(field, { exact: true })).toBeVisible();
  });
}

test("no other site may show the app in a frame", async ({ request }) => {
  const headers = (await request.get("/login")).headers();

  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});

test("another address of the app doesn't blame the password", async ({ page }) => {
  // The same server, but not the address in BETTER_AUTH_URL.
  await page.goto(`${BASE_URL.replace("localhost", "127.0.0.1")}/login`);
  await page.getByLabel("Username or email").fill("ada");
  await page.getByLabel("Password", { exact: true }).fill("correct horse battery");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByText("Signing in doesn't work at this address.")).toBeVisible();

  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(page.getByText("Signing in doesn't work at this address.")).toHaveCount(2);
});
