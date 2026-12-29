import type { Page } from "@playwright/test";

import { expect, expectAccessible, test } from "./test";

/** Asks for an action that this build doesn't know, like a tab from before an update does. */
async function forgetActions(page: Page) {
  await page.route("**/*", (route) => {
    const headers = route.request().headers();
    if (!headers["next-action"]) return route.fallback();
    return route.continue({ headers: { ...headers, "next-action": "0".repeat(42) } });
  });
}

for (const { path, button } of [
  { path: "/tasks", button: "Sign out" },
  { path: "/settings/account", button: "Sign out all" },
]) {
  test(`"${button}" after an update says that you may still be signed in`, async ({ userPage: page }) => {
    await page.goto(path);
    await forgetActions(page);
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(page.getByRole("alert").filter({ hasText: "You may still be signed in" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Journal", exact: true })).toBeVisible();
    await expectAccessible(page);

    await page.unrouteAll();
    await page.getByRole("button", { name: "Reload" }).click();
    await page.getByRole("button", { name: button, exact: true }).click();
    await expect(page).toHaveURL("/login");
  });
}

test("New note after an update keeps the page and says what to do", async ({ userPage: page }) => {
  await page.goto("/notes");
  await forgetActions(page);
  await page.getByRole("button", { name: "New note" }).first().click();
  const dialog = page.getByRole("alertdialog", { name: "Nothing was created" });
  await expect(dialog).toContainText("The app was updated.");
});
