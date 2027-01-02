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

test("a message over an open dialog can be used, and presses nothing behind it", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, done_until)
     VALUES ($1, 'Pay rent', now() - interval '1 minute', 'UTC', now() - interval '1 hour')`,
    [user.id],
  );
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at, last_active_at, planned_work_minutes, planned_break_minutes)
     VALUES ($1, 'flowtime', 'running', 'work', now() - interval '80 minutes', now() - interval '40 minutes', NULL, NULL)`,
    [user.id],
  );
  await page.goto("/focus");
  const message = page.locator("[data-sonner-toast]");
  await expect(message).toBeVisible();
  await page.getByRole("button", { name: "End session" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Where I stopped").fill("Question 4");

  await message.getByRole("button", { name: /Done/, includeHidden: true }).click();
  // The reminder itself is still fading out then, and its button says the same.
  await expect(page.locator("[data-sonner-toast][data-type=success]").filter({ hasText: "Done: Pay rent" })).toBeVisible();
  await expect(dialog.getByLabel("Where I stopped")).toHaveValue("Question 4");
  const saved = async () => {
    const { rows } = await pool.query(
      `SELECT status, (SELECT done_until > now() - interval '5 minutes' FROM reminders WHERE user_id = $1) AS done
       FROM focus_sessions WHERE user_id = $1`,
      [user.id],
    );
    return rows;
  };
  await expect.poll(saved).toEqual([{ status: "running", done: true }]);
});

test("a message never covers the last button of a dialog", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO reminders (user_id, title, starts_at, timezone, done_until)
     VALUES ($1, 'Pay rent', now() - interval '1 minute', 'UTC', now() - interval '1 hour')`,
    [user.id],
  );
  await pool.query(`INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V')`, [user.id]);
  await page.goto("/tasks");
  await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  const dialog = page.getByRole("dialog");
  const question = page.getByRole("alertdialog");
  // A phone, a small one, one on its side, and a tablet, where the message has the width of a phone.
  for (const [width, height] of [[412, 839], [320, 568], [780, 360], [1024, 600]]) {
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "New task" }).first().click();
    // A trial checks that nothing else would get the click.
    await dialog.getByRole("button", { name: "Add task" }).click({ trial: true });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    await page.getByRole("link", { name: "Essay" }).click();
    await dialog.getByRole("button", { name: "Edit" }).click({ trial: true });
    await dialog.getByRole("button", { name: "Delete" }).click();
    await question.getByRole("button", { name: "Delete" }).click({ trial: true });
    await question.getByRole("button", { name: "Cancel" }).click();
    await expect(question).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // From 1024px the menu is always beside the page.
    if (width >= 1024) continue;
    await page.getByRole("button", { name: "Open menu" }).click();
    await dialog.getByRole("button", { name: "Sign out" }).click({ trial: true });
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
  }
  // It was there the whole time.
  await expect(page.locator("[data-sonner-toast]")).toBeVisible();
});
