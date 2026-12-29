import { NO_DATABASE_URL } from "./env";
import { expect, expectAccessible, test } from "./test";

test.use({ baseURL: NO_DATABASE_URL });

for (const path of ["/", "/tasks", "/notes", "/settings/account"]) {
  test(`${path} keeps its navigation while the database is down`, async ({ userPage: page }) => {
    await page.goto(path);
    // The wording differs, because some pages only lose one part.
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Journal", exact: true })).toBeVisible();
  });
}

test("the login page still shows its form while the database is down", async ({ userPage: page }) => {
  await page.goto("/login");
  await expect(page.getByRole("heading", { name: "Sign in to Simply Study" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
  // The check for a session arrives after the form. Give its failure time to replace the page.
  await page.waitForLoadState("networkidle");
  await expect(page.getByRole("button", { name: "Sign in", exact: true })).toBeVisible();
});

test("a page outside the app has its own error page", async ({ userPage: page }) => {
  await page.goto("/welcome");
  await expect(page.getByRole("heading", { name: "Something went wrong" })).toBeVisible();
  await expectAccessible(page);
});

test("signing out while the database is down says that the session goes on", async ({
  userPage: page,
}) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "couldn't end the session" })).toBeVisible();
  expect((await page.context().cookies()).filter(({ name }) => name.includes("session_token"))).toEqual([]);
});
