import { expect, test } from "./test";

test("every page has its own title, and a screen reader hears it", async ({
  userPage: page,
  user,
  pool,
}) => {
  await pool.query(
    `INSERT INTO notes (user_id, title, last_edited_at, content_version)
     VALUES ($1, 'Biology', now(), 2), ($1, '', now() - interval '1 day', 2)`,
    [user.id],
  );
  // Next.js announces some pages correctly by itself, and the app then stays silent.
  const heard = () =>
    page.evaluate(
      () =>
        document.querySelector("p[role=status][aria-live=polite]:not(main *)")?.textContent ||
        document.querySelector("next-route-announcer")?.shadowRoot?.textContent,
    );

  await page.goto("/notes");
  await expect(page).toHaveTitle("Notes | Simply Study");
  await page.getByRole("link", { name: /^Biology/ }).click();
  await expect(page).toHaveTitle("Biology | Simply Study");
  await expect.poll(heard).toBe("Biology | Simply Study");
  await page.getByRole("link", { name: "Back to Notes" }).click();
  await expect.poll(heard).toBe("Notes | Simply Study");
  await page.getByRole("link", { name: /^Untitled note/ }).click();
  await expect(page).toHaveTitle("Untitled note | Simply Study");
  await expect.poll(heard).toBe("Untitled note | Simply Study");

  await page.goto("/settings/profile");
  await expect(page).toHaveTitle("Profile settings | Simply Study");
  await page.getByRole("link", { name: "Preferences" }).click();
  await expect(page).toHaveTitle("Preferences | Simply Study");
  await expect.poll(heard).toBe("Preferences | Simply Study");
});

test("a page that names a missing note says so", async ({ userPage: page }) => {
  await page.goto("/notes/00000000-0000-4000-8000-000000000000");
  await expect(page).toHaveTitle(/^Note not found/);
});
