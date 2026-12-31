const PREFIXES = { note: "simply-study:note:", "journal entry": "simply-study:journal:" };

export type DocumentKind = keyof typeof PREFIXES;

/** Where this browser keeps what was typed until the server has it. */
export const backupKey = (kind: DocumentKind, id: string) => PREFIXES[kind] + id;
