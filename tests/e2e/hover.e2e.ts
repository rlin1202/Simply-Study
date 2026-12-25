import { expectAccessible, test } from "./test";

for (const colorScheme of ["light", "dark"] as const) {
  test(`buttons stay readable under the mouse in the ${colorScheme} theme`, async ({
    userPage: page,
  }) => {
    await page.emulateMedia({ colorScheme });
    await page.goto("/tasks");
    const newTask = page.getByRole("button", { name: "New task" });
    await newTask.hover();
    await expectAccessible(page);

    await newTask.click();
    await page.getByLabel("Title", { exact: true }).fill("Essay");
    await page.getByRole("button", { name: "Add task" }).click();
    await page.getByRole("button", { name: "Actions for Essay" }).click();
    await page.getByRole("menuitem", { name: "Delete" }).click();
    const confirm = page.getByRole("alertdialog").getByRole("button", { name: "Delete" });
    await confirm.hover();
    await expectAccessible(page);
  });
}
