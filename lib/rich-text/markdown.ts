import { parseInline, writeInline } from "./inline";
import type { Block, Doc, List, ListItem, Paragraph, TextNode } from "./types";

/**
 * Notes and journal entries are stored as Markdown. This reads and writes the part of it that the
 * editor has buttons for: three levels of headings, bulleted, numbered and check lists, and what
 * inline.ts handles.
 *
 * One line of text is one paragraph, as in the plain text box that the editor replaced. Anything
 * else, such as a table or code, stays as typed. A general Markdown library would drop what its
 * editor can't show, and join lines.
 */
const LIST_LINE = /^([ \t]*)(?:[-*+] (?:\[([ xX])\] )?|(0|[1-9]\d{0,8})\. )([^]*)$/;
const HEADING_LINE = /^(#{1,3}) ([^]*)$/;
/** A line that only looks like a list or a heading starts with a backslash. */
const ESCAPED_LINE = /^\\+[ \t]*(?:[-*+] |(?:0|[1-9]\d{0,8})\. |#{1,3} )/;
/** A bullet whose text only looks like a checkbox has a backslash before it. */
const CHECK_TEXT = /^\\*\[[ xX]\] /;

/** The number a list can start with, so that each of its items has a number that can be read. */
export const listStart = (start: number, length = 1) =>
  Number.isInteger(start) ? Math.max(0, Math.min(start, 1_000_000_000 - length)) : 1;

const contentOf = (text: string): { content?: TextNode[] } => {
  const content = parseInline(text);
  return content.length ? { content } : {};
};
const paragraph = (text: string): Paragraph => ({ type: "paragraph", ...contentOf(text) });
const widthOf = (indent: string) => indent.replaceAll("\t", "    ").length;

/** O(n) in the length of the text. */
export function parseMarkdown(markdown: string): Doc {
  const blocks: Block[] = [];
  /** The list that the previous line was in, and the lists around it, outermost first. */
  let open: { indent: number; list: List; item: ListItem; number: number }[] = [];

  for (const line of markdown.replace(/\r\n?/g, "\n").split("\n")) {
    const match = LIST_LINE.exec(line);
    // An indented line only belongs to a list if there is one above it.
    if (match && (match[1] === "" || open.length > 0)) {
      const [, space, check, digits, text] = match;
      const indent = widthOf(space);
      const number = Number(digits ?? 0);
      const item: ListItem =
        check === undefined
          ? {
              type: "listItem",
              content: [paragraph(!digits && CHECK_TEXT.test(text) ? text.slice(1) : text)],
            }
          : { type: "taskItem", attrs: { checked: check !== " " }, content: [paragraph(text)] };
      const type = digits ? "orderedList" : check === undefined ? "bulletList" : "taskList";

      open = open.filter((level) => level.indent <= indent);
      const last = open.at(-1);
      if (last?.indent === indent) {
        // "1. 1. 1." stays as typed: only the next number continues a list.
        if (last.list.type === type && (!digits || number === last.number + 1)) {
          last.list.content.push(item);
          open[open.length - 1] = { ...last, item, number };
          continue;
        }
        open.pop();
      }
      const list: List =
        type === "orderedList"
          ? { type, attrs: { start: number }, content: [item] }
          : { type, content: [item] };
      const parent = open.at(-1);
      if (parent) parent.item.content.push(list);
      else blocks.push(list);
      open.push({ indent, list, item, number });
      continue;
    }

    open = [];
    const heading = HEADING_LINE.exec(line);
    if (heading) {
      const attrs = { level: heading[1].length };
      blocks.push({ type: "heading", attrs, ...contentOf(heading[2]) });
    } else {
      blocks.push(paragraph(ESCAPED_LINE.test(line) ? line.slice(1) : line));
    }
  }
  return { type: "doc", content: blocks };
}

/** Pasted text can hold line breaks, which would end a heading or a list item. */
const oneLine = (content: TextNode[] | undefined) =>
  writeInline(content?.map((node) => ({ ...node, text: node.text.replace(/\s*[\r\n]\s*/g, " ") })));

function writeList(list: List, indent: string): string[] {
  const start = list.type === "orderedList" ? listStart(list.attrs.start, list.content.length) : 0;
  return list.content.flatMap((item, i) => {
    const sign = list.type === "orderedList" ? `${start + i}. ` : "- ";
    const check = item.type === "taskItem" ? `[${item.attrs.checked ? "x" : " "}] ` : "";
    const [first, ...lists] = item.content;
    const text = oneLine(first.content);
    const escape = list.type === "bulletList" && CHECK_TEXT.test(text) ? "\\" : "";
    return [
      indent + sign + check + escape + text,
      ...lists.flatMap((inner) => writeList(inner, indent + " ".repeat(sign.length))),
    ];
  });
}

/** The lines of one block. Only `isAfterList` depends on what is around it. */
export function writeBlock(block: Block, isAfterList: boolean): string {
  if (block.type === "heading") {
    return `${"#".repeat(block.attrs.level)} ${oneLine(block.content)}`;
  }
  if (block.type !== "paragraph") return writeList(block, "").join("\n");
  // Pasted code has its line breaks inside one paragraph.
  return splitLines(block.content)
    .map((line, i) => {
      const text = writeInline(line);
      const list = LIST_LINE.exec(text);
      const isMisread =
        (list && (list[1] === "" || (isAfterList && i === 0))) ||
        HEADING_LINE.test(text) ||
        ESCAPED_LINE.test(text);
      return isMisread ? `\\${text}` : text;
    })
    .join("\n");
}

function splitLines(content: TextNode[] = []): TextNode[][] {
  const lines: TextNode[][] = [[]];
  for (const node of content) {
    node.text.split(/\r\n?|\n/).forEach((text, i) => {
      if (i > 0) lines.push([]);
      if (text) lines.at(-1)!.push({ ...node, text });
    });
  }
  return lines;
}

export const isList = (type: string) =>
  type === "bulletList" || type === "orderedList" || type === "taskList";

export function writeMarkdown(doc: Doc): string {
  return doc.content
    .map((block, i) => writeBlock(block, i > 0 && isList(doc.content[i - 1].type)))
    .join("\n");
}

/** The text without its formatting, one line per paragraph, for word counts and excerpts. */
export function plainText(markdown: string): string {
  const lines: string[] = [];
  const add = (content: TextNode[] = []) => lines.push(content.map(({ text }) => text).join(""));
  const addList = (list: List) => {
    for (const { content: [first, ...lists] } of list.content) {
      add(first.content);
      lists.forEach(addList);
    }
  };
  for (const block of parseMarkdown(markdown).content) {
    if (block.type === "paragraph" || block.type === "heading") add(block.content);
    else addList(block);
  }
  return lines.join("\n");
}
