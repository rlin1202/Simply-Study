import type { Page } from "@playwright/test";
import type { Pool } from "pg";

import { expect, expectAccessible, expectNoSidewaysScroll, test } from "./test";

/** Opens a new note with this text. `saved()` waits for what the database then has to hold. */
async function openNote(page: Page, pool: Pool, userId: string, body = "") {
  const { rows } = await pool.query(
    `INSERT INTO notes (user_id, title, body_md, content_version) VALUES ($1, 'Lecture 3', $2, 2) RETURNING id`,
    [userId, body],
  );
  const id: string = rows[0].id;
  await page.goto(`/notes/${id}`);
  const text = page.getByLabel("Text", { exact: true });
  await expect(text).toBeEditable();
  const saved = (markdown: string) =>
    expect
      .poll(async () => (await pool.query(`SELECT body_md FROM notes WHERE id = $1`, [id])).rows[0].body_md)
      .toBe(markdown);
  return { id, text, saved };
}

const tool = (page: Page, name: string) =>
  page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name, exact: true });

test("format a note with the buttons, and find it the same after a reload", async ({
  userPage: page,
  pool,
  user,
}) => {
  const { text, saved } = await openNote(page, pool, user.id);
  const { keyboard } = page;
  await text.click();
  await tool(page, "Heading").click();
  await expect(tool(page, "Heading")).toHaveAttribute("aria-pressed", "true");
  await keyboard.type("Enzymes");
  await keyboard.press("Enter");
  await expect(tool(page, "Heading")).toHaveAttribute("aria-pressed", "false");
  for (const [name, word] of [["Bold", "fast"], ["Italic", "small"], ["Underline", "exam"]]) {
    await tool(page, name).click();
    await keyboard.type(word);
    await expectPressed(page, name);
    await tool(page, name).click();
    await keyboard.type(" ");
  }
  await keyboard.type("end");
  for (const [name, item] of [["Bulleted list", "a"], ["Numbered list", "b"], ["Checklist", "c"]]) {
    await keyboard.press("Enter");
    await tool(page, name).click();
    await keyboard.type(item);
    await expectAccessible(page);
    // A second Enter on an empty item ends the list.
    await keyboard.press("Enter");
    await keyboard.press("Enter");
    await keyboard.type("-");
  }
  await page.getByRole("checkbox", { name: "c" }).check();
  const markdown =
    "# Enzymes\n**fast** *small* <u>exam</u> end\n- a\n-\n1. b\n-\n- [x] c\n-";
  await saved(markdown);

  await page.reload();
  await expect(text.getByRole("heading", { name: "Enzymes" })).toBeVisible();
  await expect(text.getByRole("checkbox", { name: "c" })).toBeChecked();
  await expect(text.locator("strong")).toHaveText("fast");
  await expect(text.getByRole("listitem")).toHaveCount(3);
});

const expectPressed = (page: Page, name: string) =>
  expect(tool(page, name)).toHaveAttribute("aria-pressed", "true");

test("a note from before the buttons keeps every character", async ({ userPage: page, pool, user }) => {
  const before = "Old note\n\n- list\n| a | b |\n<div>x * y</div>\n    code\nsnake_case_name  \n";
  const { text, saved } = await openNote(page, pool, user.id, before);
  await text.press("Control+End");
  // Loading the note is not a step that Undo can take back.
  await page.keyboard.press("Control+z");
  await page.keyboard.type("New line");
  await saved(`${before}New line`);
});

test("nothing moves when the editor takes over", { tag: "@phone" }, async ({ userPage: page, pool, user }) => {
  const { id } = await openNote(
    page,
    pool,
    user.id,
    "# One\n\n## Two\ntext **bold** [link](https://example.org)\n### Three\n1. a\n   - b\n- [ ] c\n  - [x] d\nend\nשלום **עולם**",
  );
  const places = () =>
    page.locator("[data-text-area]").evaluate((area) =>
      [...area.querySelectorAll("p,h2,h3,h4,li,input,strong,a")].map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        return `${element.tagName} ${[x, y, width, height].map(Math.round).join(" ")}`;
      }),
    );
  let load = () => {};
  const scripts = new Promise<void>((resolve) => (load = resolve));
  await page.route("**/*.js*", (route) => scripts.then(() => route.continue()));
  await page.goto(`/notes/${id}`, { waitUntil: "commit" });
  await expect(page.getByText("end", { exact: true })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => {}));
  const before = await places();
  expect(before).toHaveLength(20);
  load();
  await expect(page.getByLabel("Text", { exact: true })).toBeEditable();
  expect(await places()).toEqual(before);
});

test("links go in by hand, and never run a script", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id, "Read this");
  await text.press("End");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await tool(page, "Link").click();
  const address = page.getByLabel("Address");
  await expect(address).toBeFocused();
  await address.fill("javascript:alert(1)");
  await address.press("Enter");
  // The focus is in the field already, so only the message itself can say that something is wrong.
  await expect(page.getByRole("alert").filter({ hasText: "This isn't a web or email address" })).toBeVisible();
  await expect(address).toBeFocused();
  await expectAccessible(page);
  await address.fill("example.org/a");
  await address.press("Enter");
  await saved("Read [this](https://example.org/a)");
  await expect(text).toBeFocused();

  await tool(page, "Link").click();
  await expect(page.getByRole("link", { name: "Open link" })).toHaveAttribute("href", "https://example.org/a");
  await page.getByRole("button", { name: "Remove link" }).click();
  await saved("Read this");

  await paste(page, { "text/html": `<a href="javascript:alert(1)">bad</a> <a href="https://example.org">good</a>` });
  await expect(text.getByRole("link")).toHaveText(["good"]);
});

test("what is typed after a new link stays out of it", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id, "Read this");
  const link = async (address: string) => {
    await tool(page, "Link").click();
    await page.getByLabel("Address").fill(address);
    await page.getByLabel("Address").press("Enter");
    await expect(text).toBeFocused();
  };
  await text.press("End");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await link("https://example.org/a");
  await page.keyboard.type("es, see ");
  await link("https://example.org/b");
  await page.keyboard.type(", page 5");
  await saved("Read [this](https://example.org/a)es, see https://example.org/b, page 5");
});

test("an address with brackets or a star becomes a link", async ({ userPage: page, pool, user }) => {
  const { text } = await openNote(page, pool, user.id, "Slides");
  const link = text.getByRole("link");
  const BRACKETS = "https://a.example/?f[id]=12";
  await text.press("ControlOrMeta+a");
  await paste(page, { "text/plain": BRACKETS });
  await expect(link).toHaveAttribute("href", BRACKETS);
  await expect(link).toHaveText("Slides");

  await text.press("ControlOrMeta+a");
  await page.keyboard.press("Delete");
  await page.keyboard.type("https://a.example/*/b ");
  await expect(link).toHaveAttribute("href", "https://a.example/*/b");

  await text.press("ControlOrMeta+a");
  await paste(page, { "text/plain": "See “https://a.example/x” for more" });
  await expect(link).toHaveAttribute("href", "https://a.example/x");
});

test("pasted text keeps its lines, and Undo takes it back", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id);
  await text.click();
  await paste(page, { "text/plain": "One\n\n\nTwo\n- three" });
  await saved("One\n\n\nTwo\n- three");
  await tool(page, "Undo").click();
  await saved("");
  await tool(page, "Redo").click();
  await saved("One\n\n\nTwo\n- three");
});

test("a numbered list is stored with the numbers it shows", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id);
  await text.click();
  await page.keyboard.type("2026. Year");
  await expect(text.locator("ol")).toHaveAttribute("start", "2026");
  await page.keyboard.press("Enter");
  await page.keyboard.type("Next");
  await saved("2026. Year\n2027. Next");

  // Letters can't be stored, so they stay text, or show as the numbers that are stored.
  await text.press("ControlOrMeta+a");
  await paste(page, { "text/plain": "a. one\nb. two" });
  await saved("a. one\nb. two");
  await text.press("ControlOrMeta+a");
  await paste(page, { "text/html": `<ol type="a" start="-3"><li>one</li></ol>` });
  await expect(text.locator("ol[type]")).toHaveCount(0);
  await saved("0. one");
});

function paste(page: Page, data: Record<string, string>) {
  return page.getByLabel("Text", { exact: true }).evaluate((field, data) => {
    const clipboardData = new DataTransfer();
    for (const [type, value] of Object.entries(data)) clipboardData.setData(type, value);
    field.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  }, data);
}

test("the other version of a conflict shows with its formatting", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id, "Mine");
  await page.route(
    "**/api/notes/**",
    async (route) => {
      await pool.query(
        `UPDATE notes SET body_md = '**Theirs**', content_version = content_version + 1 WHERE user_id = $1`,
        [user.id],
      );
      await route.continue();
    },
    { times: 1 },
  );
  await text.press("End");
  await page.keyboard.type(", changed");
  await page.getByRole("button", { name: "Use the other version" }).click();
  await expect(text.locator("strong")).toHaveText("Theirs");
  await expect(text).toHaveText("Theirs");
  await text.press("Control+End");
  await page.keyboard.type("!");
  await saved("**Theirs!**");
});

test("on a phone the buttons show while someone writes", { tag: "@phone" }, async ({
  userPage: page,
  pool,
  user,
}, { project }) => {
  test.skip(project.name !== "phone");
  await page.setViewportSize({ width: 320, height: 640 });
  const { text, saved } = await openNote(page, pool, user.id, "Read chapter 4");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(toolbar).toBeHidden();
  await text.tap();
  await expect(toolbar).toBeInViewport({ ratio: 1 });
  await expectNoSidewaysScroll(page);
  await expectAccessible(page);
  // A real tap would hit whatever lies on top, so the navigation is not in the way.
  await tool(page, "Checklist").tap();
  await expect(text).toBeFocused();
  await saved("- [ ] Read chapter 4");
  for (const button of await toolbar.getByRole("button").all()) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  await page.getByLabel("Title", { exact: true }).tap();
  await expect(toolbar).toBeHidden();
  await expect(page.getByRole("navigation", { name: "Main" })).toBeInViewport();
});

test("the note beside the timer has the buttons too", async ({ userPage: page, pool, user }) => {
  const { saved } = await openNote(page, pool, user.id, "Buckets");
  await page.goto("/focus");
  await page.getByLabel("Note (optional)").click();
  await page.getByRole("option", { name: "Lecture 3" }).click();
  await page.getByRole("button", { name: "Start focusing" }).click();
  await page.getByLabel("Text", { exact: true }).press("Control+a");
  await tool(page, "Bold").click();
  await saved("**Buckets**");
});

test("the keyboard reaches every button with one Tab stop", async ({ userPage: page, pool, user }) => {
  const { text } = await openNote(page, pool, user.id, "Word");
  await tool(page, "Heading").focus();
  await page.keyboard.press("ArrowRight");
  // The focus moves a moment after the key, so the next key has to wait for it.
  await expect(tool(page, "Small heading")).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(tool(page, "Bold")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Title", { exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(text).toBeFocused();
});

const SIGNS = "2 * 3 * 4 = 24, 5 ** 2 ** 3, __init__ and _ blank _";

test("signs that aren't formatting stay as typed", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id);
  await text.click();
  await page.keyboard.type(SIGNS);
  await saved(SIGNS);
  for (const type of ["text/plain", "text/html"]) {
    await text.press("ControlOrMeta+a");
    await paste(page, { [type]: `${type}: ${SIGNS}` });
    await saved(`${type}: ${SIGNS}`);
  }
  // Stars that touch the text still work.
  await text.press("ControlOrMeta+a");
  await page.keyboard.type("**big day** and *a*");
  await expect(text.locator("strong")).toHaveText("big day");
  await expect(text.locator("em")).toHaveText("a");
  await saved("**big day** and *a*");
});

test("lines and tables from a web page don't run together", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id);
  await text.click();
  await paste(page, {
    "text/html":
      "<p>Dear <b>class,<br>the exam</b> is on Friday.<br><br>Bring a calculator.<br></p>" +
      "<table><tr><th>Term</th><th>Meaning</th></tr><tr><td>Osmosis</td><td><p>water moves</p></td></tr></table>",
  });
  await saved(
    "Dear **class,**\n**the exam** is on Friday.\n\nBring a calculator.\nTerm | Meaning\nOsmosis | water moves",
  );
});

test("passing through a list with Tab leaves it as it was", async ({ userPage: page, pool, user }) => {
  const list = "1. one\n2. two";
  const { text, saved } = await openNote(page, pool, user.id, list);
  const { keyboard } = page;
  const title = page.getByLabel("Title", { exact: true });
  for (const key of ["Tab", "Shift+Tab"]) {
    await title.focus();
    await keyboard.press("Tab");
    await expect(text).toBeFocused();
    await keyboard.press(key);
    await expect(text).not.toBeFocused();
    await expect(text.locator("ol > li")).toHaveCount(2);
    await expect(text.locator("ol ol")).toHaveCount(0);
  }

  // While writing, Tab indents. Escape lets it leave again.
  await text.press("Control+End");
  await keyboard.type("!");
  await keyboard.press("Tab");
  await saved("1. one\n   1. two!");
  await keyboard.press("Escape");
  await keyboard.press("Shift+Tab");
  await expect(title).toBeFocused();
  await saved("1. one\n   1. two!");
});

test("the keyboard reaches the buttons in a small window", async ({ userPage: page, pool, user }) => {
  // The same as a laptop at 200% zoom.
  await page.setViewportSize({ width: 640, height: 400 });
  const { text } = await openNote(page, pool, user.id, "Word");
  await text.press("End");
  await page.keyboard.press("Shift+Tab");
  await expect(tool(page, "Heading")).toBeFocused();
  await expect(tool(page, "Link")).toBeInViewport();
  await page.keyboard.press("End");
  await expect(tool(page, "Undo")).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(tool(page, "Link")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByLabel("Address")).toBeFocused();
});

test("a checkbox is read once and keeps the keyboard focus", async ({ userPage: page, pool, user }) => {
  const { text, saved } = await openNote(page, pool, user.id, "- [ ] milk\n- [ ] eggs");
  await expect(text.getByRole("listitem").first()).toMatchAriaSnapshot(`
    - listitem:
      - checkbox "milk"
      - paragraph: milk
  `);
  await expect(text.locator("label > span").first()).toBeHidden();
  const milk = text.getByRole("checkbox", { name: "milk" });
  await milk.focus();
  await page.keyboard.press("Space");
  await saved("- [x] milk\n- [ ] eggs");
  // Tiptap takes the focus in the next frame.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  await expect(milk).toBeFocused();
});

test("beside the timer the cursor never hides behind the bars", async ({ userPage: page, pool, user }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  const lines = Array.from({ length: 80 }, (_, i) => `Line ${i + 1}`).join("\n");
  await openNote(page, pool, user.id, lines);
  await page.goto("/focus");
  await page.getByLabel("Note (optional)").click();
  await page.getByRole("option", { name: "Lecture 3" }).click();
  await page.getByRole("button", { name: "Start focusing" }).click();
  const line = page.getByText("Line 40", { exact: true });
  await line.click();
  // Brings the line to 200px from the top, where the timer covers it.
  await line.evaluate((element) => scrollBy(0, element.getBoundingClientRect().top - 200));
  await page.keyboard.type("!");
  const isInSight = () =>
    page.evaluate(() => {
      const { x, y, height } = getSelection()!.getRangeAt(0).getBoundingClientRect();
      return document.elementFromPoint(x, y + height / 2)?.closest(".ProseMirror") !== null;
    });
  await expect.poll(isInSight).toBe(true);
});
