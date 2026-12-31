import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

const UPCOMING = "Upcoming";
const card = (page: Page, name: string) => page.getByRole("region", { name });

test("a new student sees an empty home page and can start from it", { tag: "@phone" }, async ({
  userPage: page,
}) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Home", level: 1 })).toBeVisible();
  await expect(page.getByText(/^Good (morning|afternoon|evening), Test$/)).toBeVisible();
  await expect(card(page, UPCOMING).getByText("Nothing coming up")).toBeVisible();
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
      `INSERT INTO journal_entries (user_id, entry_number, entry_date, content_version) VALUES ($1, 12, '2020-01-15', 2)`,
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
    // Only the day with something on it. Today is empty, so it is left out as in the calendar.
    const days = card(page, UPCOMING).getByRole("heading", { level: 3 });
    await expect(days).toHaveCount(1);
    await expect(card(page, UPCOMING).getByText("Lab report")).toBeVisible();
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
    await card(page, UPCOMING)
      .getByRole("listitem")
      .filter({ hasText: "Lab report", has: page.getByRole("link") })
      .click();
    await expect(page).toHaveURL(/\/calendar\?date=/);
    await expect(page.getByRole("link", { name: "Open task: Lab report" })).toBeVisible();
  });
}

test("a late task is finished or gets a new date", { tag: "@phone" }, async ({ userPage: page, user, pool }, { project }) => {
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

  // With the keyboard, and the focus goes on to the task that is left. On a phone the window ends
  // where the message will lie over its button.
  const done = pastDue.getByRole("button", { name: "Done: Return books" });
  await expect(done).toBeVisible();
  if (project.name === "phone") {
    const next = pastDue.getByRole("button", { name: "Done: Lab report" });
    const { y, height } = (await next.boundingBox())!;
    await page.setViewportSize({ width: 390, height: Math.round(y + height + 90) });
  }
  await done.focus();
  await page.evaluate(() => scrollTo(0, 0));
  await page.keyboard.press("Enter");
  await expect(pastDue.getByRole("button", { name: "Done: Lab report" })).toBeFocused();
  await expect(page.getByText("Task done")).toBeVisible();
  await expect.poll(() => saved("Return books")).toMatchObject({ status: "done" });
  // On a phone the message is as wide as the window. It must not cover the button in focus.
  const isInSight = () =>
    page.evaluate(() => {
      const { x, y, width, height } = document.activeElement!.getBoundingClientRect();
      return document.elementFromPoint(x + width / 2, y + height / 2)?.closest("button") === document.activeElement;
    });
  // The message slides in from below.
  await page.evaluate(() => Promise.allSettled(document.getAnimations().map(({ finished }) => finished)));
  await expect.poll(isInSight).toBe(true);
  // The answer comes after the message has closed, as on a slow connection.
  const answer = Promise.withResolvers<void>();
  await page.route("/", async (route) => {
    if (route.request().method() === "POST") await answer.promise;
    await route.continue();
  });
  await page.getByRole("button", { name: "Undo" }).press("Enter");
  await expect(page.getByText("Task done")).toHaveCount(0);
  answer.resolve();
  await expect(pastDue.getByRole("button", { name: "Done: Return books" })).toBeFocused();
  await expect.poll(() => saved("Return books")).toMatchObject({ status: "in_progress" });

  await pastDue.getByRole("button", { name: "New date: Lab report" }).click();
  await expectAccessible(page, '[role="menu"]');
  await page.getByRole("menuitem", { name: /Tomorrow/ }).click();
  await expect(pastDue.getByText("Lab report")).toHaveCount(0);
  await expect(card(page, UPCOMING).getByText("Lab report")).toBeVisible();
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

test("an Undo that fails says so on the page that is open by then", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, 'Return books', 'a1', '2020-01-15')`,
    [user.id],
  );
  await page.goto("/");
  await card(page, "Past due").filter({ visible: true }).getByRole("button", { name: "Done: Return books" }).click();
  await expect(page.getByText("Task done")).toBeVisible();
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Notes" }).click();
  await expect(page.getByRole("heading", { name: "Notes", level: 1 })).toBeVisible();
  await page.route("**/*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByText("That didn't save. Check your connection and try again.")).toBeVisible();
});

test("a task that is added shows up when coming back to home", async ({ userPage: page, user, pool }) => {
  await page.goto("/");
  await expect(card(page, UPCOMING).getByText("Nothing coming up")).toBeVisible();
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

test("move all past due tasks at once, and take it back", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, due_date)
     SELECT $1, 'Task ' || n, 'a' || n, '2020-01-15' FROM generate_series(1, 7) n`,
    [user.id],
  );
  await page.goto("/");
  const pastDue = card(page, "Past due").filter({ visible: true });
  await pastDue.getByRole("button", { name: "New date for all 7" }).click();
  await expectAccessible(page, '[role="menu"]');
  await page.getByRole("menuitem", { name: /Tomorrow/ }).click();
  await expect(page.getByText(/^7 tasks due /)).toBeVisible();
  await expect(card(page, "Past due")).toHaveCount(0);
  await expect(card(page, UPCOMING).getByText("Task 1")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(pastDue.getByRole("button", { name: "New date for all 7" })).toBeVisible();
  await expect(pastDue.getByRole("button", { name: "Done: Task 1" })).toBeFocused();
});

test("a tab that stayed open overnight loads the new day once", async ({ userPage: page }) => {
  await page.clock.install();
  for (const path of ["/", "/tasks", "/calendar", "/reminders", "/focus"]) {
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
