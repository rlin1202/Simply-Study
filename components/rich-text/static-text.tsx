import { createElement } from "react";

import { parseMarkdown } from "@/lib/rich-text/markdown";
import type { Block, List, Mark, Paragraph, TextNode } from "@/lib/rich-text/types";

/**
 * The text as the editor will show it, for the moment before the editor has loaded. It has the
 * same elements, so nothing moves when the editor takes over.
 */
export function StaticText({ markdown }: { markdown: string }) {
  return parseMarkdown(markdown).content.map((block, i) => <StaticBlock key={i} block={block} />);
}

function StaticBlock({ block }: { block: Block }) {
  if (block.type === "paragraph") return <StaticParagraph {...block} />;
  if (block.type === "heading") {
    return createElement(`h${block.attrs.level + 1}`, null, <Line content={block.content} />);
  }
  return <StaticList list={block} />;
}

function StaticList({ list }: { list: List }) {
  const items = list.content.map((item, i) => {
    const [first, ...lists] = item.content;
    const content = (
      <>
        <StaticParagraph {...first} />
        {lists.map((inner, j) => (
          <StaticList key={j} list={inner} />
        ))}
      </>
    );
    if (item.type === "listItem") return <li key={i}>{content}</li>;
    return (
      <li key={i} data-checked={item.attrs.checked}>
        <label>
          <input type="checkbox" disabled checked={item.attrs.checked} aria-label="Done" />
        </label>
        <div>{content}</div>
      </li>
    );
  });
  if (list.type === "orderedList") return <ol dir="auto" start={list.attrs.start}>{items}</ol>;
  return <ul dir="auto" data-type={list.type === "taskList" ? "taskList" : undefined}>{items}</ul>;
}

const StaticParagraph = ({ content }: Pick<Paragraph, "content">) => (
  <p>
    <Line content={content} />
  </p>
);

// An empty line is as high as one with text.
const Line = ({ content }: { content?: TextNode[] }) =>
  content ? content.map((node, i) => <Marked key={i} {...node} />) : <br />;

const TAGS = { bold: "strong", italic: "em", underline: "u" } as const;

const Marked = ({ text, marks = [] }: TextNode) =>
  marks.reduceRight<React.ReactNode>(
    (inner, mark: Mark) =>
      mark.type === "link" ? (
        <a href={mark.attrs.href} target="_blank" rel="noopener noreferrer nofollow">
          {inner}
        </a>
      ) : (
        createElement(TAGS[mark.type], null, inner)
      ),
    text,
  );
