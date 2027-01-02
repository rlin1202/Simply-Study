import { z } from "zod";

const PREFIXES = { note: "simply-study:note:", "journal entry": "simply-study:journal:" };

export type DocumentKind = keyof typeof PREFIXES;

/** Where this browser keeps what was typed until the server has it. */
export const backupKey = (kind: DocumentKind, id: string) => PREFIXES[kind] + id;

/**
 * Where the backups of one text can be, the usual place first. Tabs with different unsaved text of it
 * need one each. More than four such tabs are unlikely, and the last one then says that it has no copy.
 */
export const backupPlaces = (key: string) => [key, `beside-1:${key}`, `beside-2:${key}`, `beside-3:${key}`];

/** The `key` that `backupPlaces` made this place from. */
export const usualPlace = (place: string) => place.replace(/^beside-[1-3]:/, "");

/** What the Autosaver writes there. An older version of the app can have written it, or anyone. */
const backupSchema = z.object({
  version: z.number(),
  draft: z.unknown(),
  owner: z.string().optional(),
  day: z.string().optional(),
  folder: z.string().optional(),
  session: z.string().optional(),
});
export type Backup = z.infer<typeof backupSchema>;

export function readBackup(text: string | null): Backup | null {
  try {
    return backupSchema.safeParse(JSON.parse(text ?? "null")).data ?? null;
  } catch {
    return null;
  }
}
