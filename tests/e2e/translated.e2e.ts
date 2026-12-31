import type { Page } from "@playwright/test";

import { expect, test } from "./test";

/**
 * Translates the page the way Chrome does, now and whenever its text changes. It runs apart from the
 * page's code, as the real one does, so it doesn't go through the functions that the app wraps.
 */
async function translate(page: Page) {
  const client = await page.context().newCDPSession(page);
  const { frameTree } = await client.send("Page.getFrameTree");
  const { executionContextId } = await client.send("Page.createIsolatedWorld", {
    frameId: frameTree.frame.id,
  });
  const run = () => {
    const translateAll = () => {
      document.body.normalize();
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      const texts: Text[] = [];
      while (walker.nextNode()) texts.push(walker.currentNode as Text);
      for (const text of texts) {
        const skipped = "font, script, style, textarea, [contenteditable], [translate=no]";
        if (!text.data.trim() || text.parentElement?.closest(skipped)) continue;
        const [outer, inner] = [document.createElement("font"), document.createElement("font")];
        inner.append(`«${text.data}»`);
        outer.append(inner);
        text.replaceWith(outer);
      }
    };
    translateAll();
    new MutationObserver(() => setTimeout(translateAll, 50)).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
  };
  const { exceptionDetails } = await client.send("Runtime.evaluate", {
    expression: `(${run})()`,
    contextId: executionContextId,
  });
  expect(exceptionDetails).toBeUndefined();
  // React starts anew if the translator was faster, and a press before that is lost.
  await page.waitForFunction(() => {
    const buttons = [...document.querySelectorAll("main button")];
    const isReacts = (node: Element) => Object.keys(node).some((key) => key.startsWith("__reactProps$"));
    return buttons.length > 0 && buttons.every(isReacts);
  });
}

const problems = (page: Page) => page.getByRole("button", { name: "Try again" });

test("a note saves what is typed on a translated page", async ({ userPage: page, user, pool }) => {
  await page.goto("/notes");
  await page.getByRole("button", { name: "New note" }).first().click();
  const text = page.getByRole("textbox", { name: "Text" });
  await expect(text).toBeVisible();
  await translate(page);
  await expect(page.getByRole("link", { name: "«Notes»" }).first()).toBeVisible();

  await text.click();
  await page.keyboard.type("Ribosomes make proteins. ", { delay: 20 });
  await expect(page.getByText("«Saved»", { exact: true }).first()).toBeVisible();
  await page.keyboard.type("DNA stays inside.", { delay: 20 });

  await expect(async () => {
    const { rows } = await pool.query("SELECT body_md FROM notes WHERE user_id = $1", [user.id]);
    expect(rows).toEqual([{ body_md: "Ribosomes make proteins. DNA stays inside." }]);
  }).toPass();
  await expect(problems(page)).toHaveCount(0);
});

test("a focus session runs on a translated page", async ({ userPage: page }) => {
  await page.goto("/focus");
  await translate(page);
  await page.getByRole("button", { name: "«Start focusing»" }).click();
  await page.getByRole("button", { name: "«Pause»" }).click();
  await page.getByRole("button", { name: "«Resume»" }).click();
  await expect(page.getByRole("button", { name: "«Pause»" })).toBeVisible();
  const timer = page.getByRole("timer");
  const before = await timer.innerText();
  await expect(timer).not.toHaveText(before);
  await expect(problems(page)).toHaveCount(0);
});

test("a task is added and moved on a translated page", async ({ userPage: page }) => {
  await page.goto("/tasks");
  await translate(page);
  await page.getByRole("button", { name: "«New task»" }).first().click();
  const form = page.getByRole("dialog");
  await form.getByLabel("Title").fill("Essay");
  await form.locator("[type=submit]").click();
  await expect(form).toHaveCount(0);
  await page.getByRole("button", { name: "Actions for Essay" }).click();
  await page.getByRole("menuitem", { name: "Move to Complete" }).click();
  await expect(page.getByText("«Essay moved to Complete, 1 of 1»")).toBeVisible();
  await expect(problems(page)).toHaveCount(0);
});
