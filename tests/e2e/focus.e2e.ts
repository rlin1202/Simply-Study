import type { Page } from "@playwright/test";
import type { Pool } from "pg";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

async function startSession(page: Page) {
  await page.goto("/focus");
  await page.getByRole("button", { name: "Start focusing" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
}

const timer = (page: Page) => page.getByRole("timer", { name: "Time left" });

test("run, pause and end a session", async ({ userPage: page }) => {
  await page.clock.install();
  await startSession(page);
  // The seconds must not be read out one by one.
  await expect(timer(page)).toHaveAttribute("aria-live", "off");
  await expect(timer(page)).toHaveText(/^24:5\d$/);
  await page.getByRole("textbox", { name: "Scratchpad" }).fill("mean = 4.2");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByRole("button", { name: "Resume" })).toBeFocused();
  const pausedAt = await timer(page).innerText();
  // A timer that still runs would show another time.
  await page.clock.fastForward(5_000);
  await expect(timer(page)).toHaveText(pausedAt);
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  const resumedAt = await timer(page).innerText();
  await page.clock.fastForward(5_000);
  await expect(timer(page)).not.toHaveText(resumedAt);

  await page.getByRole("button", { name: "End session" }).click();
  await page.getByLabel("Where I stopped").fill("Question 4b");
  await page.getByLabel("First step next time").fill("Redo the t-test");
  await expectAccessible(page);
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByText("Pick up where you left off")).toBeVisible();
  await expect(page.getByText("Question 4b")).toBeVisible();
});

test("finish the work early, skip the break, and end", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await startSession(page);
  await pool.query(
    `UPDATE focus_sessions SET phase_started_at = now() - interval '10 minutes' WHERE user_id = $1`,
    [user.id],
  );
  await page.reload();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByRole("button", { name: "Finish early" }).click();
  await expect(page.getByRole("heading", { name: "Break" })).toBeVisible();
  await expect(page.getByText("10 min work, 0 min break done")).toBeVisible();
  const skip = page.getByRole("button", { name: "Back to work" });
  await expect(skip).toBeFocused();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);

  await skip.click();
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();
  await page.getByRole("button", { name: "End session" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("10 min of work will be saved.")).toBeVisible();
  await dialog.getByRole("button", { name: "End session" }).click();
  await expect(page.getByRole("button", { name: "Start focusing" })).toBeVisible();
  const { rows } = await pool.query(
    `SELECT status, actual_work_seconds / 60 AS minutes FROM focus_sessions WHERE user_id = $1`,
    [user.id],
  );
  expect(rows).toEqual([{ status: "completed", minutes: 10 }]);
});

test("a phase that ended while away waits for an answer", async ({ userPage: page, user, pool }) => {
  await startSession(page);
  // Moves the start back, which is the same to the timer as 25 minutes passing.
  await pool.query(
    `UPDATE focus_sessions SET phase_started_at = now() - interval '26 minutes' WHERE user_id = $1`,
    [user.id],
  );
  await page.reload();
  await expect(page.getByText("Resume or end?")).toBeVisible();
  await expect(page.getByText("Your work phase finished while you were away.")).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("heading", { name: "Break" })).toBeVisible();
  // The planned 25 minutes, not the 26 that passed.
  await expect(page.getByText("25 min work, 0 min break done")).toBeVisible();
});

test("coming back from another page asks before the timer moves on", async ({ userPage: page, user, pool }) => {
  await startSession(page);
  // A link keeps the Focus page in memory. Loading an address would start it from scratch.
  await page.getByRole("link", { name: "Leave focus" }).click();
  await page.getByRole("link", { name: "Notes", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Notes" })).toBeVisible();
  await page.getByRole("link", { name: "Focus", exact: true }).click();
  await expect(page.getByText("This session is still open.")).toBeVisible();

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
  const { rows } = await pool.query(`SELECT current_phase FROM focus_sessions WHERE user_id = $1`, [user.id]);
  expect(rows).toEqual([{ current_phase: "work" }]);
});

async function addNote(pool: Pool, userId: string, title: string) {
  await pool.query(`INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, $2, 'Buckets', 2)`, [
    userId,
    title,
  ]);
}

const addTaskDueToday = (pool: Pool, userId: string, title: string) =>
  pool.query(
    `INSERT INTO tasks (user_id, title, position, due_date)
     VALUES ($1, $2, 'V', (now() AT TIME ZONE 'America/New_York')::date)`,
    [userId, title],
  );

const navigation = (page: Page) => page.getByRole("navigation", { name: "Main" });

test("study with a note, and leave while the timer runs", async ({ userPage: page, user, pool }) => {
  await addNote(pool, user.id, "Chapter 4");
  await page.goto("/focus");
  await expect(navigation(page)).toBeVisible();
  await page.getByLabel("Note (optional)").click();
  await page.getByRole("option", { name: "Chapter 4" }).click();
  await page.getByRole("button", { name: "Start focusing" }).click();
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toHaveText("Buckets");
  await expect(navigation(page)).toBeHidden();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Focus");
  await expectAccessible(page);

  await text.fill("Buckets and chaining");
  await expect
    .poll(async () => (await pool.query(`SELECT body_md FROM notes WHERE user_id = $1`, [user.id])).rows)
    .toEqual([{ body_md: "Buckets and chaining" }]);

  await page.reload();
  await expect(text).toHaveText("Buckets and chaining");
  await expect(navigation(page)).toBeHidden();

  await page.getByRole("link", { name: "Leave focus" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Home" })).toBeVisible();
  await expect(navigation(page)).toBeVisible();
  await expect(page.getByText("Focus session running")).toBeVisible();
});

test("the week waits behind a button until the break", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addTaskDueToday(pool, user.id, "Essay");
  await startSession(page);
  const essay = page.getByRole("button", { name: /^Essay/ });
  await expect(essay).toBeHidden();
  await page.getByRole("button", { name: "This week", expanded: false }).click();
  await essay.click();
  await expect(page.getByRole("combobox", { name: "Task" })).toHaveText("Essay");
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  await page.getByRole("button", { name: "This week", expanded: true }).click();
  await expect(essay).toBeHidden();

  await pool.query(
    `UPDATE focus_sessions SET phase_started_at = now() - interval '26 minutes' WHERE user_id = $1`,
    [user.id],
  );
  await page.reload();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("heading", { name: "Break" })).toBeVisible();
  // On a phone the student opens it. It must not push away what they are writing.
  const tab = page.getByRole("group", { name: "Show below the timer" }).getByRole("button", { name: "This week" });
  if (await tab.isVisible()) await tab.click();
  await expect(essay).toBeVisible();
});

test("the timer fits a phone", { tag: "@phone" }, async ({ userPage: page }) => {
  await startSession(page);
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  // A large screen shows every panel at once and has no buttons to switch between them.
  const note = page.getByRole("button", { name: "Note", exact: true });
  if (await note.isVisible()) await note.click();
  await page.getByRole("button", { name: "New note" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Lecture 5");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});

test("a new note beside the timer exists only once something is typed", async ({ userPage: page, user, pool }) => {
  const count = async () =>
    (await pool.query(`SELECT count(*)::int FROM notes WHERE user_id = $1`, [user.id])).rows[0].count;
  await startSession(page);
  await page.getByRole("button", { name: "New note" }).click();
  const title = page.getByLabel("Title", { exact: true });
  await expect(title).toBeFocused();
  await page.reload();
  await expect(title).toBeVisible();
  expect(await count()).toBe(0);

  await title.fill("Lecture 5");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  // The list of notes knows it from then on, and so does a reload.
  await expect(page.getByRole("combobox", { name: "Note" })).toHaveText("Lecture 5");
  await expect(title).toBeFocused();
  await page.reload();
  await expect(title).toHaveValue("Lecture 5");
  expect(await count()).toBe(1);
});

test("the scratchpad survives a closed tab without a connection", async ({
  userPage: page,
  user,
  pool,
  context,
}) => {
  await startSession(page);
  await context.setOffline(true);
  await page.getByRole("textbox", { name: "Scratchpad" }).fill("mean = 4.2");
  await expect(page.getByText("Not saved yet. Retrying…")).toBeVisible();
  await page.close();
  await context.setOffline(false);

  const next = await context.newPage();
  await next.goto("/focus");
  await expect(next.getByRole("textbox", { name: "Scratchpad" })).toHaveValue("mean = 4.2");
  await expect(next.getByText("With the text that wasn't saved last time.")).toBeVisible();
  const saved = () =>
    pool
      .query("SELECT scratchpad_md FROM focus_sessions WHERE user_id = $1", [user.id])
      .then(({ rows }) => rows[0].scratchpad_md);
  await expect.poll(saved).toBe("mean = 4.2");
});

test("signing out in another tab does not take the scratchpad away", async ({
  userPage: page,
  user,
  pool,
}) => {
  await startSession(page);
  const { rows } = await pool.query(`DELETE FROM session WHERE user_id = $1 RETURNING *`, [user.id]);
  const scratchpad = page.getByRole("textbox", { name: "Scratchpad" });
  await scratchpad.fill("mean = 4.2");
  await expect(page.getByText("Not saved, because you're signed out")).toBeVisible();
  await expect(page).toHaveURL("/focus");
  await expect(scratchpad).toHaveValue("mean = 4.2");
  await expectAccessible(page);

  // Signed in again: the next try saves it.
  const [{ id, user_id, token, expires_at }] = rows;
  await pool.query(`INSERT INTO session (id, user_id, token, expires_at) VALUES ($1, $2, $3, $4)`, [
    id,
    user_id,
    token,
    expires_at,
  ]);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
});

test("flowtime counts up, and asks after an hour away @phone", async ({ userPage: page, user, pool }) => {
  await page.goto("/focus");
  await page.getByRole("button", { name: "Flowtime" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Start focusing" }).click();
  const clock = page.getByRole("timer", { name: "Time so far" });
  await expect(clock).toHaveText(/^00:0\d$/);
  await page.getByRole("button", { name: "Take a break" }).click();
  await expect(page.getByRole("heading", { name: "Break" })).toBeVisible();
  await page.getByRole("button", { name: "Back to work" }).click();
  await expect(page.getByRole("heading", { name: "Work" })).toBeVisible();

  await pool.query(
    `UPDATE focus_sessions SET phase_started_at = now() - interval '110 minutes', last_active_at = now() - interval '62 minutes'
     WHERE user_id = $1`,
    [user.id],
  );
  await page.reload();
  await expect(clock).toHaveText(/^1:50:0\d$/);
  await page.getByRole("button", { name: "End session" }).click();
  await expect(page.getByText(/^Nothing has happened on this page since/)).toBeVisible();
  await expect(page.getByRole("radio", { name: /Saves 48 min$/ })).toBeChecked();
  await expectAccessible(page);
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByRole("button", { name: "Start focusing" })).toBeVisible();
  const { rows } = await pool.query(`SELECT actual_work_seconds FROM focus_sessions WHERE user_id = $1`, [user.id]);
  expect(Math.floor(rows[0].actual_work_seconds / 60)).toBe(48);
});

test("your own lengths start a session, and the fourth break is long", async ({
  userPage: page,
  user,
  pool,
}) => {
  await page.goto("/settings/preferences");
  await page.getByLabel("Work minutes").fill("50");
  await page.getByLabel("Long break minutes", { exact: true }).fill("25");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Focus lengths saved")).toBeVisible();

  await page.goto("/focus");
  await expect(page.getByLabel("Work minutes")).toHaveValue("50");
  await page.getByRole("button", { name: "Start focusing" }).click();
  await expect(timer(page)).toHaveText(/^(50:00|49:5\d)$/);
  await expect(page.getByText("Phase 1 of 4")).toBeVisible();

  await pool.query(`UPDATE focus_sessions SET completed_work_phases = 3 WHERE user_id = $1`, [user.id]);
  await page.reload();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByText("Phase 4 of 4")).toBeVisible();
  await page.getByRole("button", { name: "Finish early" }).click();
  await expect(page.getByRole("heading", { name: "Long break" })).toBeVisible();
  await expect(timer(page)).toHaveText(/^(25:00|24:5\d)$/);
  await expectAccessible(page);
});

test("the tab shows the time left, and its own title again afterwards", async ({ userPage: page }) => {
  await page.clock.install();
  await startSession(page);
  await expect(page).toHaveTitle("25 min left · Work");
  await page.clock.fastForward("03:00");
  await expect(page).toHaveTitle("22 min left · Work");
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page).toHaveTitle("Paused · Work");
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page).toHaveTitle("22 min left · Work");

  await page.getByRole("link", { name: "Leave focus" }).click();
  await expect(page).toHaveTitle(/^(Home \| )?Simply Study$/);
  await page.goBack();
  await expect(page.getByText("Resume or end?")).toBeVisible();
  await expect(page).toHaveTitle("Focus | Simply Study");

  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page).toHaveTitle("22 min left · Work");
  await page.getByRole("button", { name: "End session" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByRole("button", { name: "Start focusing" })).toBeVisible();
  await expect(page).toHaveTitle("Focus | Simply Study");
});

test("the tab keeps its time when the page loads the week, and gets its own title back", async ({ userPage: page }) => {
  await page.clock.install();
  await startSession(page);
  const loaded = page.waitForResponse((response) => response.request().headers()["rsc"] === "1");
  await page.getByRole("button", { name: "Finish early" }).click();
  await loaded;
  await page.clock.fastForward(2_000);
  await expect(page).toHaveTitle("Break time · 5 min");
  await page.clock.fastForward("02:00");
  await expect(page).toHaveTitle("Break time · 3 min");
  await page.getByRole("button", { name: "End session" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(page.getByRole("button", { name: "Start focusing" })).toBeVisible();
  await expect(page).toHaveTitle("Focus | Simply Study");
});

test("new lengths from the settings are there on the way back to Focus", async ({ userPage: page }) => {
  await page.goto("/focus");
  await expect(page.getByLabel("Work minutes")).toHaveValue("25");
  await page.getByRole("link", { name: "Settings" }).click();
  await page.getByRole("link", { name: "Preferences" }).click();
  // By role, because Next.js keeps the page that was left, and its hidden fields too.
  await page.getByRole("spinbutton", { name: "Work minutes" }).fill("50");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("Focus lengths saved")).toBeVisible();
  await page.getByRole("link", { name: "Focus", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Start a session" })).toBeVisible();
  await expect(page.getByRole("spinbutton", { name: "Work minutes" })).toHaveValue("50");
});

test("without a connection, the message is in view at the button that was pressed", async ({ userPage: page, user, pool }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, started_at, ended_at, stopping_point_note)
     VALUES ($1, 'pomodoro', 'completed', now(), now(), 'Page 4')`,
    [user.id],
  );
  await page.goto("/focus");
  const alert = page.getByRole("alert").filter({ hasText: /connection/ });
  await page.context().setOffline(true);
  await page.getByRole("button", { name: "Start focusing" }).press("Enter");
  await expect(alert).toBeInViewport({ ratio: 1 });
  await page.context().setOffline(false);

  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at, last_active_at, planned_work_minutes, planned_break_minutes)
     VALUES ($1, 'flowtime', 'running', 'work', now() - interval '80 minutes', now() - interval '40 minutes', NULL, NULL)`,
    [user.id],
  );
  await page.reload();
  await page.getByRole("button", { name: "End session" }).click();
  const radio = page.getByRole("radio").first();
  await expect(radio).toBeFocused();
  await page.context().setOffline(true);
  await radio.press("Enter");
  const inDialog = page.getByRole("dialog").getByRole("alert");
  await expect(inDialog).toBeVisible();
  await expect(radio).toBeFocused();
  await page.getByRole("dialog").getByRole("button", { name: "End session" }).click();
  await expect(inDialog).toBeInViewport({ ratio: 1 });
});

test("the bar fits a small phone after eleven hours of flowtime", async ({ userPage: page, user, pool }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at, paused_at, last_active_at, planned_work_minutes, planned_break_minutes)
     VALUES ($1, 'flowtime', 'paused', 'work', now() - interval '11 hours 5 minutes', now(), now(), NULL, NULL)`,
    [user.id],
  );
  await page.goto("/focus");
  await page.addStyleTag({ content: "main { padding-bottom: 1000px }" });
  await page.mouse.wheel(0, 900);
  const week = page.locator("header").getByRole("button", { name: "This week" });
  await expect(page.locator("header").getByText("11:05:")).toBeVisible();
  await expect(week).toBeInViewport({ ratio: 1 });
});

test("the end of a phase comes with a chime and a notification", async ({
  userPage: page,
  user,
  pool,
  context,
}) => {
  await context.grantPermissions(["notifications"]);
  await page.addInitScript(() => {
    const notes: number[] = [];
    Object.assign(window, { notes });
    // Headless browsers have no speakers, but they do run the sound.
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (when) {
      if (this.context.state === "running") notes.push(Math.round(this.frequency.value));
      start.call(this, when);
    };
    // A browser wakes the clock of a tab in the background only once a minute. This one never does,
    // so only the worker can notice the end in time.
    const every = window.setInterval;
    window.setInterval = ((work: TimerHandler, ms?: number) =>
      ms === 250 ? 0 : every(work, ms)) as typeof window.setInterval;
    // The student is in another window.
    document.hasFocus = () => false;
    // The small browser that tests use says "denied" and shows nothing, whatever is allowed.
    Object.defineProperty(Notification, "permission", { get: () => "granted" });
    const shown: object[] = [];
    Object.assign(window, { shown });
    ServiceWorkerRegistration.prototype.showNotification = async function (title, options) {
      shown.push({ title, body: options?.body, silent: options?.silent, by: this.active?.state });
    };
  });
  await page.goto("/focus");
  await page.getByRole("checkbox", { name: "Show a notification" }).click();
  await expect(page.getByRole("checkbox", { name: "Show a notification" })).toBeChecked();
  await page.getByRole("button", { name: "Start focusing" }).click();
  await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();

  await pool.query(
    `UPDATE focus_sessions SET phase_started_at = now() - interval '24 minutes 54 seconds' WHERE user_id = $1`,
    [user.id],
  );
  await page.reload();
  await page.getByRole("button", { name: "Resume" }).click();
  await expect(page.getByRole("heading", { name: "Break" })).toBeVisible({ timeout: 15_000 });
  const seen = (name: string) =>
    page.evaluate((key) => (window as unknown as Record<string, unknown>)[key], name);
  await expect.poll(() => seen("shown")).toEqual([
    { title: "Time for a break", body: "You worked 25 minutes.", silent: true, by: "activated" },
  ]);
  expect(await seen("notes")).toEqual([659, 523]);
});
