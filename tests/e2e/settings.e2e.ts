import { expect, expectAccessible, expectNoSidewaysScroll, newUsername, test } from "./test";

test("someone finds Settings and changes their name", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
  isMobile,
}) => {
  await page.goto("/tasks");
  // The loading screen has a menu button too, and its open menu goes away with it.
  await expect(page.getByRole("button", { name: "New task" })).toBeVisible();
  if (isMobile) await page.getByRole("button", { name: "Open menu" }).click();
  await page.getByRole("link", { name: "Settings" }).filter({ visible: true }).click();
  await expect(page).toHaveURL("/settings/profile");
  await expect(page.getByRole("heading", { name: "Settings", level: 1 })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  const username = newUsername();
  await page.getByLabel("First name").fill("Grace");
  await page.getByLabel("Username").fill(username.toUpperCase());
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Profile saved")).toBeVisible();
  await expect(page.getByLabel("Username")).toHaveValue(username);

  await page.reload();
  await expect(page.getByLabel("First name")).toHaveValue("Grace");
  const { rows } = await pool.query(`SELECT name, username FROM "user" WHERE id = $1`, [user.id]);
  expect(rows).toEqual([{ name: "Grace User", username }]);
});

test("the tabs are links that the back button follows", { tag: "@phone" }, async ({
  userPage: page,
}) => {
  await page.goto("/settings");
  await expect(page).toHaveURL("/settings/profile");
  const tabs = page.getByRole("navigation", { name: "Settings" });
  await expect(tabs.getByRole("link", { name: "Profile" })).toHaveAttribute("aria-current", "page");

  await tabs.getByRole("link", { name: "Account" }).click();
  await expect(page).toHaveURL("/settings/account");
  await expect(tabs.getByRole("link", { name: "Account" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("heading", { name: "Signed-in devices" })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await page.goBack();
  await expect(page).toHaveURL("/settings/profile");
});

test("the Account tab sends a password link and signs out every device", async ({
  userPage: page,
  user,
  pool,
}) => {
  // Password links are limited per network, so use one that no other run has used up.
  const part = () => Math.floor(Math.random() * 250) + 1;
  await page.setExtraHTTPHeaders({ "x-forwarded-for": `10.${part()}.${part()}.${part()}` });
  await page.goto("/settings/account");
  await expect(page.getByText(`${user.id}@example.test`)).toBeVisible();
  await page.getByRole("button", { name: "Send link" }).click();
  await expect(page.getByText("The link is on its way.")).toBeVisible();

  // Next.js keeps a page that was left, but the message is old news by then.
  const tabs = page.getByRole("navigation", { name: "Settings" });
  await tabs.getByRole("link", { name: "Profile" }).click();
  await expect(page.getByLabel("First name")).toBeVisible();
  await tabs.getByRole("link", { name: "Account" }).click();
  await expect(page.getByRole("button", { name: "Send link" })).toBeVisible();

  await page.getByRole("button", { name: "Sign out all" }).click();
  await expect(page).toHaveURL("/login");
  const { rowCount } = await pool.query(`SELECT 1 FROM session WHERE user_id = $1`, [user.id]);
  expect(rowCount).toBe(0);
});
