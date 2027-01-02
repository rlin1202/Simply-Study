import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

/**
 * Radix names a menu after the id that it gives its button. A button with an id of its own replaces
 * that one, and then the menu needs the same id. Neither axe nor the types notice.
 */
const MENU = /<DropdownMenuTrigger\b[^]*?<\/DropdownMenuTrigger>\s*<DropdownMenuContent\b[^]*?<\/DropdownMenuContent>/g;

it("every menu whose button has its own id is named after it", () => {
  const files = ["app", "components"].flatMap((folder) =>
    readdirSync(folder, { recursive: true, encoding: "utf8" }).map((file) => `${folder}/${file}`),
  );
  const menus = files
    .filter((file) => file.endsWith(".tsx"))
    .flatMap((file) => (readFileSync(file, "utf8").match(MENU) ?? []).map((code) => ({ file, code })));
  expect(menus.length).toBeGreaterThan(5);
  const nameless = menus.filter(({ code }) => {
    const id = /\sid=(\{.+?\}|".+?")\s*(?=[\w>])/.exec(code.split("</DropdownMenuTrigger>")[0])?.[1];
    return id && !code.includes(`aria-labelledby=${id}`);
  });
  expect(nameless.map(({ file }) => file)).toEqual([]);
});
