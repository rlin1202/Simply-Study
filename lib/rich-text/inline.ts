import type { Mark, TextNode } from "./types";

/**
 * Formatting inside one line: **bold**, *italic*, <u>underline</u>, [text](https://…) and plain
 * web addresses. Whatever else looks like Markdown stays ordinary text.
 *
 * `2*3*4` has to stay as typed, so stars only count at the edge of a word. Inside a word the
 * writer uses <b> and <i>, which Markdown allows too. A backslash before a sign, or before a web
 * address that must not become a link, makes it ordinary text.
 *
 * The server reads every text that is saved. So both directions take O(n) for any text: what a sign
 * needs to know about the rest of the line is worked out once, in `outline`.
 */
const LINK_TARGET = /\]\(((?:https?:\/\/|mailto:)[^\s()<>]+)\)/iy;
// Japanese, Chinese, Arabic and Hindi signs end an address too, because often no space follows it.
const NEXT_SENTENCE = /[。、，！？；：）」』】》،؛؟।]/;
const ADDRESS = /https?:\/\/[^\s<>*[\]"。、，！？；：）」』】》،؛؟।]+/iy;
const TAG = /<(\/?)([biu])>/y;
const TAG_MARKS = { b: "bold", i: "italic", u: "underline" } as const;
const isWord = (character: string | undefined) => /[\p{L}\p{N}]/u.test(character ?? "");
const isSpace = (character: string | undefined) => /\s/.test(character ?? " ");

const matchAt = (pattern: RegExp, text: string, index: number) => {
  pattern.lastIndex = index;
  return pattern.exec(text);
};
// Also with backslashes before the address, so that escaping it doesn't change what "[" means.
const LINK_START = /\]\(\\*(?:https?:\/\/|mailto:)/gi;
const ADDRESS_START = /https?:\/\/[^\s<>*[\]"]/iy;
/** Whether an address right after this character is part of a word. Not in scripts without spaces. */
const joinsAddress = (character: string | undefined) =>
  isWord(character) && !/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}ー]/u.test(character ?? "");

/** Where the last link in the text could end. A bracket after it is never the start of one. */
const lastLinkIn = (text: string) =>
  text.includes("](") ? ([...text.matchAll(LINK_START)].at(-1)?.index ?? -1) : -1;

/** Whether a backslash has a meaning here. Everywhere else it is an ordinary character. */
const isSpecialAt = (text: string, index: number, lastLink: number) =>
  text[index] === "*" ||
  (text[index] === "[" && index < lastLink) ||
  matchAt(TAG, text, index) !== null ||
  matchAt(ADDRESS_START, text, index) !== null;

function starsAt(text: string, index: number): number {
  let end = index;
  while (text[end] === "*") end++;
  return end - index;
}

/** The next place of everything that can end formatting, for each place in the text. */
function outline(text: string) {
  // One entry for each kind of sign: its places, from the last to the first.
  const places: Record<string, number[]> = { "*": [], "**": [], "***": [], b: [], i: [], u: [], "[": [] };
  let backslashes = 0;
  for (let i = 0; i < text.length; i++) {
    const character = text[i];
    if (character === "\\") {
      backslashes++;
      continue;
    }
    // An odd number of backslashes escapes a sign.
    const isEscaped = backslashes % 2 === 1;
    if (character === "*") {
      const start = isEscaped ? i + 1 : i;
      const count = starsAt(text, start);
      if (count >= 1 && count <= 3 && !isSpace(text[start - 1]) && !isWord(text[start + count])) {
        places["*".repeat(count)].push(start);
      }
      i = start + count - 1;
    } else if (character === "<" && !isEscaped) {
      const tag = matchAt(TAG, text, i);
      if (tag?.[1]) places[tag[2]].push(i);
    } else if ((character === "[" || character === "]") && !isEscaped) {
      places["["].push(i);
      // Stars in the address of a link are not formatting.
      i += Math.max((matchAt(LINK_TARGET, text, i)?.[0].length ?? 0) - 1, 0);
    }
    backslashes = 0;
  }
  for (const list of Object.values(places)) list.reverse();

  /** The first one at `from` or later, or -1. Only ask with a growing `from`. */
  return (sign: string, from: number) => {
    const list = places[sign];
    while (list.length > 0 && list.at(-1)! < from) list.pop();
    return list.at(-1) ?? -1;
  };
}

/** The end of an address without the punctuation of the sentence around it. O(n). */
function addressEnd(address: string): number {
  // A bracket at the end belongs to the address only if it was opened in it: ".../A_(b)".
  let surplus = address.split(")").length - address.split("(").length;
  let end = address.length;
  while (/[.,;:!?'‘’“”«»)\\]/.test(address[end - 1])) {
    if (address[end - 1] === ")" && surplus-- <= 0) break;
    end--;
  }
  return end;
}

/** In the text of a link, a bracket or the end of the text must not end the link too early. */
const writeLinkText = (text: string) =>
  text.replace(/(?<!\\)(\\*)([[\]]|$)/g, (_, slashes: string, bracket: string) =>
    slashes + slashes + (bracket && `\\${bracket}`),
  );
const readLinkText = (text: string) =>
  text.replace(/(?<!\\)(\\+)([[\]]|$)/g, (_, slashes: string, bracket: string) =>
    "\\".repeat(Math.floor(slashes.length / 2)) + bracket,
  );

/** Backslashes right before a closing sign are written twice, so that they don't escape it. */
const readBeforeSign = (text: string) =>
  text.replace(/(?<!\\)\\+$/, (slashes) => slashes.slice(slashes.length / 2));

/** Reads one line. Each kind of formatting nests only once, so a character is read a few times at most. */
export function parseInline(
  text: string,
  marks: Mark[] = [],
  /** Where the last link of the whole line is, so that "\\[" means the same in every part of it. */
  lastLink = lastLinkIn(text),
): TextNode[] {
  const nodes: TextNode[] = [];
  let plain = "";
  const flush = () => {
    if (plain) nodes.push(textNode(plain, marks));
    plain = "";
  };
  const inside = (inner: string, mark: Mark | Mark[], start: number) => {
    flush();
    nodes.push(...parseInline(inner, marks.concat(mark), lastLink - start));
  };
  const has = (type: Mark["type"]) => marks.some((mark) => mark.type === type);
  const isInLink = has("link");
  const next = outline(text);

  for (let i = 0; i < text.length; ) {
    if (text[i] === "\\") {
      let end = i;
      while (text[end] === "\\") end++;
      if (isSpecialAt(text, end, lastLink)) {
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
      const found: Mark[] = [];
      if (count >= 2 && !has("bold")) found.push({ type: "bold" });
      if (count !== 2 && !has("italic")) found.push({ type: "italic" });
      const canOpen =
        count <= 3 && found.length > 0 && !isWord(text[i - 1]) && !isSpace(text[start]);
      const end = canOpen ? next("*".repeat(count), start) : -1;
      if (end !== -1) {
        inside(readBeforeSign(text.slice(start, end)), found, start);
        i = end + count;
      } else {
        plain += "*".repeat(count);
        i = start;
      }
      continue;
    }

    const tag = matchAt(TAG, text, i);
    const type = tag && TAG_MARKS[tag[2] as keyof typeof TAG_MARKS];
    if (type && !tag[1] && !has(type)) {
      const start = i + tag[0].length;
      const end = next(tag[2], start);
      if (end > start) {
        inside(readBeforeSign(text.slice(start, end)), { type }, start);
        i = end + tag[0].length + 1;
        continue;
      }
    }

    if (text[i] === "[" && !isInLink && i < lastLink) {
      const end = next("[", i + 1);
      const target = end > i + 1 ? matchAt(LINK_TARGET, text, end) : null;
      if (target) {
        inside(readLinkText(text.slice(i + 1, end)), linkTo(target[1]), -Infinity);
        i = end + target[0].length;
        continue;
      }
    }

    const address = isInLink || joinsAddress(text[i - 1]) ? null : matchAt(ADDRESS, text, i);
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

/**
 * Plain text cut at its web addresses, for text without formatting, such as a step of a checklist.
 * `href` is only set for http and https. O(n).
 */
export function splitAtAddresses(text: string): { text: string; href?: string }[] {
  const parts: { text: string; href?: string }[] = [];
  let from = 0;
  for (const { 0: found, index } of text.matchAll(new RegExp(ADDRESS.source, "gi"))) {
    const href = found.slice(0, addressEnd(found));
    if (joinsAddress(text[index - 1]) || href.length <= "https://".length) continue;
    if (index > from) parts.push({ text: text.slice(from, index) });
    parts.push({ text: href, href });
    from = index + href.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

/**
 * Whether a link to all of this typed or pasted text would hold nothing of the sentence around it. Unlike
 * in saved text, "[", "]" and "*" may be part of the address, because the text around it is known.
 */
export const isOnlyAddress = (text: string) =>
  /^https?:\/\//i.test(text) && !NEXT_SENTENCE.test(text) && addressEnd(text) === text.length;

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
function escapeText(text: string, lastLink = lastLinkIn(text)): string {
  let result = "";
  for (let i = 0; i < text.length; ) {
    let end = i;
    while (text[end] === "\\") end++;
    const isSpecial = isSpecialAt(text, end, lastLink);
    result += isSpecial ? "\\".repeat((end - i) * 2 + 1) + text[end] : text.slice(i, end + 1);
    i = end + 1;
  }
  return result;
}

const asTyped = (text: string) => text;

function write(
  nodes: TextNode[],
  signs: typeof STARS,
  escape: (text: string, lastLink: number) => string,
  /** Whether an address that shows itself goes without brackets. */
  canBeBare: boolean,
): string {
  let result = "";
  /** How many backslashes the result ends with. */
  let backslashes = 0;
  const add = (piece: string) => {
    if (!piece) return;
    let start = piece.length;
    while (piece[start - 1] === "\\") start--;
    backslashes = start === 0 ? backslashes + piece.length : piece.length - start;
    result += piece;
  };
  const open: Mark[] = [];
  /** What stands before the text of the open link, so that a line with many links is not copied for each. */
  let beforeLink = "";
  const addSign = (sign: string) => {
    // A backslash at the end of the text must not change what the sign means.
    if (escape !== asTyped) add("\\".repeat(backslashes));
    add(sign);
  };
  const signOf = (mark: Mark, side: 0 | 1) => {
    if (mark.type !== "link") return signs[mark.type][side];
    return side === 0 ? "[" : `](${encodeAddress(mark.attrs.href)})`;
  };
  const close = (count: number) => {
    while (open.length > count) {
      const mark = open.pop()!;
      if (mark.type === "link") {
        result = beforeLink + writeLinkText(result);
        add(signOf(mark, 1));
      } else {
        addSign(signOf(mark, 1));
      }
    }
  };

  // For each node, the number of the node where each of its marks ends.
  const ends: Map<string, number>[] = [];
  for (let i = nodes.length - 1; i >= 0; i--) {
    const keys = (nodes[i].marks ?? []).map(keyOf);
    ends[i] = new Map(keys.map((key) => [key, ends[i + 1]?.get(key) ?? i + 1]));
  }

  const linkOf = ({ marks = [] }: TextNode) => marks.find((mark) => mark.type === "link");
  const isBareLink = (node: TextNode) => canBeBare && linkOf(node)?.attrs.href === node.text;
  const hasSigns = (node: TextNode) => linkOf(node) !== undefined && !isBareLink(node);
  const lastLinkNode = nodes.findLastIndex((node) => hasSigns(node) || lastLinkIn(node.text) !== -1);

  nodes.forEach((node, i) => {
    const { text, marks = [] } = node;
    const link = linkOf(node);
    const isBare = isBareLink(node);
    const wanted = isBare ? marks.filter((mark) => mark !== link) : marks;
    const has = (mark: Mark, list: Mark[] = []) => list.some((m) => keyOf(m) === keyOf(mark));
    const kept = open.findIndex((mark) => !has(mark, wanted));
    close(kept === -1 ? open.length : kept);
    // What lasts longest goes outside, so that fewer signs are needed.
    const endOf = (mark: Mark) => ends[i].get(keyOf(mark))!;
    const added = wanted.filter((mark) => !has(mark, open));
    for (const mark of added.sort((a, b) => endOf(b) - endOf(a))) {
      addSign(signOf(mark, 0));
      if (mark.type === "link") {
        beforeLink = result;
        result = "";
      }
      open.push(mark);
    }
    const lastLink = i < lastLinkNode || hasSigns(node) ? Infinity : lastLinkIn(text);
    add(isBare ? text : escape(text, lastLink));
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
  for (const [signs, escape, canBeBare] of [
    [STARS, asTyped, true],
    [STARS, escapeText, true],
    [STARS, escapeText, false],
    [TAGS, escapeText, false],
  ] as const) {
    const result = write(nodes, signs, escape, canBeBare);
    if (compared(parseInline(result)) === wanted) return result;
  }
  // Losing the formatting of one line is better than losing its text.
  return escapeText(nodes.map(({ text }) => text).join(""));
}
