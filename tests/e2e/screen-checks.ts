import type { Page } from "@playwright/test";

/**
 * Text that runs out of its box or is shortened, and words that break in the middle. Only what
 * the student wrote (`written`) may end in "…". O(elements), with one layout for the whole page.
 */
export function cutOffText(page: Page, written: string[]): Promise<string[]> {
  return page.evaluate((written) => {
    const problems = new Set<string>();
    const isShown = (element: Element) => {
      const { width, height } = element.getBoundingClientRect();
      return width > 1 && height > 1 && element.checkVisibility({ visibilityProperty: true });
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const node = walker.currentNode as Text;
      const parent = node.parentElement!;
      const text = node.data.trim();
      if (!text || !isShown(parent) || parent.closest("script,style,textarea,.sr-only")) continue;

      const range = document.createRange();
      range.selectNodeContents(node);
      const { left, right } = range.getBoundingClientRect();
      for (let box: Element | null = parent; box && box !== document.body; box = box.parentElement) {
        const style = getComputedStyle(box);
        if (style.display === "inline" || style.display === "contents") continue;
        const area = box.getBoundingClientRect();
        const isOut = right > area.right + 1 || left < area.left - 1;
        const mayShorten = written.some((title) => title.includes(text));
        if (isOut && !(style.textOverflow === "ellipsis" && mayShorten)) {
          problems.add(`"${text.slice(0, 40)}" is cut off`);
        }
        break;
      }

      // There the browser splits words by syllable, with a hyphen, and only if it has the dictionary.
      if (getComputedStyle(parent).hyphens === "auto") continue;
      for (const { 0: word, index } of node.data.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
        range.setStart(node, index);
        range.setEnd(node, index + word.length);
        const lines = new Set([...range.getClientRects()].map(({ top }) => Math.round(top)));
        if (lines.size > 1) problems.add(`"${word}" is broken over two lines`);
      }
    }
    return [...problems];
  }, written);
}

/**
 * Lists, menus and dialogs lie over the page, so one that is too wide makes nothing scroll. Closer
 * than 8px to the edge also counts, because it looks cut off. One that fills the whole window, like
 * the view of a task on a phone, is meant to. None of them may scroll sideways.
 */
export function outsideWindow(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const layers = [...document.querySelectorAll("[role=listbox], [role=menu], [role=dialog]")].filter(
      (element) => element.checkVisibility(),
    );
    const tooClose = layers
      .map((element) => ({ role: element.role, box: element.getBoundingClientRect() }))
      .filter(
        ({ box }) =>
          box.left !== 0 || box.top !== 0 || box.right !== innerWidth || box.bottom !== innerHeight,
      )
      .filter(({ box }) => box.left < 7 || box.right > document.documentElement.clientWidth - 7)
      .map(({ role, box }) => `a ${role} is ${Math.round(box.width)}px wide and too close to the edge of the window`);
    const tooWide = layers
      .filter((element) => element.scrollWidth > element.clientWidth)
      .map(({ role, scrollWidth, clientWidth }) => `a ${role} of ${clientWidth}px has ${scrollWidth}px of content and scrolls sideways`);
    return [...tooClose, ...tooWide];
  });
}

/** Labels and descriptions that point to an id that isn't there. No axe rule reports them all. */
export function missingIds(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ["aria-labelledby", "aria-describedby"].flatMap((attribute) =>
      [...document.querySelectorAll(`[${attribute}]`)].flatMap((element) =>
        element
          .getAttribute(attribute)!
          .split(/\s+/)
          .filter((id) => id && !document.getElementById(id))
          .map((id) => `${attribute} points to "${id}", which isn't there`),
      ),
    ),
  );
}

/** Tabs through the page and back, and reports what has the focus while something covers it. */
export async function coveredFocus(page: Page): Promise<string[]> {
  const problems = new Set<string>();
  for (const key of ["Tab", "Shift+Tab"]) {
    // More than any screen has. The walk ends when the focus leaves the page.
    for (let step = 0; step < 80; step++) {
      await page.keyboard.press(key);
      const result = await page.evaluate(() => {
        const element = document.activeElement;
        if (!element || element === document.body) return "end";
        // Only the part in the window: a long text field may well end below it.
        const box = element.getBoundingClientRect();
        const [x, y] = [Math.max(box.x, 0), Math.max(box.y, 0)];
        const width = Math.min(box.right, innerWidth) - x;
        const height = Math.min(box.bottom, innerHeight) - y;
        // One point that isn't covered is enough: WCAG 2.4.11 asks for part of the control.
        const isInWindow = width > 0 && height > 0;
        for (const right of isInWindow ? [0.1, 0.5, 0.9] : []) {
          for (const down of [0.1, 0.5, 0.9]) {
            const top = document.elementFromPoint(x + width * right, y + height * down);
            if (top && (element.contains(top) || top.contains(element))) return null;
          }
        }
        const name = element.getAttribute("aria-label") ?? element.textContent ?? "";
        return `"${name.trim().slice(0, 40)}" (${element.tagName}) has the focus but is covered at ${Math.round(box.x)},${Math.round(box.y)}`;
      });
      if (result === "end") break;
      if (result) problems.add(`${key}: ${result}`);
    }
  }
  return [...problems];
}
