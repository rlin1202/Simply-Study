import type { Page } from "@playwright/test";

import { expect, test } from "./test";

const newTask = (page: Page) => page.getByRole("button", { name: "New task" });
const menu = (page: Page) => page.getByRole("button", { name: "Actions for Essay" });

async function addTask(page: Page, title: string) {
  await newTask(page).press("Enter");
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 3, name: title })).toBeVisible();
}

async function openFromMenu(page: Page, item: string) {
  await menu(page).press("Enter");
  await page.getByRole("menuitem", { name: item }).press("Enter");
  await expect(page.getByRole(item === "Delete" ? "alertdialog" : "dialog")).toBeVisible();
}

test("closing a dialog returns to the button that opened it", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await newTask(page).press("Enter");
  await page.keyboard.press("Escape");
  await expect(newTask(page)).toBeFocused();

  await addTask(page, "Essay");
  await expect(newTask(page)).toBeFocused();

  await openFromMenu(page, "Edit");
  await expect(page.getByLabel("Title", { exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeFocused();

  await openFromMenu(page, "Edit");
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  await page.keyboard.press("Escape");
  await page.getByRole("alertdialog").getByRole("button", { name: "Discard" }).press("Enter");
  await expect(menu(page)).toBeFocused();

  await openFromMenu(page, "Delete");
  await page.keyboard.press("Escape");
  await expect(menu(page)).toBeFocused();

  await openFromMenu(page, "Edit");
  await page.getByLabel("Title", { exact: true }).fill("Changed");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Keep editing" }).press("Enter");
  await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
});

test("focus moves to a nearby control when its card is gone", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await addTask(page, "Essay");
  await openFromMenu(page, "Delete");
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).press("Enter");
  await expect(page.getByText("Task deleted")).toBeVisible();
  await expect(newTask(page)).toBeFocused();

  for (const title of ["Essay", "Lab report"]) await addTask(page, title);
  await menu(page).press("Enter");
  await page.getByRole("menuitem", { name: "Archive" }).press("Enter");
  await expect(page.getByText("Task archived")).toBeVisible();
  await expect(newTask(page)).toBeFocused();

  await page.goto("/tasks/archived");
  await page.getByRole("button", { name: "Delete Essay" }).press("Enter");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Delete Essay" })).toBeFocused();
  await page.getByRole("button", { name: "Restore Essay" }).press("Enter");
  await expect(page.getByRole("heading", { name: "No archived tasks" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Back to tasks" })).toBeFocused();
});
