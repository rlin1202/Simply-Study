import type { Page } from "@playwright/test";

import { expect, expectAccessible, test } from "./test";

const dialog = (page: Page) => page.getByRole("dialog", { name: /task$/ });
const text = (page: Page) => dialog(page).getByRole("textbox", { name: "Description" });
const tool = (page: Page, name: string) =>
  dialog(page).getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name, exact: true });

async function openNew(page: Page) {
  await page.goto("/tasks");
  await page.getByRole("button", { name: "New task" }).first().click();
  await expect(text(page)).toBeEditable();
}
const TASK = `INSERT INTO tasks (user_id, title, position, description_md) VALUES ($1, 'Essay', 'V', $2)`;
async function openSaved(page: Page) {
  await page.goto("/tasks");
  await page.getByRole("link", { name: "Essay" }).filter({ visible: true }).click();
  await page.getByRole("button", { name: "Edit" }).click();
  await expect(text(page)).toBeEditable();
}

test("formats a description with the buttons and the keyboard", { tag: "@phone" }, async ({ userPage: page, pool, user }) => {
  await openNew(page);
  await dialog(page).getByLabel("Title").fill("Lab report");
  // The label leads to the text, as for any other field.
  await dialog(page).getByText("Description", { exact: true }).click();
  await expect(text(page)).toBeFocused();
  await tool(page, "Checklist").click();
  await page.keyboard.type("Measure");
  // Enter writes the next line instead of saving the form.
  await page.keyboard.press("Enter");
  await tool(page, "Bold").click();
  await page.keyboard.type("Twice");
  await expect(tool(page, "Bold")).toHaveAttribute("aria-pressed", "true");
  await expectAccessible(page);

  await dialog(page).getByRole("button", { name: "Add task" }).click();
  await expect(dialog(page)).toBeHidden();
  const { rows } = await pool.query(`SELECT description_md FROM tasks WHERE user_id = $1`, [user.id]);
  expect(rows).toEqual([{ description_md: "- [ ] Measure\n- [ ] **Twice**" }]);
});

test("Tab leaves the description, also from a list, and Escape asks before it closes", async ({ userPage: page, pool, user }) => {
  await pool.query(TASK, [user.id, "- a\n- b"]);
  await openSaved(page);
  await text(page).getByText("b").click();
  await page.keyboard.press("End");
  await page.keyboard.type("c");
  await page.keyboard.press("Tab");
  await expect(dialog(page).getByRole("button", { name: /^Due date/ })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(text(page)).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(dialog(page).getByRole("toolbar").locator(":focus")).toBeVisible();
  await text(page).focus();

  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(text(page)).toBeFocused();
  // The cursor is still where it was, and nothing was indented.
  await page.keyboard.type("d");
  await expect(text(page).locator("li")).toHaveText(["a", "bcd"]);
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect.poll(async () => (await pool.query(`SELECT description_md FROM tasks WHERE user_id = $1`, [user.id])).rows[0].description_md).toBe("- a\n- bcd");
});

test("a link is added in a dialog over the form, which Back and Escape close first", { tag: "@phone" }, async ({ userPage: page }) => {
  await openNew(page);
  await text(page).click();
  const link = page.getByRole("dialog", { name: "Add link" });
  for (const close of [() => page.goBack(), () => page.keyboard.press("Escape")]) {
    await tool(page, "Link").click();
    await expect(link.getByLabel("Address")).toBeFocused();
    await close();
    await expect(link).toBeHidden();
    await expect(text(page)).toBeFocused();
  }
  await tool(page, "Link").click();
  await link.getByLabel("Address").fill("wikipedia.org");
  // Nothing typed in the upper dialog gets lost either.
  await page.goBack();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(link.getByLabel("Address")).toHaveValue("wikipedia.org");
  await link.getByLabel("Address").focus();
  await page.keyboard.press("Enter");
  await expect(link).toBeHidden();
  // Enter saved the link and not the task.
  await expect(text(page).getByRole("link")).toHaveAttribute("href", "https://wikipedia.org");
  await expect(dialog(page)).toBeVisible();

  await page.goBack();
  await expect(page.getByRole("alertdialog", { name: "Discard your changes?" })).toBeVisible();
});

// Radix hears of a new window a moment after it opens, and until then sends Escape to the one below.
for (const [what, by] of [["link", "Escape"], ["link", "Back"], ["day", "Escape"]] as const) {
  test(`${by} in the first moment of choosing a ${what} leaves the form open`, async ({ userPage: page }) => {
    await openNew(page);
    await page.evaluate((by) => {
      const form = document.querySelector("[role=dialog]")!;
      addEventListener("focusin", function press(event) {
        if (form.contains(event.target as Node)) return;
        removeEventListener("focusin", press);
        if (by === "Back") history.back();
        else event.target!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
        document.body.dataset.pressed = by;
      });
    }, by);
    const button = what === "link" ? tool(page, "Link") : dialog(page).getByRole("button", { name: /^Due date/ });
    await button.click();
    await expect(page.locator(`body[data-pressed=${by}]`)).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(1);
    await expect(dialog(page)).toBeVisible();
    await expect(what === "link" ? text(page) : button).toBeFocused();
  });
}

test("the description stays as it was when only the title changes", async ({ userPage: page, pool, user }) => {
  const markdown = "* one\n\n| x | y |\n|---|---|\n![plan](https://example.org/plan.png)\n1. 1";
  await pool.query(TASK, [user.id, markdown]);
  await openSaved(page);
  await text(page).click();
  await dialog(page).getByLabel("Title").fill("Essay 2");
  await dialog(page).getByRole("button", { name: "Save" }).click();
  await expect(dialog(page)).toBeHidden();
  const { rows } = await pool.query(`SELECT title, description_md FROM tasks WHERE user_id = $1`, [user.id]);
  expect(rows).toEqual([{ title: "Essay 2", description_md: markdown }]);
});

test("pasted formatting, Undo, and a text from right to left", async ({ userPage: page }) => {
  await openNew(page);
  await text(page).click();
  await text(page).evaluate((node) => {
    const data = new DataTransfer();
    data.setData("text/html", "<ul><li>פריט <b>ראשון</b></li></ul>");
    node.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
  });
  await expect(text(page).locator("li strong")).toHaveText("ראשון");
  await expect(text(page).locator("ul")).toHaveCSS("direction", "rtl");
  await tool(page, "Undo").click();
  await expect(text(page).locator("li")).toHaveCount(0);
});

test("a long description scrolls in its box, and the cursor stays in view", { tag: "@phone" }, async ({ userPage: page }) => {
  await openNew(page);
  await text(page).click();
  for (let line = 0; line < 20; line++) {
    await page.keyboard.type(`Line ${line}`);
    await page.keyboard.press("Enter");
  }
  const box = (await text(page).locator("..").locator("..").boundingBox())!;
  expect(box.height).toBeLessThanOrEqual(241);
  await expect(text(page).getByText("Line 19")).toBeInViewport({ ratio: 1 });
  await expect(text(page).getByText("Line 0", { exact: true })).not.toBeInViewport();
});
