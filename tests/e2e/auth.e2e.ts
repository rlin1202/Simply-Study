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
    await page.getByLabel(field).fill("correct horse battery");
    const sent = page.waitForRequest((request) => request.method() === "POST");
    await page.getByLabel(field).press("Enter");
    await sent;
    await page.waitForLoadState("domcontentloaded");

    expect(page.url()).toBe(new URL(path, page.url()).href);
    await expect(page.getByLabel(field)).toBeVisible();
  });
}

test("no other site may show the app in a frame", async ({ request }) => {
  const headers = (await request.get("/login")).headers();

  expect(headers["x-frame-options"]).toBe("DENY");
  expect(headers["content-security-policy"]).toContain("frame-ancestors 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
});
