import type { Page } from "@playwright/test";

import { expect, test } from "./test";

/** Presses at the x `from` and lets go at `to`, in the middle of a line of text. */
async function drag(page: Page, from: number, to: number, y: number) {
  await page.mouse.move(from, y);
  await page.mouse.down();
  await page.mouse.move(to, y, { steps: 5 });
  await page.mouse.up();
}

// The first letter is narrow on purpose. With a wide one, 3px inside the edge is still before it.
const TEXT = "Intel";
const ITEM = "lilac";
const NOTE = `INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, 'Parts', E'${TEXT}\\n- ${ITEM}', 2) RETURNING id`;
const ENTRY = `INSERT INTO journal_entries (user_id, entry_number, entry_date, body_md, content_version)
  VALUES ($1, 1, '2027-01-01', E'${TEXT}\\n- ${ITEM}', 2) RETURNING id`;

/** Every place with an editor for formatted text. */
const PLACES: Record<string, { sql: string; label?: string; open: (page: Page, id: string) => Promise<unknown> }> = {
  "a note": { sql: NOTE, open: (page, id) => page.goto(`/notes/${id}`) },
  "a journal entry": { sql: ENTRY, open: (page, id) => page.goto(`/journal/${id}`) },
  "a note beside the timer": {
    sql: NOTE,
    async open(page) {
      await page.goto("/focus");
      await page.getByLabel("Note (optional)").click();
      await page.getByRole("option", { name: "Parts" }).click();
      await page.getByRole("button", { name: "Start focusing" }).click();
    },
  },
  "the description of a task": {
    sql: `INSERT INTO tasks (user_id, title, position, description_md) VALUES ($1, 'Parts', 'V', E'${TEXT}\\n- ${ITEM}') RETURNING id`,
    label: "Description",
    async open(page) {
      await page.goto("/tasks");
      await page.getByRole("link", { name: "Parts" }).filter({ visible: true }).click();
      await page.getByRole("button", { name: "Edit" }).click();
    },
  },
};

for (const [place, { sql, open, label = "Text" }] of Object.entries(PLACES)) {
  test(`a drag out of the text selects the whole line in ${place}`, async ({
    userPage: page,
    pool,
    user,
  }) => {
    const { rows } = await pool.query(sql, [user.id]);
    await open(page, rows[0].id);
    const text = page.getByRole("textbox", { name: label, exact: true });
    await expect(text).toBeEditable();
    const box = (await text.boundingBox())!;
    const lineOf = (words: string) =>
      text.getByText(words).evaluate((node) => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const { left, right, top, height } = range.getBoundingClientRect();
        return { left, right, middle: top + height / 2 };
      });
    const selected = () => page.evaluate(() => getSelection()?.toString());

    const line = await lineOf(TEXT);
    await drag(page, line.right + 5, box.x - 10, line.middle);
    await expect.poll(selected).toBe(TEXT);

    // The other way, where the space beside an item of a list is a trap of its own.
    const item = await lineOf(ITEM);
    await drag(page, item.left, box.x + box.width + 10, item.middle);
    await expect.poll(selected).toBe(ITEM);
  });
}

test("a drag out of a dialog selects up to the end of the field", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  const title = page.getByRole("dialog").getByLabel("Title");
  await title.fill("Intel lilac");
  const field = (await title.boundingBox())!;
  const dialog = (await page.getByRole("dialog").boundingBox())!;
  const middle = field.y + field.height / 2;
  const selected = () =>
    title.evaluate((node: HTMLInputElement) =>
      node.value.slice(node.selectionStart!, node.selectionEnd!),
    );

  // From inside the text, so the wrong direction would select its start.
  await drag(page, field.x + 30, dialog.x + dialog.width + 60, middle);
  await expect.poll(selected).toMatch(/. lilac$|^lilac$/);
  await expect(page.getByRole("dialog")).toBeVisible();
});
