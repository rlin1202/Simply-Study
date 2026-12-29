/**
 * Pages and emails separate lines with <br> and put text into tables. The editor knows neither, so
 * without this "Dear class,<br>the exam" would become "Dear class,the exam".
 *
 * Each <br> starts a new paragraph, and each row of a table becomes one line: "Term | Meaning".
 * O(n) for a page without tables inside tables.
 */
export function readPastedHtml(html: string): string {
  if (!/<(br|table)\b/i.test(html)) return html;
  // Scripts don't run and images don't load in a document that is not on the page.
  const { body } = new DOMParser().parseFromString(html, "text/html");
  // From the inside out, so a table in a cell is already lines when its row is read.
  for (const table of [...body.querySelectorAll("table")].reverse()) flattenTable(table);
  splitLines(body);
  return body.innerHTML;
}

/** Everything that starts on a line of its own, as far as the clipboard is concerned. */
const BLOCKS = "p,div,li,ul,ol,dl,dt,dd,h1,h2,h3,h4,h5,h6,blockquote,section,article,main,header,footer,aside,nav,figure,figcaption,address,pre,hr";
const TEXT_BLOCKS = "p,li,h1,h2,h3,h4,h5,h6,pre";

function flattenTable(table: HTMLTableElement) {
  const lines = document.createElement("div");
  if (table.caption) lines.append(asBlock("p", table.caption));
  for (const row of table.rows) {
    const cells = [...row.cells];
    if (cells.length > 1 && cells.every(isOneLine)) {
      const line = document.createElement("p");
      cells.forEach((cell, i) => {
        if (i > 0) line.append(" | ");
        cell.querySelectorAll("br").forEach((br) => br.remove());
        // A cell often has a paragraph around its text, which would end the line.
        line.append(...(cell.querySelector(BLOCKS) ?? cell).childNodes);
      });
      lines.append(line);
    } else {
      // Emails use tables for their layout. Their cells hold whole texts, which stay apart.
      lines.append(...cells.map((cell) => asBlock("div", cell)));
    }
  }
  table.replaceWith(lines);
}

function asBlock(tag: string, { childNodes }: Element): HTMLElement {
  const block = document.createElement(tag);
  block.append(...childNodes);
  return block;
}

/** Whether a cell only has one line of text, which can have one block around it. */
function isOneLine(cell: HTMLTableCellElement): boolean {
  const blocks = cell.querySelectorAll(BLOCKS);
  const isWrapped = blocks.length === 1 && blocks[0].textContent.trim() === cell.textContent.trim();
  if (blocks.length > 0 && !isWrapped) return false;
  return [...cell.querySelectorAll("br")].every((br) => isAtEnd(br, cell));
}

/** Browsers don't show an empty line for a <br> at the end of a block. */
function isAtEnd(br: Element, block: Element): boolean {
  for (let node: Node = br; node !== block; node = node.parentNode!) {
    for (let next = node.nextSibling; next; next = next.nextSibling) if (!isBlank(next)) return false;
  }
  return true;
}

/** Stops at the first text, so it stays quick for a long one. */
function isBlank(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return !node.nodeValue?.trim();
  for (let child = node.firstChild; child; child = child.nextSibling) if (!isBlank(child)) return false;
  return true;
}

/** Takes what follows `br` out of `block`, with the same elements around it. */
function cutAfter(br: Element, block: Element): Element {
  let rest: Element | null = null;
  for (let node = br; node !== block; node = node.parentElement!) {
    const copy = node.parentElement!.cloneNode() as Element;
    if (rest) copy.append(rest);
    while (node.nextSibling) copy.append(node.nextSibling);
    rest = copy;
  }
  return rest!;
}

function splitLines(body: HTMLElement) {
  // A split needs an element around the text.
  body.replaceChildren(asBlock("div", body));
  const seen = new Set<Element>();
  // From the last to the first, so each split only moves one line and not the rest of the text.
  for (const br of [...body.querySelectorAll("br")].reverse()) {
    const block = br.parentElement!.closest(BLOCKS)!;
    const parts = [block];
    if (seen.has(block) || !isAtEnd(br, block)) {
      const next = cutAfter(br, block);
      block.after(next);
      parts.push(next);
    }
    seen.add(block);
    br.remove();
    for (const part of parts) {
      // Only these keep an empty line.
      if (!part.matches(TEXT_BLOCKS) && isBlank(part)) part.append(document.createElement("p"));
    }
  }
}
