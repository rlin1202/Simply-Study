import { NO_DATABASE_URL } from "./env";
import { expect, expectAccessible, test } from "./test";

test.use({ baseURL: NO_DATABASE_URL });

const NO_NOTE = "00000000-0000-4000-8000-000000000000";

for (const path of ["/", "/tasks", "/calendar", "/notes", `/notes?folder=${NO_NOTE}`, `/notes/${NO_NOTE}`, "/journal", `/journal/${NO_NOTE}`, "/reminders", "/settings/account"]) {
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
  // The check for a session arrives after the form, and its failure must not replace it. The page
  // has loaded completely by now, and this button only works once React has gone through it.
  await page.getByRole("button", { name: "Show password" }).click();
  await expect(page.getByRole("button", { name: "Hide password" })).toBeVisible();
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
