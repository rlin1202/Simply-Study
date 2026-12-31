import { expect, test } from "./test";

test("a reminder's message never covers what has the keyboard focus", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, done_until)
     VALUES ($1, 'Pay rent', now() - interval '1 minute', 'UTC', now() - interval '1 hour')`,
    [user.id],
  );
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, completed_at)
     SELECT $1, 'Task ' || n, 'V' || n || 'V', status, CASE status WHEN 'done' THEN now() END
     FROM generate_series(1, 12) n, unnest(ARRAY['todo', 'done']) status`,
    [user.id],
  );
  for (const [width, height] of [[360, 660], [640, 400], [1280, 800]]) {
    await page.setViewportSize({ width, height });
    await page.goto("/tasks");
    const message = page.locator("[data-sonner-toast]");
    await expect(message).toBeVisible();
    const focused = page.locator("main :focus");
    await page.getByRole("button", { name: "New task" }).first().focus();
    for (let i = 0; i < 60 && (await focused.count()) > 0; i++) {
      const [a, b] = [await focused.boundingBox(), await message.boundingBox()];
      const isCovered =
        a && b && a.y >= b.y && a.y + a.height <= b.y + b.height && a.x >= b.x && a.x + a.width <= b.x + b.width;
      expect(isCovered, `${width}px, ${await focused.evaluate((element) => element.outerHTML.slice(0, 120))}`).toBe(false);
      await page.keyboard.press("Tab");
    }
  }
});

test("a message grows with the text of the browser", async ({ userPage: page, user, pool }) => {
  await pool.query(`INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V')`, [user.id]);
  await page.goto("/tasks");
  await page.addStyleTag({ content: "html { font-size: 32px }" });
  await page.getByRole("button", { name: "Actions for Essay" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  await expect(page.locator("[data-sonner-toast] [data-title]")).toHaveCSS("font-size", "28px");
});

test("the color picker shows its colors in high contrast", async ({ userPage: page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByRole("button", { name: /^Color/ }).click();
  const colors = await form
    .getByRole("group", { name: "Quick picks" })
    .locator("label > span")
    .evaluateAll((circles) => circles.map((circle) => getComputedStyle(circle).backgroundColor));
  expect(new Set(colors).size).toBe(5);
  await expect(page.locator("[data-color-square]")).toHaveCSS("forced-color-adjust", "none");
  await expect(form.getByRole("slider", { name: "Hue" })).toHaveCSS("forced-color-adjust", "none");
});
