import { z } from "zod";

const PREFIXES = { note: "simply-study:note:", "journal entry": "simply-study:journal:" };

export type DocumentKind = keyof typeof PREFIXES;

/** Where this browser keeps what was typed until the server has it. */
export const backupKey = (kind: DocumentKind, id: string) => PREFIXES[kind] + id;

/**
 * Where text waits that Undo brought back while another tab kept its own under `key`.
 * It starts differently, so a list of all notes in this browser doesn't take it for one more.
 */
export const besideKey = (key: string) => `beside:${key}`;

/** What the Autosaver writes there. An older version of the app can have written it, or anyone. */
const backupSchema = z.object({
  version: z.number(),
  draft: z.unknown(),
  owner: z.string().optional(),
  day: z.string().optional(),
  folder: z.string().optional(),
});
export type Backup = z.infer<typeof backupSchema>;

export function readBackup(text: string | null): Backup | null {
  try {
    return backupSchema.safeParse(JSON.parse(text ?? "null")).data ?? null;
  } catch {
    return null;
  }
}
