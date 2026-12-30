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

test("a renamed tag changes on the board and a deleted one leaves the task", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
  isMobile,
}) => {
  await pool.query(
    `WITH task AS (
       INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V') RETURNING id
     ), tag AS (
       INSERT INTO tags (user_id, name, color_token) VALUES ($1, 'Maths', 'info') RETURNING id
     )
     INSERT INTO task_tags (user_id, task_id, tag_id) SELECT $1, task.id, tag.id FROM task, tag`,
    [user.id],
  );
  const openFromMenu = async (name: string) => {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).filter({ visible: true }).click();
    await page.getByRole("link", { name }).filter({ visible: true }).first().click();
  };
  const main = page.getByRole("main").filter({ visible: true });

  await page.goto("/tasks");
  await expect(main.getByText("Maths")).toBeVisible();
  await openFromMenu("Settings");
  await page.getByRole("navigation", { name: "Settings" }).getByRole("link", { name: "Tags" }).click();
  await expect(main.getByText("1 task")).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await page.getByRole("button", { name: "Edit Maths" }).click();
  await expectAccessible(page);
  await page.getByLabel("Name", { exact: true }).fill("Algebra");
  await page.getByRole("button", { name: "Save" }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: "Edit Algebra" })).toBeFocused();

  // The board was open before, and Next.js may still hold it.
  await openFromMenu("Tasks");
  await expect(main.getByText("Algebra")).toBeVisible();
  await expect(main.getByText("Maths")).toBeHidden();

  await page.goto("/settings/tags");
  await page.getByRole("button", { name: "Delete Algebra" }).click();
  await expect(page.getByText("will be removed from 1 task.")).toBeVisible();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No tags yet" })).toBeVisible();
  await expectAccessible(page);

  await openFromMenu("Tasks");
  await expect(main.getByText("Essay")).toBeVisible();
  await expect(main.getByText("Algebra")).toBeHidden();
});

test("a tag gets any color from the picker", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
  isMobile,
}) => {
  await pool.query(
    `WITH task AS (
       INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V') RETURNING id
     ), tag AS (
       INSERT INTO tags (user_id, name, color_token) VALUES ($1, 'Maths', 'info') RETURNING id
     )
     INSERT INTO task_tags (user_id, task_id, tag_id) SELECT $1, task.id, tag.id FROM task, tag`,
    [user.id],
  );
  await page.goto("/settings/tags");
  await page.getByRole("button", { name: "Edit Maths" }).click();
  await page.getByRole("button", { name: /^Color/ }).click();
  const square = page.locator("[data-color-square]");
  const code = page.getByLabel("Hex code");

  // Typing moves the picker, and the picker writes the code.
  await code.fill("00ffff");
  await expect(page.getByRole("slider", { name: "Hue" })).toHaveValue("180");
  const box = (await square.boundingBox())!;
  const middle = { x: box.width / 2, y: box.height / 2 };
  if (isMobile) await square.tap({ position: middle });
  else await square.click({ position: middle });
  // A pixel is 0.7%, and the dialog can start at half a pixel.
  await expect(page.getByRole("slider", { name: "Saturation" })).toHaveValue(/^(49|50|51)$/);
  await expect(page.getByRole("slider", { name: "Brightness" })).toHaveValue(/^(49|50|51)$/);
  await expect(code).not.toHaveValue("#00ffff");
  await expectAccessible(page);

  if (!isMobile) {
    // Dragging goes on outside the square and stops at its edge.
    await square.hover({ position: middle });
    await page.mouse.down();
    await page.mouse.move(box.x + box.width + 40, box.y - 40, { steps: 4 });
    await page.mouse.up();
    await expect(code).toHaveValue("#00ffff");
  }

  await code.fill("#7C3AED");
  await page.getByRole("button", { name: "Save" }).filter({ visible: true }).click();
  await expect(page.getByRole("button", { name: "Edit Maths" })).toBeFocused();
  const { rows } = await pool.query(`SELECT color_token FROM tags WHERE user_id = $1`, [user.id]);
  expect(rows).toEqual([{ color_token: "#7c3aed" }]);
  await expectAccessible(page);

  await page.goto("/tasks");
  const badge = page.getByRole("main").getByText("Maths").locator("..");
  await expect(badge).toHaveCSS("background-color", "rgb(124, 58, 237)");
  await expect(badge).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.getByRole("link", { name: "Essay" }).filter({ visible: true }).click();
  const viewBadge = page.getByRole("dialog").getByText("Maths").locator("..");
  await expect(viewBadge).toHaveCSS("background-color", "rgb(124, 58, 237)");
  await expectAccessible(page);
});

test("one timezone drives the board and the calendar", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
  isMobile,
}) => {
  await pool.query(`INSERT INTO user_profiles (user_id, timezone) VALUES ($1, 'America/New_York')`, [
    user.id,
  ]);
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, due_at) VALUES ($1, 'Essay', 'V', '2030-01-15T15:00:00Z')`,
    [user.id],
  );
  const openFromMenu = async (name: string) => {
    if (isMobile) await page.getByRole("button", { name: "Open menu" }).filter({ visible: true }).click();
    await page.getByRole("link", { name }).filter({ visible: true }).first().click();
  };
  const main = page.getByRole("main").filter({ visible: true });

  await page.goto("/tasks");
  await expect(main.getByText("Jan 15, 2030, 10:00 AM")).toBeVisible();
  await openFromMenu("Settings");
  await page
    .getByRole("navigation", { name: "Settings" })
    .getByRole("link", { name: "Preferences" })
    .click();

  // The browser is in New York too, so there is nothing to offer yet.
  const field = page.getByRole("button", { name: "Your timezone" });
  await expect(field).toHaveText("New York");
  await expect(page.getByText("This device is set to")).toHaveCount(0);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  await field.press("Enter");
  await expectAccessible(page, "[data-slot=popover-content]");
  await expect(page.getByRole("option", { name: "New York" })).toBeInViewport();
  await page.keyboard.type("tokyo");
  await expect(page.getByRole("option")).toHaveText(["Tokyo"]);
  await page.keyboard.press("Enter");
  await expect(field).toHaveText("Tokyo");
  await expect(page.getByText("Timezone saved")).toBeVisible();
  await expect(page.getByText("This device is set to New York time.")).toBeVisible();
  await expectAccessible(page);

  await openFromMenu("Tasks");
  await expect(main.getByText("Jan 16, 2030, 12:00 AM")).toBeVisible();
  await page.goto("/calendar?date=2030-01-16");
  await expect(main.getByText("Due 12:00 AM")).toBeVisible();

  await page.goto("/settings/preferences");
  await page.getByRole("button", { name: "Use New York" }).click();
  await expect(field).toHaveText("New York");
  await expect(field).toBeFocused();
  await expect(page.getByRole("button", { name: "Use New York" })).toHaveCount(0);
  await expect(page.getByText("Timezone saved")).toBeVisible();
  const { rows } = await pool.query(
    `SELECT p.timezone, t.due_at FROM user_profiles p JOIN tasks t USING (user_id) WHERE user_id = $1`,
    [user.id],
  );
  expect(rows).toEqual([
    { timezone: "America/New_York", due_at: new Date("2030-01-15T15:00:00Z") },
  ]);
});
