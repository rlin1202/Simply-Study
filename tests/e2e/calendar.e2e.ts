import type { Page } from "@playwright/test";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

type FileEvent = { uid: string; title: string; day: string; rule?: string };

/** An .ics file with events that last all day, so the test does not depend on a time zone. */
function icsFile(events: FileEvent[]) {
  const lines = events.flatMap(({ uid, title, day, rule }) => [
    "BEGIN:VEVENT",
    `UID:${uid}`,
    "DTSTAMP:20270101T000000Z",
    `DTSTART;VALUE=DATE:${day.replaceAll("-", "")}`,
    `SUMMARY:${title}`,
    ...(rule ? [`RRULE:${rule}`] : []),
    "END:VEVENT",
  ]);
  const text = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Test//EN", ...lines, "END:VCALENDAR", ""];
  return { name: "biology.ics", mimeType: "text/calendar", buffer: Buffer.from(text.join("\r\n")) };
}

const essay = { uid: "essay", title: "Essay due", day: "2027-03-10" };
const lecture = { uid: "lecture", title: "Lecture", day: "2027-03-02", rule: "FREQ=WEEKLY;COUNT=6" };

async function preview(page: Page, events: FileEvent[]) {
  await page.getByRole("button", { name: "Import", exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles(icsFile(events));
}

async function importNew(page: Page, events: FileEvent[]) {
  await preview(page, events);
  await page.getByRole("button", { name: "Preview events" }).click();
  await page.getByLabel("Calendar name").fill("Biology");
  await page.getByRole("button", { name: /^Import \d+ events?$/ }).click();
  await expect(page.getByText("Calendar imported")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const agenda = (page: Page, day: string) => page.getByRole("region", { name: day });
const cell = (page: Page, day: string) => page.locator(`[data-day="${day}"]`);

test("import a file, make a task, and move both with a newer file", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2027-03-10");
  await expect(agenda(page, "Wednesday, March 10").getByText("Nothing on this day")).toBeVisible();
  await expectAccessible(page);

  await preview(page, [essay, lecture]);
  await expectAccessible(page);
  await page.getByRole("button", { name: "Preview events" }).click();
  await expect(page.getByRole("checkbox", { name: "Essay due" })).toBeChecked();
  await expectAccessible(page);
  await page.getByRole("button", { name: "Import 2 events" }).click();

  const wednesday = agenda(page, "Wednesday, March 10");
  await wednesday.getByRole("button", { name: "Add to tasks: Essay due" }).click();
  // The event is hidden while its task has a date, so the day does not show it twice.
  await expect(wednesday.getByRole("link", { name: "Open tasks: Essay due" })).toBeVisible();
  await expect(wednesday.getByRole("listitem")).toHaveCount(1);
  await expectAccessible(page);

  await preview(page, [{ ...essay, day: "2027-03-12" }, lecture]);
  await page.getByRole("combobox", { name: "Update a calendar or add a new one?" }).click();
  await page.getByRole("option", { name: /^Update existing/ }).click();
  await page.getByRole("button", { name: "Preview events" }).click();
  await expect(page.getByRole("dialog").getByText("Changed", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Apply 1 change" }).click();
  await expect(wednesday.getByText("Nothing on this day")).toBeVisible();
  await cell(page, "2027-03-12").click();
  await expect(
    agenda(page, "Friday, March 12").getByRole("link", { name: "Open tasks: Essay due" }),
  ).toBeVisible();
});

test("move through the months with the keyboard", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2027-03-02");
  await importNew(page, [lecture]);
  await expect(cell(page, "2027-03-30")).toContainText("1 item");

  await cell(page, "2027-03-02").focus();
  // The fifth lecture is on March 30, and the sixth is in the next month.
  for (const day of ["09", "16", "23", "30"]) {
    await page.keyboard.press("ArrowDown");
    await expect(cell(page, `2027-03-${day}`)).toBeFocused();
  }
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("heading", { name: "April 2027" })).toBeVisible();
  await expect(cell(page, "2027-04-06")).toBeFocused();
  const repeating = agenda(page, "Tuesday, April 6");
  await expect(repeating.getByRole("heading", { name: "Lecture" })).toBeVisible();
  // Only an event that happens once can become a task.
  await expect(repeating.getByRole("button", { name: /^Add to tasks/ })).toHaveCount(0);
});

test("hide a calendar, then delete it", async ({ userPage: page }) => {
  await page.goto("/calendar?date=2027-03-10");
  await importNew(page, [essay]);
  const event = page.getByRole("heading", { level: 3, name: "Essay due" });
  await expect(event).toBeVisible();

  const show = page.getByRole("checkbox", { name: "Show Biology" });
  await show.click();
  await expect(event).toHaveCount(0);
  await show.click();
  await expect(event).toBeVisible();

  await page.getByRole("button", { name: "Delete Biology" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("Calendar deleted")).toBeVisible();
  await expect(event).toHaveCount(0);
});

test("the calendar fits a phone", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/calendar?date=2027-03-10");
  await importNew(page, [essay, lecture]);
  await expect(page.getByRole("heading", { level: 3, name: "Essay due" })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});
