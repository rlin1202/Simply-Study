import { cutOffText } from "./screen-checks";
import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

test("a session that ends shows in the history and its task, and can be deleted", { tag: "@phone" }, async ({
  userPage: page,
  user,
  pool,
}) => {
  const { rows } = await pool.query(
    `INSERT INTO tasks (user_id, title, position, status) VALUES ($1, 'Essay', 'V', 'todo') RETURNING id`,
    [user.id],
  );
  const taskId: string = rows[0].id;
  await pool.query(
    `INSERT INTO focus_sessions (user_id, task_id, mode, status, started_at, ended_at, actual_work_seconds)
     VALUES ($1, $2, 'custom', 'completed', now() - interval '7 days', now() - interval '7 days' + interval '1 hour', 3000)`,
    [user.id, taskId],
  );
  await pool.query(
    `INSERT INTO focus_sessions (user_id, task_id, mode, status, current_phase, phase_started_at)
     VALUES ($1, $2, 'pomodoro', 'running', 'work', now() - interval '20 minutes')`,
    [user.id, taskId],
  );
  // The history has the navigation, also while a session is open.
  await page.goto("/focus/history");
  await expect(page.getByText("Your open session appears here once you end it.")).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Focus" });
  await tabs.getByRole("link", { name: "Timer" }).click();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(tabs).toBeHidden();
  await page.getByRole("button", { name: "End session" }).click();
  await page.getByLabel("Where I stopped").fill("Third argument");
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByText("Pick up where you left off")).toBeVisible();

  await tabs.getByRole("link", { name: "History" }).click();
  await expect(page.getByText("studied in 1 session")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "Third argument" })).toBeVisible();
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  await page.getByRole("button", { name: "Week before" }).click();
  await expect(page).toHaveURL(/\?week=/);
  await expect(page.getByText("50 min").first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Week before" })).toBeFocused();
  await page.getByRole("button", { name: "Week after" }).click();
  await expect(page).toHaveURL(/\/focus\/history$/);

  await page.goto(`/tasks?task=${taskId}`);
  await expect(page.getByText(/^1 h 10 min in 2 sessions$/)).toBeVisible();

  await page.goto("/focus");
  await expect(page.getByText("Third argument")).toBeVisible();
  await tabs.getByRole("link", { name: "History" }).click();
  await page.getByRole("button", { name: /^Delete session: Essay/ }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Session deleted")).toBeVisible();
  await expect(page.getByText("No sessions in this week.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sessions" })).toBeFocused();
  // Next.js kept the page with the timer, and the note of that session with it.
  await tabs.getByRole("link", { name: "Timer" }).click();
  await expect(page.getByRole("button", { name: "Start focusing" })).toBeVisible();
  await expect(page.getByText("Third argument")).toBeHidden();
});

test("long titles have room beside the buttons on a phone", async ({ userPage: page, user, pool }) => {
  const title = "Read chapter 7 on photosynthesis and make flashcards";
  await pool.query(
    `WITH task AS (INSERT INTO tasks (user_id, title, position) VALUES ($1, $2, 'V') RETURNING id)
     INSERT INTO focus_sessions (user_id, task_id, mode, status, started_at, ended_at, actual_work_seconds)
     SELECT $1, id, 'custom', 'completed', now() - interval '105 minutes', now(), 6300 FROM task`,
    [user.id, title],
  );
  for (const width of [320, 360]) {
    await page.setViewportSize({ width, height: 720 });
    await page.goto("/focus/history");
    const heading = page.getByRole("heading", { name: title });
    await expect(heading).toBeVisible();
    expect(await cutOffText(page, [])).toEqual([]);
    expect((await heading.boundingBox())!.width).toBeGreaterThan(200);
    await expectNoSidewaysScroll(page);
  }
});

test("deleting the only session leaves the focus on the page", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, started_at, ended_at, actual_work_seconds)
     VALUES ($1, 'pomodoro', 'completed', now(), now(), 1500)`,
    [user.id],
  );
  await page.goto("/focus/history");
  await page.getByRole("button", { name: /^Delete session/ }).press("Enter");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No sessions yet" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Sessions" })).toBeFocused();
});

test("a deletion that fails shows its message, also far down the list", async ({ userPage: page, user, pool }) => {
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, started_at, ended_at, actual_work_seconds)
     SELECT $1, 'pomodoro', 'completed', now() - n * interval '1 second', now(), 1500 FROM generate_series(1, 30) n`,
    [user.id],
  );
  await page.goto("/focus/history");
  const last = page.getByRole("button", { name: /^Delete session/ }).last();
  await last.press("Enter");
  await page.route("**", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(last).toBeFocused();
  await expect(page.getByText(/didn't reach the server/)).toBeInViewport();
});
