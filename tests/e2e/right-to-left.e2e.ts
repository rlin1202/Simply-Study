import type { Locator } from "@playwright/test";

import { expect, test } from "./test";

const TITLE = "واجب الرياضيات عن المعادلات التفاضلية من الفصل السابع";

/** How far the text is from the left and right edge of its element, in pixels. */
const gaps = (element: Locator) =>
  element.evaluate((node) => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const [text, box] = [range.getBoundingClientRect(), node.getBoundingClientRect()];
    return { left: text.left - box.left, right: box.right - text.right };
  });

test("the month shows the start of an Arabic title, not its end", async ({ userPage: page, pool, user }) => {
  await pool.query(
    `INSERT INTO tasks (user_id, title, position, status, due_date) VALUES ($1, $2, 'V', 'todo', '2027-01-13')`,
    [user.id, TITLE],
  );
  await page.goto("/calendar?date=2027-01-13");
  const title = page.getByRole("grid").getByText(TITLE);
  await expect(title).toBeVisible();

  // It is too long for its day, so what sticks out must do so on the left, where it ends.
  const { left, right } = await gaps(title);
  expect(left).toBeLessThan(-5);
  expect(right).toBeGreaterThan(-1);
});

test("Hebrew in a note starts on the right, with the marks of its lists", async ({ userPage: page, pool, user }) => {
  const { rows } = await pool.query(
    `INSERT INTO notes (user_id, title, body_md, content_version)
     VALUES ($1, 'שיעור שלישי', E'פסקה קצרה\\n- פריט ראשון\\n\\nshort', 2) RETURNING id`,
    [user.id],
  );
  await page.goto(`/notes/${rows[0].id}`);
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeEditable();

  const direction = (element: Locator) => element.evaluate((node) => getComputedStyle(node).direction);
  expect(await direction(page.getByLabel("Title", { exact: true }))).toBe("rtl");
  expect((await gaps(text.getByText("פסקה קצרה"))).right).toBeLessThan(1);
  expect((await gaps(text.getByText("short"))).left).toBeLessThan(1);
  const list = text.locator("ul");
  await expect(list).toHaveCSS("direction", "rtl");
  // The room for the marks.
  await expect(list).toHaveCSS("padding-right", "24px");
  await expect(list).toHaveCSS("padding-left", "0px");
});

test("a long Arabic title is cut at its end in a select", async ({ userPage: page, user, pool }) => {
  await pool.query(`INSERT INTO tasks (user_id, title, position) VALUES ($1, $2, 'V')`, [user.id, "اكتب مقالة عن تاريخ الأندلس ".repeat(4).trim()]);
  await page.setViewportSize({ width: 360, height: 780 });
  await page.goto("/focus");
  const task = page.getByRole("combobox", { name: "Task (optional)" });
  await task.click();
  await page.getByRole("option").last().click();
  // The element that is too long for its place is the one that reads from the right.
  const cut = await task.evaluate((button) =>
    [...button.querySelectorAll("span")]
      .filter((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth)
      .map((el) => getComputedStyle(el).direction),
  );
  expect(cut).toEqual(["rtl"]);
});
