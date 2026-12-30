import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { renderEmail, type Message } from "@/lib/email/render";

const MESSAGE: Message = {
  subject: "Hello",
  scene: "morning",
  heading: "Hello there",
  paragraphs: ["First.", "Second."],
  buttons: [
    { label: "Open", url: "https://study.example/a?x=1&y=2" },
    { label: "Close", url: "https://study.example/b" },
  ],
  showsLink: true,
  ending: "The end.",
};
const render = (changes: Partial<Message> = {}) =>
  renderEmail({ ...MESSAGE, ...changes }, "https://study.example");

describe("renderEmail", () => {
  it("says the same in both versions", () => {
    const { text, html } = render();
    for (const part of ["First.", "Second.", "Open", "Close", "The end."]) {
      expect(text).toContain(part);
      expect(html).toContain(part);
    }
    expect(text).toContain("https://study.example/a?x=1&y=2");
    expect(html).toContain('href="https://study.example/a?x=1&amp;y=2"');
  });

  it("escapes everything that comes from outside", () => {
    const typed = `<img src="x" onerror='y'>`;
    const { html } = render({
      subject: typed,
      heading: typed,
      paragraphs: [typed],
      lists: [{ title: typed, items: [typed] }],
      unsubscribe: { label: typed, url: `https://study.example/"><script>` },
      buttons: [{ label: typed, url: `https://study.example/"><script>` }],
      ending: typed,
    });
    expect(html).not.toContain('src="x"');
    expect(html).not.toContain("<script>");
  });

  it.each(["morning", "afternoon", "evening", "dusk"] as const)(
    "loads the %s picture from the app, where it exists",
    (scene) => {
      expect(render({ scene }).html).toContain(`src="https://study.example/email/${scene}.png"`);
      expect(existsSync(`public/email/${scene}.png`)).toBe(true);
      expect(existsSync("app/icon.png")).toBe(true);
    },
  );
});
