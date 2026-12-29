import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

test("write an entry, set its type and mood, and delete it", async ({ userPage: page }) => {
  await page.goto("/journal");
  await expect(page.getByText("No entries yet")).toBeVisible();
  // An empty list offers the same button a second time, in its guidance.
  await page.getByRole("button", { name: "New entry" }).first().click();
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeFocused();
  await text.fill("Finished the lab");

  await page.getByRole("combobox", { name: "Mood (optional)" }).click();
  await expect(page.getByRole("option", { name: "Not set" })).toBeFocused();
  await page.keyboard.press("End");
  // Focus moves a moment after the key, so Enter has to wait for it.
  await expect(page.getByRole("option").last()).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Back to Journal" }).click();
  const card = page.getByRole("link", { name: /Entry #1/ });
  await expect(card).toContainText("3 words · Mood 5/5");
  await expect(card).toContainText("Finished the lab");
  await expectAccessible(page);

  await card.click();
  await expect(page).toHaveURL(/\/journal\/.+/);
  await page.reload();
  await expect(text).toHaveValue("Finished the lab");
  await expectAccessible(page);

  await page.getByRole("button", { name: "Delete journal entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByText("No entries yet")).toBeVisible();
});

test("deleting an older entry does not renumber the others", async ({ userPage: page }) => {
  await page.goto("/journal");
  for (const number of [1, 2]) {
    await page.getByRole("button", { name: "New entry" }).first().click();
    await expect(page.getByRole("heading", { level: 1, name: `Entry #${number}` })).toBeVisible();
    await page.getByRole("link", { name: "Back to Journal" }).click();
  }
  await page.getByRole("link", { name: /Entry #1/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #1" })).toBeVisible();
  await page.getByRole("button", { name: "Delete journal entry" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
  await expect(page.getByRole("heading", { name: "1 entry" })).toBeVisible();

  await page.getByRole("button", { name: "New entry" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Entry #3" })).toBeVisible();
});

test("the entry fits a phone", { tag: "@phone" }, async ({ userPage: page }) => {
  await page.goto("/journal");
  await page.getByRole("button", { name: "New entry" }).first().click();
  await expect(page.getByLabel("Text", { exact: true })).toBeVisible();
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
});
