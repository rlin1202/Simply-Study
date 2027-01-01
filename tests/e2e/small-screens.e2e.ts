import { devices, type Locator, type Page } from "@playwright/test";
import type { Pool } from "pg";

import { renderEmail } from "@/lib/email/render";

import { chooseNew, expect, expectAccessible, expectNoSidewaysScroll, holdSaves, test } from "./test";

const LONG_TITLE = "Read chapter 7 and write down three questions for Thursday's seminar";

async function box(locator: Locator) {
  const found = await locator.boundingBox();
  if (!found) throw new Error("This element is not on the page.");
  return found;
}

async function openTaskWithDueDate(page: Page) {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByRole("button", { name: /Due date/ }).click();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Time (optional)")).toBeVisible();
}

for (const width of [320, 390]) {
  test(`the whole due date fits in its button at ${width}px`, async ({ userPage: page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openTaskWithDueDate(page);
    const button = page.getByRole("button", { name: /Due date,? \w{3}, \w{3} \d/ });
    expect(await button.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    await expectNoSidewaysScroll(page);
  });
}

test("the buttons of an own event and a long planned task fit at 320px", async ({ userPage: page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto("/calendar?date=2030-01-15");
  await chooseNew(page, "Event");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Study group");
  await dialog.getByRole("button", { name: "Add event" }).click();
  const edit = await box(page.getByRole("button", { name: "Edit Study group" }));
  const remove = await box(page.getByRole("button", { name: "Delete Study group" }));
  expect(remove.y).toBe(edit.y);

  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  await page.getByLabel("Title", { exact: true }).fill("W".repeat(120));
  await page.getByRole("button", { name: "Add task" }).click();
  await page.getByRole("link", { name: /^W+$/ }).click();
  await dialog.getByRole("button", { name: /^Plan time/ }).click();
  await expect(dialog.getByRole("textbox", { name: "Start time" })).toBeVisible();
  expect(await dialog.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
  await expectNoSidewaysScroll(page);
});

test("the page itself has no focus ring", async ({ userPage: page }) => {
  await page.goto("/tasks");
  // The loading page has one of its own.
  await expect(page.getByRole("button", { name: "New task" }).first()).toBeVisible();
  const main = page.locator("#main-content").filter({ visible: true });
  await page.keyboard.press("Tab");
  await main.focus();
  await expect(main).toHaveCSS("outline-style", "none");
});

test("the time columns follow the field and can be scrolled", { tag: "@phone" }, async ({
  userPage: page,
}) => {
  await openTaskWithDueDate(page);
  const time = page.getByLabel("Time (optional)");
  await time.fill("11:59 pm");
  await page.getByRole("button", { name: "Choose a time" }).click();
  const column = (name: string) => page.getByRole("listbox", { name });
  /** The row in the middle of the column, which is what a student sees as the value. */
  const middle = (name: string) =>
    column(name).evaluate((list) => {
      const { top, height } = list.getBoundingClientRect();
      return [...list.children].find((row) => {
        const box = row.getBoundingClientRect();
        return Math.abs(box.top + box.height / 2 - top - height / 2) < 3;
      })?.textContent;
    });
  await expect(column("Hour")).toBeInViewport({ ratio: 1 });
  await expect.poll(() => middle("Hour")).toBe("11");
  await expect.poll(() => middle("Minute")).toBe("59");
  await expect.poll(() => middle("AM or PM")).toBe("PM");
  // The field is shown as every other screen writes a time.
  await expect(time).toHaveValue("11:59 PM");
  await expectAccessible(page);

  // Scrolling as a finger or a wheel does it, by a distance that ends between two rows.
  const scroll = (name: string, rows: number) =>
    column(name).evaluate((list, rows) => {
      list.scrollBy({ top: rows * (list.firstElementChild as HTMLElement).offsetHeight });
    }, rows);
  await scroll("AM or PM", -0.8);
  await expect(time).toHaveValue("11:59 AM");
  await scroll("Hour", -2.3);
  await expect(time).toHaveValue("9:59 AM");
  await expect.poll(() => middle("Hour")).toBe("9");
  await expect.poll(() => middle("AM or PM")).toBe("AM");
  await expectNoSidewaysScroll(page);
});

for (const end of ["the clock", "the X", "saving", "discarding"]) {
  test(`the time columns close with ${end}`, async ({ userPage: page }) => {
    await openTaskWithDueDate(page);
    await page.getByLabel("Title", { exact: true }).fill("Essay");
    const clock = page.getByRole("button", { name: "Choose a time" });
    await clock.click();
    const columns = page.getByRole("group", { name: "Choose a time" });
    await expect(columns).toBeVisible();

    if (end === "the clock") await clock.click();
    if (end === "the X") await page.getByRole("button", { name: "Remove due date" }).click();
    if (end === "saving") await page.getByRole("button", { name: "Add task" }).click();
    if (end === "discarding") {
      await page.getByRole("button", { name: "Close" }).click();
      await page.getByRole("button", { name: "Discard" }).click();
    }

    await expect(columns).toBeHidden();
    // A crash also takes the columns away, together with the rest of the page.
    const isFormOpen = end === "the clock" || end === "the X";
    if (isFormOpen) await expect(page.getByLabel("Title", { exact: true })).toHaveValue("Essay");
    else await expect(page.getByRole("heading", { level: 1, name: "Tasks" })).toBeVisible();
  });
}

test("every day can be chosen on a phone on its side", async ({ userPage: page }) => {
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const trigger = page.getByRole("button", { name: /Due date/ });
  await trigger.click();
  const picker = page.getByRole("dialog", { name: "Due date" });
  await expectAccessible(page, '[role="dialog"]:has([role="grid"])');
  const lastDay = picker.getByRole("gridcell").last().getByRole("button");
  await lastDay.scrollIntoViewIfNeeded();
  await expect(lastDay).toBeInViewport({ ratio: 1 });
  await lastDay.click();
  await expect(picker).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.getByLabel("Time (optional)")).toBeVisible();
});

test("past due titles get the width of the row on a small phone", async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, $2, 'aB', '2026-01-05')`,
    [user.id, LONG_TITLE],
  );
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const row = page.getByRole("link", { name: new RegExp(LONG_TITLE) });
  const title = await box(row.getByText(LONG_TITLE));
  expect(title.width).toBeGreaterThan(180);
  await expectNoSidewaysScroll(page);
});

test("the day list goes below the month until there is room for both", async ({
  userPage: page,
}) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/calendar?date=2030-01-15");
  const day = page.getByRole("gridcell").first();
  expect((await box(day)).width).toBeGreaterThan(90);
  await page.setViewportSize({ width: 1440, height: 800 });
  const agenda = page.getByRole("heading", { name: "Tuesday, January 15" });
  await expect
    .poll(async () => (await box(agenda)).x > (await box(page.getByRole("grid"))).x + 500)
    .toBe(true);
});

test("the upcoming days stand side by side under the month, however full the chosen day is", async ({
  userPage: page,
  user,
  pool,
}) => {
  // Starts tomorrow, so nothing is over if midnight passes during the test.
  const { rows } = await pool.query<{ day: string }>(
    `INSERT INTO tasks (user_id, title, position, due_date)
     SELECT $1, 'Essay ' || n, 'a' || n, (now() AT TIME ZONE 'America/New_York')::date + greatest(1, n - 5)
     FROM generate_series(1, 9) n
     RETURNING due_date::text AS day`,
    [user.id],
  );
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.goto(`/calendar?date=${rows[0].day}`);
  const upcoming = page.getByRole("region", { name: "Upcoming" });
  const days = upcoming.getByRole("heading", { level: 3 });
  await expect(days).toHaveCount(4);
  const [first, second] = [await box(days.nth(0)), await box(days.nth(1))];
  expect(second.y).toBe(first.y);
  expect(second.x).toBeGreaterThan(first.x);

  const month = await box(page.getByRole("grid"));
  const list = await box(upcoming);
  expect(list.x).toBe(month.x);
  // Only the space between two panels, although the list of the chosen day goes on beside it.
  expect(list.y - (month.y + month.height)).toBeLessThan(40);
  const agenda = page.getByRole("region", { name: /^\w+day, / }).getByText("Essay 6");
  expect((await box(agenda)).x).toBeGreaterThan(month.x + month.width);
});

test.describe("with a finger on a tablet", () => {
  const { viewport, userAgent, hasTouch, isMobile } = devices["iPad (gen 7) landscape"];
  test.use({ viewport, userAgent, hasTouch, isMobile });

  test("buttons and fields have the touch sizes", async ({ userPage: page }) => {
    await page.goto("/tasks");
    const newTask = page.getByRole("button", { name: "New task" }).first();
    expect((await box(newTask)).height).toBeGreaterThanOrEqual(44);
    await newTask.click();
    const title = page.getByLabel("Title", { exact: true });
    expect((await box(title)).height).toBeGreaterThanOrEqual(44);
    await expect(title).toHaveCSS("font-size", "16px");
    await page.getByRole("button", { name: /Due date/ }).click();
    const day = await box(page.getByRole("gridcell").first().getByRole("button"));
    expect(Math.min(day.width, day.height)).toBeGreaterThanOrEqual(44);
  });

  test("the days of the journal's month have the touch size", async ({ userPage: page, user, pool }) => {
    await pool.query(
      `INSERT INTO journal_entries (user_id, entry_number, entry_date, mood_level, content_version)
       VALUES ($1, 1, '2027-01-12', 4, 2), ($1, 2, '2027-01-13', NULL, 2)`,
      [user.id],
    );
    await page.goto("/journal");
    for (const name of ["January 12", "January 13"]) {
      const day = await box(page.getByRole("table").getByRole("link", { name: new RegExp(name) }));
      expect(day.height).toBeGreaterThanOrEqual(44);
    }
  });
});

test("a mouse keeps the smaller sizes", async ({ userPage: page }) => {
  await page.goto("/tasks");
  const newTask = page.getByRole("button", { name: "New task" }).first();
  expect((await box(newTask)).height).toBe(36);
});

/** Where the line with the text cursor is in the window. */
const cursorLine = (page: Page) =>
  page.evaluate(() => {
    const node = getSelection()!.anchorNode!;
    const { top, bottom } = (node instanceof Element ? node : node.parentElement!).getBoundingClientRect();
    return { top, bottom };
  });

for (const kind of ["note", "journal entry"] as const) {
  test(`someone writing at the end of a long ${kind} sees that it isn't saved`, async ({
    userPage: page,
    user,
    pool,
  }) => {
    const body = "A line of text.\n".repeat(90);
    const { rows } = await pool.query(
      kind === "note"
        ? `INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, 'Long', $2, 2) RETURNING id`
        : `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version)
           VALUES ($1, 1, '2030-01-15', $2, 2) RETURNING id`,
      [user.id, body],
    );
    const path = kind === "note" ? "notes" : "journal";
    for (const size of [
      { width: 320, height: 640 },
      { width: 390, height: 844 },
      { width: 1280, height: 800 },
    ]) {
      await page.setViewportSize(size);
      await page.goto(`/${path}/${rows[0].id}`);
      const text = page.getByLabel("Text", { exact: true });
      await expect(text).toBeEditable();
      await page.route(`**/api/${path}/**`, (route) => route.abort());
      await text.press("Control+End");
      await page.keyboard.type("The end.");
      const status = page.getByRole("status").filter({ hasText: "Saved locally" });
      await expect(status).toBeInViewport({ ratio: 1 });

      // The text cursor stops under the bar on its way up, so the line can be read.
      const row = page
        .locator(size.width < 768 ? "[data-document-bar]" : "[data-text-toolbar]")
        .filter({ visible: true });
      const rowEnd = (await box(row)).y + (await box(row)).height;
      // The long status has to fit in the bar, also on the smallest phone.
      expect((await box(status)).y).toBeGreaterThanOrEqual(0);
      expect((await box(status)).height).toBeLessThanOrEqual(48);
      for (let i = 0; i < 60; i++) await page.keyboard.press("ArrowUp");
      const line = (await cursorLine(page)).top;
      // The cursor is a little shorter than its line.
      expect(line).toBeGreaterThanOrEqual(rowEnd - 2);

      const problem = page.getByText("Can't reach the server");
      await expect(problem).not.toBeInViewport();
      await page.getByRole("button", { name: "Details" }).click();
      await expect(problem).toBeInViewport({ ratio: 1 });
      await expectAccessible(page);
      const release = await holdSaves(page, `**/api/${path}/**`);
      await page.getByRole("button", { name: "Retry sync" }).click();
      release();
      await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    }
  });
}

test("the confirmation message is clear of the bottom bar, and Undo shows its focus", async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(`INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V')`, [user.id]);
  await page.emulateMedia({ colorScheme: "dark" });
  // Sonner calls this a large screen, but the app still has its bottom bar.
  await page.setViewportSize({ width: 667, height: 375 });
  await page.goto("/tasks");
  await page.getByRole("button", { name: "Actions for Essay" }).click();
  await page.getByRole("menuitem", { name: "Archive" }).click();
  const undo = page.getByRole("button", { name: "Undo" });
  const message = page.locator("[data-sonner-toast]");
  const bar = page.getByRole("navigation", { name: "Main" }).filter({ visible: true });
  await expect
    .poll(async () => {
      const [a, b] = [await message.boundingBox(), await bar.boundingBox()];
      return a && b ? a.y + a.height <= b.y : false;
    })
    .toBe(true);

  await page.keyboard.press("Alt+T");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(undo).toBeFocused();
  await expect(undo).toHaveCSS("outline-style", "solid");
  await expect(undo).toHaveCSS("outline-width", "2px");
});

test("a running session hides the sidebar from the first moment", async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at, started_at, planned_work_minutes, planned_break_minutes)
     VALUES ($1, 'pomodoro', 'running', 'work', now(), now(), 25, 5)`,
    [user.id],
  );
  await page.goto("/focus");
  await expect(page.getByRole("group", { name: "Focus session" })).toBeVisible();
  // The browser remembers it once React runs.
  await expect(page.locator("html")).toHaveAttribute("data-session-hint");

  // Looks at every frame, because the sidebar was only there until the session had loaded.
  await page.addInitScript(() => {
    const look = () => {
      const sidebar = document.querySelector("aside");
      if (sidebar?.checkVisibility()) document.documentElement.dataset.sawSidebar = "";
      requestAnimationFrame(look);
    };
    look();
  });
  await page.reload();
  await expect(page.getByRole("group", { name: "Focus session" })).toBeVisible();
  await expect(page.locator("html")).not.toHaveAttribute("data-saw-sidebar");

  // Ended on another device, so the browser expects a session that is gone.
  await pool.query(`UPDATE focus_sessions SET status = 'completed', ended_at = now() WHERE user_id = $1`, [
    user.id,
  ]);
  await page.reload();
  await expect(page.getByRole("button", { name: "Start focusing" })).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeVisible();
});

test("the line someone types stays above the formatting buttons", async ({ userPage: page, user, pool }) => {
  const { rows } = await pool.query(
    `INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, 'Long', $2, 2) RETURNING id`,
    [user.id, "A line of text.\n".repeat(90)],
  );
  await page.setViewportSize({ width: 390, height: 700 });
  await page.goto(`/notes/${rows[0].id}`);
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeEditable();
  await text.press("Control+Home");
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowDown");
  const lineEnd = (await cursorLine(page)).bottom;
  // It lies over the navigation while someone writes.
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  expect(lineEnd).toBeLessThanOrEqual((await box(bar)).y + 2);
});

test("the import preview ends where its content ends", async ({ userPage: page }) => {
  const events = Array.from(
    { length: 60 },
    (_, i) => `BEGIN:VEVENT\r\nUID:${i}\r\nSUMMARY:Lecture ${i}\r\nDTSTART:20300115T140000Z\r\nEND:VEVENT`,
  );
  const file = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:test", ...events, "END:VCALENDAR", ""];
  await page.goto("/calendar");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.getByLabel("Choose a file").setInputFiles({
    name: "fall.ics",
    mimeType: "text/calendar",
    buffer: Buffer.from(file.join("\r\n")),
  });
  await page.getByRole("button", { name: "Preview events" }).click();
  await expect(page.getByRole("button", { name: "Import 60 events" })).toBeVisible();
  const dialog = page.getByRole("dialog");
  expect(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
});

test("Home doesn't jump when its parts arrive one after the other", async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, due_date)
     SELECT $1, 'Task ' || n, 'a' || n, '2026-01-05' FROM generate_series(1, 5) n`,
    [user.id],
  );
  // The focus card closes a forgotten session first, so a lock on it holds back only that card.
  await pool.query(
    `INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at)
     VALUES ($1, 'pomodoro', 'running', 'work', now() - interval '3 days')`,
    [user.id],
  );
  await page.setViewportSize({ width: 390, height: 844 });
  // Notes how far down the week starts in every frame, from the first time it is there.
  await page.addInitScript(() => {
    const places = new Set<number>();
    Object.assign(window, { places });
    const look = () => {
      const heading = [...document.querySelectorAll("h2")].find((h2) => h2.textContent === "Upcoming");
      if (heading?.checkVisibility()) places.add(Math.round(heading.getBoundingClientRect().top));
      requestAnimationFrame(look);
    };
    look();
  });
  const places = () =>
    page.evaluate(() => [...(window as unknown as { places: Set<number> }).places]);

  // The card has to come after the week. Without the lock it mostly comes first.
  const lock = await pool.connect();
  try {
    await lock.query("BEGIN");
    await lock.query("SELECT id FROM focus_sessions WHERE user_id = $1 FOR UPDATE", [user.id]);
    await page.goto("/", { waitUntil: "commit" });
    await expect.poll(places).toHaveLength(1);
    await expect(page.getByRole("region", { name: "Focus" })).toHaveCount(0);
  } finally {
    await lock.query("ROLLBACK");
    lock.release();
  }
  await expect(page.getByRole("region", { name: "Focus" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Past due" }).filter({ visible: true })).toBeVisible();
  await expect(page.locator("[data-slot=skeleton]").filter({ visible: true })).toHaveCount(0);
  // Two frames, so that the last change has been noted too.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect(await places()).toHaveLength(1);
});

test("an email with the longest username fits a small phone", async ({ page }) => {
  const username = "w".repeat(30);
  const { html } = renderEmail(
    {
      subject: "Hello",
      scene: "morning",
      heading: "Hello",
      paragraphs: [`Your username is ${username}.`],
      buttons: [{ label: "Open", url: "https://study.example" }],
      ending: `This is about ${username}.`,
    },
    "https://study.example",
  );
  await page.route("https://study.example/**", (route) => route.abort());
  await page.setViewportSize({ width: 320, height: 640 });
  await page.setContent(html);
  await expectNoSidewaysScroll(page);
});

test.describe("on a Galaxy S23", () => {
  // With the bars of its browser, which leave about 660 of its 780px.
  test.use({ viewport: { width: 360, height: 660 }, hasTouch: true, isMobile: true });

  test("the button in the top bar has room around it and a finger still hits its edge", async ({
    userPage: page,
  }) => {
    await page.goto("/notes");
    const button = page.locator("header").getByRole("button", { name: "New note" });
    const { x, y, width, height } = await box(button);
    expect(height).toBe(36);
    // In line with the cards below it.
    expect(x + width).toBe(360 - 16);
    const isHit = (down: number) =>
      button.evaluate(
        (el, [x, y]) => el.contains(document.elementFromPoint(x, y)),
        [x + width / 2, down],
      );
    expect(await isHit(y - 3)).toBe(true);
    expect(await isHit(y + height + 3)).toBe(true);
  });

  test("a short title leaves no gap in its card, and Restore and Delete share a row", async ({
    userPage: page,
    user,
    pool,
  }) => {
    await pool.query(
      `WITH tag AS (INSERT INTO tags (user_id, name, color_token) VALUES ($1, 'Math', 'info') RETURNING id),
            task AS (INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V') RETURNING id)
       INSERT INTO task_tags (user_id, task_id, tag_id) SELECT $1, task.id, tag.id FROM task, tag`,
      [user.id],
    );
    await pool.query(
      `INSERT INTO tasks (user_id, title, position, archived_at) VALUES ($1, 'Old essay', 'V', now())`,
      [user.id],
    );
    await page.goto("/tasks");
    const title = await box(page.getByRole("heading", { name: "Essay" }));
    const tags = await box(page.getByRole("list", { name: "Tags" }));
    expect(tags.y - title.y - title.height).toBeLessThanOrEqual(8);

    await page.goto("/tasks/archived");
    const restore = await box(page.getByRole("button", { name: "Restore Old essay" }));
    const remove = await box(page.getByRole("button", { name: "Delete Old essay" }));
    expect(remove.y).toBe(restore.y);
  });

  test("Undo in a message looks like the app's other buttons", async ({ userPage: page, user, pool }) => {
    await pool.query(`INSERT INTO tasks (user_id, title, position) VALUES ($1, 'Essay', 'V')`, [user.id]);
    await page.goto("/tasks");
    await page.getByRole("button", { name: "Actions for Essay" }).click();
    await page.getByRole("menuitem", { name: "Archive" }).click();
    const undo = page.getByRole("button", { name: "Undo" });
    await expect(undo).toHaveCSS("border-radius", "12px");
    await expect(undo).toHaveCSS("font-family", /Nunito/);
    expect((await box(undo)).height).toBeGreaterThanOrEqual(44);
  });

  test("the date of a recent note is under its text", async ({ userPage: page, user, pool }) => {
    await pool.query(
      `INSERT INTO notes (user_id, title, body_md, excerpt, content_version)
       VALUES ($1, 'Lecture', 'Text', 'Text', 2)`,
      [user.id],
    );
    await page.goto("/");
    const note = page.getByRole("link", { name: /Lecture/ });
    await expect(note.getByText("Text", { exact: true })).toBeVisible();
    // Both in one go, because the rest of Home can still load and move them.
    const gap = await note.evaluate((link) => {
      const text = [...link.querySelectorAll("*")].find((el) => el.childElementCount === 0 && el.textContent === "Text")!;
      return link.querySelector("time")!.getBoundingClientRect().top - text.getBoundingClientRect().bottom;
    });
    expect(gap).toBeGreaterThanOrEqual(0);
  });
});

test.describe("on tablets, foldables and a phone on its side", () => {
  test.use({ viewport: { width: 780, height: 300 }, hasTouch: true, isMobile: true });

  test("a whole month and a useful menu fit a phone on its side", async ({ userPage: page, user, pool }) => {
    await pool.query(
      `INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, 'Essay', 'V', '2020-01-15')`,
      [user.id],
    );
    await page.goto("/");
    await page.getByRole("button", { name: "New date: Essay" }).filter({ visible: true }).click();
    const menu = page.getByRole("menu");
    await expect(menu).toBeVisible();
    expect(await menu.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await page.getByRole("menuitem", { name: "Choose a day…" }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("grid")).toBeVisible();
    expect(await dialog.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await expect(dialog.getByRole("heading", { name: "New date" })).toBeInViewport({ ratio: 1 });
  });

  test("in a very low window the bars scroll away, but not the one that says if a note is saved", async ({
    userPage: page,
    user,
    pool,
  }) => {
    const { rows } = await pool.query(
      `INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, 'Essay', $2, 2) RETURNING id`,
      [user.id, "A line of text.\n".repeat(60)],
    );
    await page.setViewportSize({ width: 320, height: 256 });
    await page.goto("/settings/preferences");
    const bars = [page.locator("main > header"), page.getByRole("navigation", { name: "Main" })];
    await expect(bars[0]).toBeInViewport();
    await expect(bars[1]).not.toBeInViewport();
    // The page can still grow after the first scroll, because its placeholder is a little shorter.
    await expect(async () => {
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expect(bars[1]).toBeInViewport({ ratio: 1, timeout: 500 });
    }).toPass({ timeout: 10_000 });
    await expect(bars[0]).not.toBeInViewport();

    await page.goto(`/notes/${rows[0].id}`);
    await expect(page.getByLabel("Text", { exact: true })).toBeEditable();
    await page.evaluate(() => scrollTo(0, 400));
    await expect(page.locator("[data-document-bar]")).toBeInViewport({ ratio: 1 });
  });

  test("days are wide enough in the Journal's month and in the calendar", async ({ userPage: page, user, pool }) => {
    await pool.query(
      `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version, mood_level)
       VALUES ($1, 1, '2030-01-15', 'Text', 2, 3)`,
      [user.id],
    );
    for (const width of [768, 1024]) {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/journal");
      expect((await box(page.getByRole("table").getByRole("link"))).width).toBeGreaterThan(40);
    }
    const day = page.getByRole("gridcell").first();
    await page.setViewportSize({ width: 1279, height: 900 });
    await page.goto("/calendar");
    const before = (await box(day)).width;
    await page.setViewportSize({ width: 1280, height: 900 });
    expect((await box(day)).width).toBeGreaterThanOrEqual(before);
    const calendars = await box(page.getByRole("region", { name: "Imported calendars" }));
    expect(calendars.width).toBeCloseTo((await box(page.getByRole("grid"))).width, -1);
  });

  test("the month sits in the middle of its dialog on a tablet", async ({ userPage: page, user, pool }) => {
    await pool.query(
      `INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, $2, 'V', '2020-01-15')`,
      [user.id, LONG_TITLE],
    );
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/");
    await page.getByRole("button", { name: /^New date/ }).filter({ visible: true }).click();
    await page.getByRole("menuitem", { name: "Choose a day…" }).click();
    const dialog = await box(page.getByRole("dialog"));
    const month = await box(page.getByRole("dialog").getByRole("grid"));
    const left = month.x - dialog.x;
    expect(Math.abs(dialog.width - month.width - 2 * left)).toBeLessThanOrEqual(2);
  });

  test("long tags, note titles and the landing page's links have room", async ({ userPage: page, user, pool }) => {
    await pool.query(
      `INSERT INTO tags (user_id, name, color_token) VALUES ($1, $2, 'info'), ($1, 'Introduction to Psychology', 'info')`,
      [user.id, "W".repeat(30)],
    );
    await pool.query(`INSERT INTO notes (user_id, title) VALUES ($1, $2)`, [user.id, LONG_TITLE]);
    await page.setViewportSize({ width: 360, height: 660 });
    await page.goto("/settings/tags");
    const name = page.getByText("Introduction to Psychology", { exact: true });
    expect(await name.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    await page.goto("/tasks");
    await page.getByRole("button", { name: "New task" }).first().click();
    const form = page.getByRole("dialog");
    await expect(form.getByText("W".repeat(30))).toBeVisible();
    expect(await form.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

    await page.setViewportSize({ width: 1024, height: 768 });
    await page.goto("/notes");
    expect((await box(page.getByRole("heading", { name: LONG_TITLE }))).height).toBeGreaterThan(40);
    await page.context().clearCookies();
    await page.goto("/");
    const link = page.getByRole("navigation", { name: "Features" }).getByRole("link", { name: "Focus" });
    expect((await box(link)).height).toBeGreaterThanOrEqual(44);
  });
});

test.describe("the timer of a focus session", () => {
  test.use({ viewport: { width: 360, height: 660 }, hasTouch: true, isMobile: true });

  async function startSession(page: Page, pool: Pool, userId: string, note?: string) {
    await pool.query(`INSERT INTO focus_sessions (user_id, mode, status, current_phase, phase_started_at)
       VALUES ($1, 'pomodoro', 'running', 'work', now())`, [userId]);
    if (note !== undefined) {
      await pool.query(`INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, 'Essay', $2, 2)`, [
        userId,
        note,
      ]);
    }
    await page.goto("/focus");
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(page.getByRole("button", { name: "Pause" })).toBeVisible();
    if (note === undefined) return;
    const picker = page.getByRole("combobox", { name: "Note" });
    if (!(await picker.isVisible())) await page.getByRole("button", { name: "Note", exact: true }).click();
    await picker.click();
    await page.getByRole("option", { name: "Essay" }).click();
    await expect(page.getByLabel("Text", { exact: true })).toBeEditable();
  }

  test("moves into the top bar with its button when it scrolls away", async ({ userPage: page, user, pool }) => {
    await startSession(page, pool, user.id, "A line of text.\n".repeat(90));
    const bar = page.locator("header").filter({ visible: true });
    await expect(bar.getByRole("button", { name: "Pause" })).toHaveCount(0);
    // Someone who only reads has no focus anywhere, and the page must not take them back up.
    await page.evaluate(() => {
      (document.activeElement as HTMLElement).blur();
      scrollTo(0, 700);
    });
    const pause = bar.getByRole("button", { name: "Pause" });
    await expect(pause).toBeInViewport({ ratio: 1 });
    await expect(bar.getByText(/^\d\d:\d\d$/)).toBeInViewport({ ratio: 1 });
    await expectNoSidewaysScroll(page);
    await expectAccessible(page);
    // Everything that stays in place takes less than a sixth of the window.
    const status = await box(page.locator("[data-status-bar]"));
    expect(status.y + status.height).toBeLessThanOrEqual(110);

    await pause.press("Enter");
    const resume = bar.getByRole("button", { name: "Resume" });
    await expect(resume).toBeFocused();
    expect(await page.evaluate(() => scrollY)).toBe(700);
    // The button in the bar goes away, and the one on the timer takes over the focus.
    await page.evaluate(() => scrollTo(0, 0));
    await expect(resume).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Resume" })).toBeFocused();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
  });

  test("the bar takes over as soon as the time only touches it", async ({ userPage: page, user, pool }) => {
    await page.setViewportSize({ width: 320, height: 400 });
    await startSession(page, pool, user.id);
    const time = page.getByRole("timer");
    const { y, height } = await box(time);
    await page.evaluate((y) => scrollTo(0, y), y + height - 48);
    expect(await time.evaluate((el) => el.getBoundingClientRect().bottom)).toBe(48);
    await expect(page.locator("header").filter({ visible: true }).getByText(/^\d\d:\d\d$/)).toBeVisible();
  });

  test("a Pause in the top bar that fails says so in view", async ({ userPage: page, user, pool }) => {
    await startSession(page, pool, user.id, "A line of text.\n".repeat(90));
    await page.evaluate(() => scrollTo(0, 700));
    const pause = page.locator("header").filter({ visible: true }).getByRole("button", { name: "Pause" });
    await expect(pause).toBeVisible();
    await page.route("**/*", (route) => (route.request().method() === "POST" ? route.abort() : route.continue()));
    await pause.click();
    const alert = page.getByRole("alert").filter({ hasText: "Check your connection" });
    await expect(alert).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => scrollY)).toBe(700);
    // It covers neither the bar nor whether the note is saved.
    const { y, height } = await box(alert);
    expect(y).toBeGreaterThanOrEqual(48);
    await expect
      .poll(async () => (await box(page.locator("[data-status-bar]"))).y)
      .toBeGreaterThanOrEqual(y + height);
    await expectAccessible(page);

    // Back at the timer, it has its place above it again.
    await page.evaluate(() => scrollTo(0, 0));
    await expect(pause).toHaveCount(0);
    await expect(alert).toBeInViewport({ ratio: 1 });
    expect((await box(alert)).y + height).toBeLessThanOrEqual((await box(page.getByRole("button", { name: "Pause" }))).y);

    await page.unroute("**/*");
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    await expect(alert).toHaveCount(0);
  });

  test("nothing moves when it is paused", async ({ userPage: page, user, pool }) => {
    await startSession(page, pool, user.id);
    const below = page.getByRole("group", { name: "Show below the timer" });
    const { y } = await box(below);
    await page.getByRole("button", { name: "Pause" }).click();
    await expect(page.getByText("Paused", { exact: true })).toBeVisible();
    expect((await box(below)).y).toBe(y);
  });

  test("This week comes into view on a phone on its side", async ({ userPage: page, user, pool }) => {
    await page.setViewportSize({ width: 780, height: 300 });
    await startSession(page, pool, user.id);
    await page.getByRole("button", { name: "This week" }).first().click();
    await expect(page.getByRole("heading", { name: "This week" })).toBeInViewport({ ratio: 1 });
  });

  test("leaves room for the scratchpad on a laptop, and for every formatting button on a tablet", async ({
    userPage: page,
    user,
    pool,
  }) => {
    await page.setViewportSize({ width: 1366, height: 657 });
    await startSession(page, pool, user.id);
    const scratchpad = page.getByRole("region", { name: "Scratchpad" });
    expect(await scratchpad.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
    await pool.query(`DELETE FROM focus_sessions WHERE user_id = $1`, [user.id]);

    await page.setViewportSize({ width: 1024, height: 768 });
    await startSession(page, pool, user.id, "Text");
    await page.getByRole("button", { name: "This week" }).click();
    await expect(page.getByRole("heading", { name: "This week" })).toBeVisible();
    const note = await box(page.getByRole("region", { name: "Note" }));
    for (const button of await page.getByRole("toolbar").getByRole("button").all()) {
      const { x, width } = await box(button);
      expect(x + width).toBeLessThanOrEqual(note.x + note.width);
    }
  });
});
