/** A formatted text in the JSON shape that Tiptap reads and writes. */
export type Mark =
  | { type: "bold" | "italic" | "underline" }
  | { type: "link"; attrs: { href: string } };

export type TextNode = { type: "text"; text: string; marks?: Mark[] };
export type Paragraph = { type: "paragraph"; content?: TextNode[] };
export type Heading = { type: "heading"; attrs: { level: number }; content?: TextNode[] };
export type ListItem =
  | { type: "listItem"; content: [Paragraph, ...List[]] }
  | { type: "taskItem"; attrs: { checked: boolean }; content: [Paragraph, ...List[]] };
export type List =
  | { type: "bulletList" | "taskList"; content: ListItem[] }
  | { type: "orderedList"; attrs: { start: number }; content: ListItem[] };
export type Block = Paragraph | Heading | List;
export type Doc = { type: "doc"; content: Block[] };
