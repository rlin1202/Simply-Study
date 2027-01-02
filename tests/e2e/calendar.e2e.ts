import type { Page } from "@playwright/test";
import type { Pool } from "pg";

import { chooseNew, expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

/** Events in January 2030, in an uploaded calendar. */
async function addEvents(pool: Pool, userId: string) {
  const { rows } = await pool.query(
    `INSERT INTO calendar_sources (user_id, name, kind, color_token)
     VALUES ($1, 'Canvas', 'ics_upload', 'info') RETURNING id`,
    [userId],
  );
  const add = (title: string, day: string, rrule: string | null = null) =>
    pool.query(
      `INSERT INTO calendar_events (user_id, calendar_source_id, ics_uid, title, is_all_day, start_date, end_date, rrule)
       VALUES ($1, $2, $3, $3, true, $4::date, $4::date + 1, $5)`,
      [userId, rows[0].id, title, day, rrule],
    );
  await add("Essay due", "2030-01-15");
  await add("Reading group", "2030-01-15");
  await add("Lecture", "2030-01-08", "FREQ=WEEKLY");
}

const day = (page: Page, name: RegExp) => page.getByRole("gridcell", { name });
const agenda = (page: Page, name: string) => page.getByRole("region", { name });

test("move through the calendar with the keyboard", async ({ userPage: page, user, pool }) => {
  await addEvents(pool, user.id);
  await page.goto("/calendar?date=2030-01-15");
  await expect(day(page, /January 15, 3 items/)).toHaveAttribute("aria-selected", "true");
  await expectAccessible(page);

  await day(page, /January 15/).focus();
  await page.keyboard.press("ArrowDown");
  await expect(day(page, /January 22, 1 item/)).toBeFocused();
  await expect(agenda(page, "Tuesday, January 22").getByText("Lecture")).toBeVisible();

  await page.keyboard.press("PageDown");
  await expect(page.getByRole("heading", { name: "February 2030" })).toBeVisible();
  await expect(day(page, /February 22/)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(day(page, /February 17/)).toBeFocused();
  await expect(day(page, /February 17/)).toHaveAttribute("aria-selected", "true");

  const previous = page.getByRole("button", { name: "Previous month" });
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "January 2030" })).toBeVisible();
  await expect(previous).toBeFocused();
  await page.reload();
  await expect(day(page, /January 17/)).toHaveAttribute("aria-selected", "true");
});

test("turn an event into a task, and delete another", async ({ userPage: page, user, pool }) => {
  await addEvents(pool, user.id);
  await page.goto("/calendar?date=2030-01-01");
  await day(page, /January 15/).click();
  const list = agenda(page, "Tuesday, January 15");

  await list.getByRole("button", { name: "Add to tasks: Essay due" }).click();
  // The task takes the place of the event, so the title is there once.
  await expect(list.getByText("Task · To-Do")).toBeVisible();
  await expect(list.getByRole("heading", { name: "Essay due" })).toHaveCount(1);
  await expect(page.getByRole("heading", { name: "Tuesday, January 15" })).toBeFocused();
  await list.getByRole("button", { name: "Delete Reading group" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(list.getByText("Reading group")).toHaveCount(0);
  await expectAccessible(page);

  await list.getByRole("link", { name: /Open task/ }).click();
  await expect(page.getByRole("dialog", { name: "Essay due" })).toBeVisible();
});

test("turn one date of a repeating event into a task, and take it back out", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addEvents(pool, user.id);
  await page.goto("/calendar?date=2030-01-15");
  const list = agenda(page, "Tuesday, January 15");
  await list.getByRole("button", { name: "Add to tasks: Lecture" }).click();
  await expect(page.getByText("This date was added to your tasks")).toBeVisible();
  // The task takes the place of this date only.
  await expect(list.getByRole("heading", { name: "Lecture" })).toHaveCount(1);
  await expect(list.getByRole("link", { name: "Open task: Lecture" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Tuesday, January 15" })).toBeFocused();
  await expectAccessible(page);
  await day(page, /January 22/).click();
  await expect(agenda(page, "Tuesday, January 22").getByRole("button", { name: "Add to tasks: Lecture" })).toBeVisible();

  // The week and the day agree with the month.
  for (const view of ["week", "day"]) {
    await page.goto(`/calendar?date=2030-01-15&view=${view}`);
    await expect(page.getByRole("button", { name: /^Lecture, / })).toHaveCount(1);
  }

  await pool.query("UPDATE tasks SET due_date = '2030-01-16' WHERE user_id = $1", [user.id]);
  await page.goto("/calendar?date=2030-01-15");
  await expect(list.getByRole("link", { name: "In your tasks: Lecture" })).toBeVisible();
  await pool.query("UPDATE tasks SET archived_at = now() WHERE user_id = $1", [user.id]);
  await page.reload();
  await list.getByRole("button", { name: "Restore task: Lecture" }).click();
  await expect(list.getByRole("link", { name: "In your tasks: Lecture" })).toBeVisible();
  await expectNoSidewaysScroll(page);
});

for (const kind of ["native", "ics_upload"]) {
  test(`adding the last event of a long day to the tasks doesn't move the page (${kind})`, { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
    await pool.query(
      `WITH source AS (
         INSERT INTO calendar_sources (user_id, name, kind, color_token) VALUES ($1, 'Classes', $2::text, 'info') RETURNING id
       )
       INSERT INTO calendar_events (user_id, calendar_source_id, ics_uid, title, description, is_all_day, starts_at, ends_at, timezone)
       SELECT $1, id, CASE WHEN $2 = 'native' THEN NULL ELSE 'class-' || n END, 'Class ' || n, repeat('What to bring. ', 40), false,
         '2030-01-15 15:00Z'::timestamptz + n * interval '1 hour', '2030-01-15 16:00Z'::timestamptz + n * interval '1 hour', 'UTC'
       FROM source, generate_series(1, 6) n`,
      [user.id, kind],
    );
    await page.goto("/calendar?date=2030-01-15");
    const list = agenda(page, "Tuesday, January 15");
    await list.getByRole("button", { name: "Add to tasks: Class 6" }).press("Enter");
    const added = list.getByRole("link", { name: kind === "native" ? "In your tasks: Class 6" : "Open task: Class 6" });
    await expect(added).toBeVisible();
    await expect(list.getByRole("button", { name: "Add to tasks: Class 6" })).toHaveCount(0);
    // An imported event makes room for its task, and the focus goes to the day.
    await expect(kind === "native" ? added : list.getByRole("heading", { name: "Tuesday, January 15" })).toBeFocused();
    await expect(added).toBeInViewport();

    if (kind !== "native") return;
    await pool.query("UPDATE tasks SET archived_at = now() WHERE user_id = $1", [user.id]);
    await page.reload();
    await list.getByRole("button", { name: "Restore task: Class 6" }).press("Enter");
    await expect(added).toBeFocused();
    await expect(added).toBeInViewport();
  });
}

test("open a day from the upcoming ones", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  // More than a month of distance in the address: the list counts from today, not from there.
  await pool.query(
    `WITH source AS (
       INSERT INTO calendar_sources (user_id, name, kind, color_token)
       VALUES ($1, 'Canvas', 'ics_upload', 'info') RETURNING id
     ), today AS (SELECT (now() AT TIME ZONE 'America/New_York')::date AS day)
     INSERT INTO calendar_events (user_id, calendar_source_id, title, is_all_day, start_date, end_date)
     SELECT $1, source.id, title, true, day + ahead, day + ahead + 1
     FROM source, today, (VALUES ('Lab report', 3), ('Final exam', 12), ('Far away', 60)) e (title, ahead)`,
    [user.id],
  );
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, due_date)
     VALUES ($1, 'Return books', 'a1', 'todo', '2020-01-15'), ($1, 'Old essay', 'a2', 'done', '2020-01-15')`,
    [user.id],
  );
  await page.goto("/calendar?date=2030-01-15");
  const upcoming = page.getByRole("region", { name: "Upcoming" });
  // However old it is, and only the one that is still open.
  await expect(upcoming.getByRole("link", { name: /^1 task past due/ })).toBeVisible();
  await expect(upcoming.getByRole("heading", { level: 3 })).toHaveCount(2);
  await expect(upcoming.getByText("Far away")).toHaveCount(0);
  await expectAccessible(page);

  // Another month, so it loads first. Then the focus is on the day, and the agenda shows it.
  await upcoming.getByRole("listitem").filter({ hasText: "Final exam" }).getByRole("button").click();
  await expect(page.getByRole("gridcell", { selected: true })).toBeFocused();
  const remove = page.getByRole("button", { name: "Delete Final exam" });
  await expect(remove).toBeVisible();

  await remove.click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(upcoming.getByRole("heading", { level: 3 })).toHaveCount(1);
  await expect(upcoming.getByText("Lab report")).toBeVisible();
});

test("the calendar fits on a phone", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await addEvents(pool, user.id);
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/calendar?date=2030-01-15");
  await expect(day(page, /January 15/)).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});

test("hide, show and delete an imported calendar", async ({ userPage: page, user, pool }) => {
  await addEvents(pool, user.id);
  await page.goto("/calendar?date=2030-01-15");
  const shown = page.getByRole("checkbox", { name: "Show Canvas" });
  await shown.click();
  await expect(day(page, /January 15$/)).toBeVisible();
  await shown.click();
  await expect(day(page, /January 15, 3 items/)).toBeVisible();

  await page.getByRole("button", { name: "Delete Canvas" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(day(page, /January 15$/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Imported calendars" })).toBeFocused();
  await expectAccessible(page);
});

const ics = (...events: [uid: string, date: string, description?: string][]) => ({
  name: "fall.ics",
  mimeType: "text/calendar",
  buffer: Buffer.from(
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      ...events.flatMap(([uid, date, description = ""]) => [
        "BEGIN:VEVENT",
        `UID:${uid}`,
        `SUMMARY:${uid}`,
        `DESCRIPTION:${description}`,
        `DTSTART;VALUE=DATE:${date}`,
        "END:VEVENT",
      ]),
      "END:VCALENDAR",
      "",
    ].join("\r\n"),
  ),
});

test("import a calendar and update it with a newer file", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  const openImport = page.getByRole("button", { name: "Import", exact: true });
  await openImport.click();
  await page.getByLabel("Choose a file").setInputFiles(ics(["Essay", "20300115"], ["Party", "20300115"]));
  await page.getByRole("button", { name: "Preview events" }).click();
  await page.getByRole("checkbox", { name: "Party" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Import 1 event" }).click();
  await expect(agenda(page, "Tuesday, January 15").getByText("Essay")).toBeVisible();
  await expect(openImport).toBeFocused();

  await openImport.click();
  await page.getByLabel("Choose a file").setInputFiles(ics(["Essay", "20300116"]));
  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: "Update existing: fall" }).click();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Preview events" }).click();
  await expect(page.getByText("Jan 16, 2030 (was Jan 15, 2030)")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Apply 1 change" }).click();
  await day(page, /January 16, 1 item/).click();
  await expect(agenda(page, "Wednesday, January 16").getByText("Essay")).toBeVisible();
});

test("import a file that is larger than 1 MB", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  await page.getByRole("button", { name: "Import", exact: true }).click();
  // Next.js refuses more than 1 MB unless next.config.ts allows it. The size comes from a few long
  // events, because Playwright takes seconds to search a list of thousands.
  const events = Array.from({ length: 100 }, (_, i): [string, string, string] => [
    `Essay ${i}`,
    `203001${10 + (i % 20)}`,
    "Read the text. ".repeat(800),
  ]);
  await page.getByLabel("Choose a file").setInputFiles(ics(...events));
  await page.getByRole("button", { name: "Preview events" }).click();
  await page.getByRole("button", { name: "Import 100 events" }).click();
  await expect(day(page, /January 15, 5 items/)).toBeVisible();
});

test("a newer file moves the task made from its event", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  const openImport = page.getByRole("button", { name: "Import", exact: true });
  await openImport.click();
  await page.getByLabel("Choose a file").setInputFiles(ics(["Essay", "20300115"]));
  await page.getByRole("button", { name: "Preview events" }).click();
  await page.getByRole("button", { name: "Import 1 event" }).click();
  await page.getByRole("button", { name: "Add to tasks: Essay" }).click();
  await expect(page.getByRole("link", { name: "Open task: Essay" })).toBeVisible();

  await openImport.click();
  await page.getByLabel("Choose a file").setInputFiles(ics(["Essay", "20300118"]));
  await page.getByRole("combobox").click();
  await page.getByRole("option", { name: "Update existing: fall" }).click();
  await page.getByRole("button", { name: "Preview events" }).click();
  await page.getByRole("button", { name: "Apply 1 change" }).click();

  await expect(agenda(page, "Tuesday, January 15").getByText("Nothing on this day")).toBeVisible();
  await day(page, /January 18, 1 item/).click();
  await expect(
    agenda(page, "Friday, January 18").getByRole("link", { name: "Open task: Essay" }),
  ).toBeVisible();
});

test("add, edit and delete an event of your own", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  await chooseNew(page, "Event");
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await dialog.getByLabel("Title").fill("Study group");
  await dialog.getByLabel("Start time", { exact: true }).fill("2 pm");
  await expect(dialog.getByLabel("End time", { exact: true })).toHaveValue("3:00 PM");
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Add event" }).click();

  const january = agenda(page, "Tuesday, January 15");
  await expect(january.getByText("2:00 PM to 3:00 PM")).toBeVisible();
  await expect(day(page, /January 15, 1 item/)).toBeFocused();

  // To another month, which the calendar opens.
  await january.getByRole("button", { name: "Edit Study group" }).click();
  await dialog.getByRole("button", { name: /^Starts/ }).click();
  await page.getByRole("button", { name: /next month/i }).last().click();
  await page.getByRole("button", { name: /February 5, 2030/ }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  const february = agenda(page, "Tuesday, February 5");
  await expect(february.getByText("2:00 PM to 3:00 PM")).toBeVisible();
  await expect(day(page, /February 5, 1 item/)).toBeFocused();
  await expectNoSidewaysScroll(page);

  await february.getByRole("button", { name: "Edit Study group" }).click();
  await expect(dialog.getByLabel("Title")).toHaveValue("Study group");
  await page.keyboard.press("Escape");
  await expect(february.getByRole("button", { name: "Edit Study group" })).toBeFocused();

  await february.getByRole("button", { name: "Delete Study group" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(february.getByText("Nothing on this day")).toBeVisible();
});

/** On January 15, 2030, on the clock of the test account: two events at once, one after them, and one over midnight. */
async function addTimedEvents(pool: Pool, userId: string) {
  await addEvents(pool, userId);
  const { rows } = await pool.query("SELECT id FROM calendar_sources WHERE user_id = $1", [userId]);
  const add = (title: string, start: string, end: string) =>
    pool.query(
      `INSERT INTO calendar_events
         (user_id, calendar_source_id, ics_uid, title, is_all_day, starts_at, ends_at, timezone)
       VALUES ($1, $2, $3, $3, false, $4::timestamptz, $5::timestamptz, 'America/New_York')`,
      [userId, rows[0].id, title, start, end],
    );
  await add("Physics lab", "2030-01-15 09:00 America/New_York", "2030-01-15 11:00 America/New_York");
  await add("Study group", "2030-01-15 10:00 America/New_York", "2030-01-15 11:00 America/New_York");
  await add("Lunch", "2030-01-15 12:00 America/New_York", "2030-01-15 12:30 America/New_York");
  await add("Night shift", "2030-01-15 22:00 America/New_York", "2030-01-16 02:00 America/New_York");
}

test("plan a week and a day by their hours", async ({ userPage: page, user, pool }) => {
  await addTimedEvents(pool, user.id);
  await page.goto("/calendar?date=2030-01-15");
  await page.getByRole("button", { name: "Week", exact: true }).click();
  await expect(page).toHaveURL(/date=2030-01-15&view=week/);
  await expectAccessible(page);
  await expectNoSidewaysScroll(page);

  const item = (name: RegExp) => page.getByRole("button", { name });
  const boxOf = async (name: RegExp) => (await item(name).first().boundingBox())!;
  const lab = await boxOf(/^Physics lab, /);
  const group = await boxOf(/^Study group, /);
  const lunch = await boxOf(/^Lunch, /);
  expect(group.x).toBeGreaterThanOrEqual(lab.x + lab.width);
  expect(group.y).toBeGreaterThan(lab.y);
  expect(lunch.y).toBeGreaterThanOrEqual(lab.y + lab.height);
  expect(lunch.width).toBeGreaterThan(lab.width * 1.8);
  await expect(item(/^Night shift, /)).toHaveCount(2);

  await item(/^Physics lab, /).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { name: "Physics lab" })).toBeFocused();

  // An event over midnight is in the list of both days, and the focus goes to the one that opens.
  await item(/^Night shift, /).last().focus();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/date=2030-01-16/);
  await expect(page.getByRole("heading", { name: "Wednesday, January 16" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Night shift" })).toBeFocused();
  await page.getByRole("button", { name: "Tue 15" }).click();

  await page.getByRole("button", { name: "Day", exact: true }).click();
  await page.getByRole("button", { name: "Next day" }).click();
  await expect(page).toHaveURL(/date=2030-01-16&view=day/);
  await expect(item(/^Night shift, /)).toHaveCount(1);
  await expect(item(/^Lunch, /)).toHaveCount(0);
  await expectAccessible(page);
  await page.reload();
  await expect(item(/^Night shift, /)).toHaveCount(1);
});

test("add an event in the week view and stay oriented", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15&view=week");
  await chooseNew(page, "Event");
  await page.getByRole("textbox", { name: "Title" }).fill("Office hours");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeHidden();
  // The strip of the week and the columns both have a button for the day. Only one is visible.
  const day = page.getByRole("button", { name: /^Tue 15 January/ });
  await expect(day).toBeFocused();
  await expectAccessible(page);

  if (page.viewportSize()!.width < 768) return;
  await page.setViewportSize({ width: 1280, height: 500 });
  await page.evaluate(() => scrollTo(0, 500));
  await expect(day).toBeInViewport({ ratio: 1 });
});

test("see a week on a phone, one day at a time", async ({ userPage: page, user, pool }) => {
  await addTimedEvents(pool, user.id);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto("/calendar?date=2030-01-15&view=week");
  await expect(page.getByRole("button", { name: /^Lunch, / })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);

  const wednesday = page.getByRole("button", { name: /^Wed 16 January/ });
  await wednesday.click();
  await expect(wednesday).toBeFocused();
  await expect(page.getByRole("button", { name: /^Lunch, / })).toBeHidden();
  await expect(page.getByRole("button", { name: /^Night shift, / })).toBeVisible();
});

test("repeat an event, change one date and delete another", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  await chooseNew(page, "Event");
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title").fill("Lab");
  await dialog.getByRole("combobox", { name: "Repeats" }).click();
  await page.getByRole("option", { name: "Every week" }).click();
  await dialog.getByRole("button", { name: "Th, Thursday" }).click();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Add event" }).click();
  await expect(day(page, /January 17, 1 item/)).toBeVisible();
  await expect(day(page, /January 22, 1 item/)).toBeVisible();

  await day(page, /January 22/).click();
  const agenda22 = agenda(page, "Tuesday, January 22");
  await agenda22.getByRole("button", { name: "Edit Lab" }).click();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Only Tuesday, January 22" }).click();
  await dialog.getByLabel("Title").fill("Exam");
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(agenda22.getByRole("heading", { name: "Exam" })).toBeVisible();
  await expect(day(page, /January 22, 1 item/)).toBeFocused();

  await day(page, /January 24/).click();
  await agenda(page, "Thursday, January 24").getByRole("button", { name: "Delete Lab" }).click();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Delete this date" }).click();
  await expect(day(page, /January 24$/)).toBeVisible();
  await expect(day(page, /January 29, 1 item/)).toBeVisible();

  await day(page, /January 29/).click();
  await agenda(page, "Tuesday, January 29").getByRole("button", { name: "Edit Lab" }).click();
  await dialog.getByRole("button", { name: "All dates" }).click();
  await expect(dialog.getByText("2 dates were changed or deleted on their own.")).toBeVisible();
  await dialog.getByRole("combobox", { name: "Repeats" }).click();
  await page.getByRole("option", { name: "Never" }).click();
  await dialog.getByRole("button", { name: "Save" }).click();
  await expect(day(page, /January 29$/)).toBeVisible();
  await expect(day(page, /January 15, 1 item/)).toBeVisible();
});

test("plan time for a task, from the calendar and from the task", { tag: "@phone" }, async ({ userPage: page, user, pool }) => {
  await pool.query(
    "INSERT INTO tasks (user_id, title, position, due_date) VALUES ($1, 'Essay', 'n', '2030-01-18')",
    [user.id],
  );
  await page.goto("/calendar?date=2030-01-18");
  await page.getByRole("button", { name: "Plan time: Essay" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("textbox", { name: "Start time" }).fill("2pm");
  await dialog.getByRole("combobox", { name: "How long" }).click();
  await page.getByRole("option", { name: "2 hours" }).click();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: "Plan time" }).click();
  await expect(page.getByText("Time planned")).toBeVisible();
  await expect(dialog).toBeHidden();
  // It is today, so the calendar went there.
  await expect(page.getByText("2:00 PM to 4:00 PM")).toBeVisible();
  await expectAccessible(page);

  await page.getByRole("link", { name: "Open task: Essay" }).click();
  await expect(dialog.getByText(/, 2:00 PM to 4:00 PM$/)).toBeVisible();
  await expectAccessible(page);
  await dialog.getByRole("button", { name: /^Change planned time/ }).click();
  await dialog.getByRole("textbox", { name: "Start time" }).fill("5pm");
  await dialog.getByRole("button", { name: "Save" }).click();
  // The task is there again, with the new time.
  await expect(dialog.getByText(/, 5:00 PM to 7:00 PM$/)).toBeVisible();

  await dialog.getByRole("button", { name: /^Change planned time/ }).click();
  await dialog.getByRole("button", { name: "Remove" }).click();
  await expect(dialog.getByRole("button", { name: "Plan time" })).toBeVisible();
  await expect(dialog.getByText(/ to 7:00 PM$/)).toHaveCount(0);
});

test("add a task and a reminder on the chosen day", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar?date=2030-01-15");
  const dialog = page.getByRole("dialog");
  await page.getByRole("button", { name: "New", exact: true }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Event" })).toBeVisible();
  await expectAccessible(page, "[role=menu]");
  await page.keyboard.press("t");
  await expect(page.getByRole("menuitem", { name: "Task" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(dialog.getByLabel("Title")).toBeFocused();
  await dialog.getByLabel("Title").fill("Essay");
  await dialog.getByRole("button", { name: "Add task" }).click();
  const january = agenda(page, "Tuesday, January 15");
  await expect(january.getByText("Due this day")).toBeVisible();
  await expect(day(page, /January 15, 1 item/)).toBeFocused();

  await chooseNew(page, "Reminder");
  await dialog.getByLabel("Remind me to").fill("Call home");
  await dialog.getByRole("button", { name: "Add reminder" }).click();
  await expect(january.getByRole("button", { name: "Edit Call home" })).toBeVisible();
  await expect(day(page, /January 15, 2 items/)).toBeFocused();

  await chooseNew(page, "Task");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "New", exact: true })).toBeFocused();
});
