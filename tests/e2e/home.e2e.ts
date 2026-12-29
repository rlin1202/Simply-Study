import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const WEEK = "Today and the next 7 days";
const card = (page: Page, name: string) => page.getByRole("region", { name });

test("a new student sees an empty home page and can start from it", { tag: "@phone" }, async ({
  userPage: page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expect(page.getByText(/^Good (morning|afternoon|evening), Test$/)).toBeVisible();
  await expect(card(page, WEEK).getByText("Nothing today.")).toBeVisible();
  await expect(card(page, "Past due")).toHaveCount(0);
  await expect(card(page, "Recent notes").getByText("No notes yet.")).toBeVisible();
  await expect(card(page, "Focus").getByRole("link", { name: "Start focus" })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await card(page, "Journal").getByRole("button", { name: "New entry" }).click();
  await expect(page).toHaveURL(/\/journal\/.+/);
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`home brings everything together in the ${colorScheme} theme`, { tag: "@phone" }, async ({
    userPage: page,
    user,
    pool,
  }) => {
    await page.emulateMedia({ colorScheme });
    await pool.query(
      `INSERT INTO tasks (user_id, title, position, due_date)
       VALUES ($1, 'Return books', 'a1', '2020-01-15'), ($1, 'Lab report', 'a2', current_date + 3)`,
      [user.id],
    );
    await pool.query(`INSERT INTO notes (user_id, title, excerpt) VALUES ($1, 'Enzymes', 'Km')`, [
      user.id,
    ]);
    await pool.query(
      `INSERT INTO journal_entries (user_id, entry_number, entry_date) VALUES ($1, 12, '2020-01-15')`,
      [user.id],
    );
    await pool.query(
      `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at)
       VALUES ($1, 'pomodoro', 'running', 'work', now())`,
      [user.id],
    );

    await page.goto("/");
    await expect(
      card(page, "Past due").getByRole("link", { name: /Return books.*Past due · Jan 15, 2020/ }),
    ).toBeVisible();
    // Today, and the one other day with something on it.
    const days = card(page, WEEK).getByRole("heading", { level: 3 });
    await expect(days).toHaveCount(2);
    await expect(card(page, WEEK).getByText("Lab report")).toBeVisible();
    await expect(card(page, "Recent notes").getByRole("link", { name: /Enzymes/ })).toBeVisible();
    await expect(card(page, "Journal").getByRole("link", { name: /Entry #12/ })).toBeVisible();
    await expect(card(page, "Focus").getByText(/^Work until/)).toBeVisible();
    await expectAccessible(page);
    // The columns are tightest right where they start.
    for (const width of [320, 1024, 1280]) {
      await page.setViewportSize({ width, height: 640 });
      await expectNoSidewaysScroll(page);
    }

    // The whole card leads to the day, not only its name.
    await card(page, WEEK)
      .getByRole("listitem")
      .filter({ hasText: "Lab report", has: page.getByRole("link") })
      .click();
    await expect(page).toHaveURL(/\/calendar\?date=/);
    await expect(page.getByRole("link", { name: "Open tasks: Lab report" })).toBeVisible();
  });
}

test("a late task is finished or gets a new date", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, due_date)
     VALUES ($1, 'Return books', 'a1', 'in_progress', '2020-01-15'), ($1, 'Lab report', 'a2', 'todo', '2020-01-16')`,
    [user.id],
  );
  const saved = async (title: string) =>
    (
      await pool.query(
        `SELECT status, due_date > (now() AT TIME ZONE 'America/New_York')::date AS ahead
         FROM tasks WHERE user_id = $1 AND title = $2`,
        [user.id, title],
      )
    ).rows[0];
  await page.goto("/");
  const pastDue = card(page, "Past due").filter({ visible: true });

  // With the keyboard, and the focus goes on to the task that is left.
  await pastDue.getByRole("button", { name: "Done: Return books" }).press("Enter");
  await expect(pastDue.getByRole("button", { name: "Done: Lab report" })).toBeFocused();
  await expect(page.getByText("Task done")).toBeVisible();
  await expect.poll(() => saved("Return books")).toMatchObject({ status: "done" });
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(pastDue.getByRole("button", { name: "Done: Return books" })).toBeVisible();
  await expect.poll(() => saved("Return books")).toMatchObject({ status: "in_progress" });

  await pastDue.getByRole("button", { name: "New date: Lab report" }).click();
  await expectAccessible(page, '[role="menu"]');
  await page.getByRole("menuitem", { name: /Tomorrow/ }).click();
  await expect(pastDue.getByText("Lab report")).toHaveCount(0);
  await expect(card(page, WEEK).getByText("Lab report")).toBeVisible();
  await expect.poll(() => saved("Lab report")).toMatchObject({ ahead: true });

  await pastDue.getByRole("button", { name: "New date: Return books" }).click();
  await page.getByRole("menuitem", { name: "Choose a day…" }).click();
  await expect(page.getByRole("dialog", { name: "New date" })).toBeVisible();
  await expectAccessible(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(card(page, "Past due")).toHaveCount(0);
  await expect.poll(() => saved("Return books")).toMatchObject({ ahead: true });
});

test("a task that is added shows up when coming back to home", async ({ userPage: page, user, pool }) => {
  await page.goto("/");
  await expect(card(page, WEEK).getByText("Nothing today.")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Main" });
  await nav.getByRole("link", { name: "Tasks" }).click();
  await expect(page.getByRole("heading", { name: "Tasks", level: 1 })).toBeVisible();
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, 'Essay', 'a1', '2020-01-15')`,
    [user.id],
  );

  await nav.getByRole("link", { name: "Home" }).click();
  await expect(card(page, "Past due").getByRole("link", { name: /Essay/ })).toBeVisible();
});

test("a tab that stayed open overnight loads the new day once", async ({ userPage: page }) => {
  await page.clock.install();
  for (const path of ["/", "/calendar", "/focus"]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
    let refreshes = 0;
    page.on("request", (request) => {
      const { rsc, "next-router-prefetch": prefetch } = request.headers();
      if (rsc && !prefetch && new URL(request.url()).pathname === path) refreshes++;
    });
    await page.clock.fastForward("24:00:00");
    await expect.poll(() => refreshes).toBe(1);
    page.removeAllListeners("request");
  }
});
