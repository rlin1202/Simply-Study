import { BASE_URL } from "./env";
import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const HEADLINE = "Everything you study with, on one desk";

for (const colorScheme of ["light", "dark"] as const) {
  test(`a signed-out visitor sees the landing page in ${colorScheme}`, { tag: "@phone" }, async ({ page }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/");
    await expect(page).toHaveURL("/");
    await expect(page.locator("html")).toHaveClass(new RegExp(colorScheme));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
  });
}

test("the landing page fits a 320px window", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(HEADLINE);
  await expectNoSidewaysScroll(page);
});

test("the landing page leads to sign-up, login and each section", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("link", { name: "Notes" }).click();
  await expect(page.getByRole("heading", { name: "Notes that save themselves" })).toBeInViewport();

  await page.getByRole("link", { name: "Sign in" }).first().click();
  await expect(page).toHaveURL("/login");
  await page.goBack();
  await page.getByRole("link", { name: "Create an account" }).first().click();
  await expect(page).toHaveURL("/sign-up");
});

test("Home stays Home for someone who is signed in", async ({ userPage: page }) => {
  await page.goto("/");
  await expect(page).toHaveTitle(/^Home/);
  await expect(page.getByText(HEADLINE)).toHaveCount(0);
});

test("an old session cookie leads to the login page", async ({ page }) => {
  await page
    .context()
    .addCookies([{ name: "better-auth.session_token", value: "old.cookie", url: BASE_URL }]);
  await page.goto("/");
  await expect(page).toHaveURL("/login");
});
