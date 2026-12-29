import type { Mark, TextNode } from "./types";

/**
 * Formatting inside one line: **bold**, *italic*, <u>underline</u>, [text](https://…) and plain
 * web addresses. Whatever else looks like Markdown stays ordinary text.
 *
 * `2*3*4` has to stay as typed, so stars only count at the edge of a word. Inside a word the
 * writer uses <b> and <i>, which Markdown allows too.
 */
const LINK = /\[((?:\\[[\]]|[^[\]])+)\]\(((?:https?:\/\/|mailto:)[^\s()<>]+)\)/y;
const ADDRESS = /https?:\/\/[^\s<>*[\]"]+/y;
const TAG = /<(\/?)([biu])>/y;
const TAG_MARKS = { b: "bold", i: "italic", u: "underline" } as const;
const isWord = (character: string | undefined) => /[\p{L}\p{N}]/u.test(character ?? "");
const isSpace = (character: string | undefined) => /\s/.test(character ?? " ");

const matchAt = (pattern: RegExp, text: string, index: number) => {
  pattern.lastIndex = index;
  return pattern.exec(text);
};
const LINK_LATER = /\[.*\]\((?:https?:\/\/|mailto:)/y;
/** Whether a backslash has a meaning here. Everywhere else it is an ordinary character. */
const isSpecialAt = (text: string, index: number) =>
  text[index] === "*" ||
  matchAt(TAG, text, index) !== null ||
  matchAt(LINK_LATER, text, index) !== null;

function starsAt(text: string, index: number): number {
  let end = index;
  while (text[end] === "*") end++;
  return end - index;
}

/** Where the group of `count` stars that opened before `from` ends, or -1. */
function closingStars(text: string, from: number, count: number): number {
  for (let i = from; i < text.length; i++) {
    if (text[i] === "\\") {
      while (text[i + 1] === "\\") i++;
      // An odd number of backslashes escapes the star.
      const start = text.slice(from, i + 1).search(/\\+$/) + from;
      if ((i + 1 - start) % 2 === 1 && text[i + 1] === "*") i++;
      continue;
    }
    if (text[i] !== "*") continue;
    const stars = starsAt(text, i);
    if (stars === count && !isSpace(text[i - 1]) && !isWord(text[i + count])) return i;
    i += stars - 1;
  }
  return -1;
}

/** The end of an address without the punctuation of the sentence around it. */
function addressEnd(address: string): number {
  let end = address.length;
  while (/[.,;:!?')\\]/.test(address[end - 1])) {
    if (address[end - 1] === ")" && address.slice(0, end).includes("(")) break;
    end--;
  }
  return end;
}

/** Reads one line. O(n) for ordinary text, and O(n²) at worst for a line full of stars. */
export function parseInline(text: string, marks: Mark[] = []): TextNode[] {
  const nodes: TextNode[] = [];
  let plain = "";
  const flush = () => {
    if (plain) nodes.push(textNode(plain, marks));
    plain = "";
  };
  const inside = (inner: string, mark: Mark | Mark[]) => {
    flush();
    nodes.push(...parseInline(inner, marks.concat(mark)));
  };
  const isInLink = marks.some(({ type }) => type === "link");

  for (let i = 0; i < text.length; ) {
    if (text[i] === "\\") {
      let end = i;
      while (text[end] === "\\") end++;
      if (isSpecialAt(text, end)) {
        plain += "\\".repeat(Math.floor((end - i) / 2));
        // After an odd number the next character is ordinary text.
        if ((end - i) % 2 === 1) plain += text[end++];
      } else {
        plain += text.slice(i, end);
      }
      i = end;
      continue;
    }

    if (text[i] === "*") {
      const count = starsAt(text, i);
      const start = i + count;
      const canOpen = count <= 3 && !isWord(text[i - 1]) && !isSpace(text[start]);
      const end = canOpen ? closingStars(text, start, count) : -1;
      if (end !== -1) {
        const found: Mark[] = [];
        if (count >= 2) found.push({ type: "bold" });
        if (count !== 2) found.push({ type: "italic" });
        inside(text.slice(start, end), found);
        i = end + count;
      } else {
        plain += "*".repeat(count);
        i = start;
      }
      continue;
    }

    const tag = matchAt(TAG, text, i);
    if (tag && !tag[1]) {
      const start = i + tag[0].length;
      const end = closingTag(text, start, tag[2]);
      if (end > start) {
        inside(text.slice(start, end), { type: TAG_MARKS[tag[2] as keyof typeof TAG_MARKS] });
        i = end + tag[0].length + 1;
        continue;
      }
    }

    const link = isInLink ? null : matchAt(LINK, text, i);
    if (link) {
      inside(link[1].replace(/\\([[\]])/g, "$1"), { type: "link", attrs: { href: link[2] } });
      i += link[0].length;
      continue;
    }

    const address = isInLink || isWord(text[i - 1]) ? null : matchAt(ADDRESS, text, i);
    if (address) {
      const href = address[0].slice(0, addressEnd(address[0]));
      if (href.length > "https://".length) {
        flush();
        nodes.push(textNode(href, [...marks, { type: "link", attrs: { href } }]));
        i += href.length;
        continue;
      }
    }

    plain += text[i++];
  }
  flush();
  return merge(nodes);
}

function closingTag(text: string, from: number, name: string): number {
  const close = `</${name}>`;
  for (let end = text.indexOf(close, from); end !== -1; end = text.indexOf(close, end + 1)) {
    const backslashes = /\\*$/.exec(text.slice(from, end))![0].length;
    if (backslashes % 2 === 0) return end;
  }
  return -1;
}

const linkTo = (href: string): Mark => ({ type: "link", attrs: { href } });
const ORDER = ["link", "bold", "italic", "underline"];
function textNode(text: string, marks: Mark[]): TextNode {
  // Bold inside bold is still bold.
  const unique = marks
    .filter((mark, i) => marks.findIndex(({ type }) => type === mark.type) === i)
    // The editor's links have more attributes, which are the same for all of them.
    .map((mark) => (mark.type === "link" ? linkTo(mark.attrs.href) : { type: mark.type }));
  unique.sort((a, b) => ORDER.indexOf(a.type) - ORDER.indexOf(b.type));
  return unique.length ? { type: "text", text, marks: unique } : { type: "text", text };
}

const keyOf = (mark: Mark) => (mark.type === "link" ? `link ${mark.attrs.href}` : mark.type);
const keysOf = (node: TextNode) => (node.marks ?? []).map(keyOf).join("\n");

function merge(nodes: TextNode[]): TextNode[] {
  const merged: TextNode[] = [];
  for (const node of nodes) {
    const last = merged.at(-1);
    if (last && keysOf(last) === keysOf(node)) {
      merged[merged.length - 1] = { ...last, text: last.text + node.text };
    } else {
      merged.push(node);
    }
  }
  return merged;
}

/** Selecting a word often takes the space after it along. Nobody sees whether that is bold. */
function withoutEdgeSpaces(nodes: TextNode[]): TextNode[] {
  const parts = nodes.flatMap(({ text, marks = [] }) => {
    const links = marks.filter(({ type }) => type === "link");
    return text
      .split(/(\s+)/)
      .filter(Boolean)
      .map((part) => ({ part, marks, links, isSpace: isSpace(part[0]) }));
  });
  return merge(
    parts.map(({ part, marks, links, isSpace }, i) => {
      if (!isSpace) return textNode(part, marks);
      // A space keeps the formatting that both of its neighbors have.
      const isOnBothSides = (mark: Mark) =>
        [parts[i - 1], parts[i + 1]].every((next) =>
          next?.marks.some((other) => keyOf(other) === keyOf(mark)),
        );
      return textNode(part, marks.filter((mark) => links.includes(mark) || isOnBothSides(mark)));
    }),
  );
}

const STARS = { bold: ["**", "**"], italic: ["*", "*"], underline: ["<u>", "</u>"] };
const TAGS = { bold: ["<b>", "</b>"], italic: ["<i>", "</i>"], underline: ["<u>", "</u>"] };

/** Puts a backslash before everything that would be read as formatting. */
function escapeText(text: string): string {
  let result = "";
  for (let i = 0; i < text.length; ) {
    let end = i;
    while (text[end] === "\\") end++;
    if (isSpecialAt(text, end)) {
      result += "\\".repeat((end - i) * 2 + 1) + text[end];
      i = end + 1;
    } else {
      result += text.slice(i, end + 1);
      i = end + 1;
    }
  }
  return result;
}

const asTyped = (text: string) => text;

function write(
  nodes: TextNode[],
  signs: typeof STARS,
  escape: (text: string) => string,
): string {
  let result = "";
  const open: Mark[] = [];
  const addSign = (sign: string) => {
    // A backslash at the end of the text must not change what the sign means.
    if (escape !== asTyped) result += /\\*$/.exec(result)![0];
    result += sign;
  };
  const signOf = (mark: Mark, side: 0 | 1) => {
    if (mark.type !== "link") return signs[mark.type][side];
    return side === 0 ? "[" : `](${encodeAddress(mark.attrs.href)})`;
  };
  const close = (count: number) => {
    while (open.length > count) addSign(signOf(open.pop()!, 1));
  };

  nodes.forEach(({ text, marks = [] }, i) => {
    const link = marks.find((mark) => mark.type === "link");
    // An address that shows itself needs no brackets.
    const isBare = link?.type === "link" && link.attrs.href === text;
    const wanted = isBare ? marks.filter((mark) => mark !== link) : marks;
    const has = (mark: Mark, list: Mark[] = []) => list.some((m) => keyOf(m) === keyOf(mark));
    const kept = open.findIndex((mark) => !has(mark, wanted));
    close(kept === -1 ? open.length : kept);
    // What lasts longest goes outside, so that fewer signs are needed.
    const lengthOf = (mark: Mark) => {
      const end = nodes.findIndex((node, j) => j > i && !has(mark, node.marks));
      return end === -1 ? nodes.length : end;
    };
    const added = wanted.filter((mark) => !has(mark, open));
    for (const mark of added.sort((a, b) => lengthOf(b) - lengthOf(a))) {
      addSign(signOf(mark, 0));
      open.push(mark);
    }
    const isInLink = open.some(({ type }) => type === "link");
    const written = isBare ? text : escape(text);
    result += isInLink ? written.replace(/[[\]]/g, "\\$&") : written;
  });
  close(0);
  return result;
}

/** Brackets and spaces would end the address too early. */
const encodeAddress = (href: string) =>
  href.replace(/[\s()<>]/g, (character) =>
    `%${character.charCodeAt(0).toString(16).toUpperCase().padStart(2, "0")}`,
  );
const compared = (nodes: TextNode[]) =>
  JSON.stringify(nodes, (key, value) => (key === "href" ? encodeAddress(value) : value));

/**
 * Writes one line. It takes the first form that reads back as the same text, from the nicest to
 * the safest, so what is on the screen is what the student sees after a reload.
 */
export function writeInline(content: TextNode[] = []): string {
  const nodes = withoutEdgeSpaces(content);
  const wanted = compared(nodes);
  for (const [signs, escape] of [
    [STARS, asTyped],
    [STARS, escapeText],
    [TAGS, escapeText],
  ] as const) {
    const result = write(nodes, signs, escape);
    if (compared(parseInline(result)) === wanted) return result;
  }
  // Losing the formatting of one line is better than losing its text.
  return escapeText(nodes.map(({ text }) => text).join(""));
}
