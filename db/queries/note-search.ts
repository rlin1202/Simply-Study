import { and, asc, desc, eq, inArray, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { noteFolders, notes } from "@/db/schema";
import { searchWords } from "@/lib/notes/search";
import { excerptOf } from "@/lib/text/markdown";

import { notesOf, placeColumns, type NoteListItem } from "./notes";
import { postgresCode } from "./postgres-code";

export type FoundNote = NoteListItem & { folderName: string | null; isArchived: boolean };
export type NoteSearch = { notes: FoundNote[]; hasMore: boolean };

/** Nobody reads further. Another word finds the note sooner. */
export const MAX_FOUND = 50;
/** Reading every note of a full account takes a good second, and this also holds on a slow day. */
const MAX_MS = 3_000;
const QUERY_CANCELED = "57014";

/** How much of the text comes along, from a little before the first word that was found. */
const BEFORE = 40;
const AROUND = 400;

const isAtoZ = (word: string) => /^[\x01-\x7f]*$/.test(word);

/** The only signs of other alphabets that become a letter from A to Z in lower case: "İ", and the one for Kelvin. */
const BECOME_A_TO_Z = [["i", "\u0130"], ["k", "\u212a"]] as const;

/**
 * The text in lower case. Postgres does that five times as fast for A to Z only, and that is enough
 * unless a word has other letters, or the text has a sign that becomes a letter of a word.
 */
function lower(text: SQL, words: string[]): SQL {
  if (!words.every(isAtoZ)) return sql`lower(${text})`;
  const quick = sql`lower((${text}) COLLATE "C")`;
  const signs = BECOME_A_TO_Z.filter(([letter]) => words.some((word) => word.toLowerCase().includes(letter)));
  if (signs.length === 0) return quick;
  const hasSign = signs.map(([, sign]) => sql`strpos(${text}, ${sign}) > 0`);
  return sql`CASE WHEN ${sql.join(hasSign, sql` OR `)} THEN lower(${text}) ELSE ${quick} END`;
}

/** The longest piece of a word without other letters, like "bung" of "übung". Both forms of "ü" leave it as it is. */
const plainPart = (word: string) =>
  word.split(/[^\x01-\x7f]+/).reduce((longest, part) => (part.length > longest.length ? part : longest), "");

/** Where a word starts in a text that is already in lower case, or null. "é" can be one sign or two. */
function placeOf(word: string, text: SQL): SQL {
  const places = [...new Set([word, word.normalize("NFD")])].map(
    (form) => sql`nullif(strpos(${text}, lower(${form}::text)), 0)`,
  );
  return sql`least(${sql.join(places, sql`, `)})`;
}
const hasAll = (words: string[], text: SQL) =>
  sql.join(words.map((word) => sql`${placeOf(word, text)} IS NOT NULL`), sql` AND `);

/**
 * The notes that have every word somewhere in their title or text, also as part of a longer word:
 * first those with all of them in the title, then the last edited. Archived ones are among them.
 * `strpos` knows no wildcards, so "%" and "_" are signs like any other.
 * Blank notes have no words, so they never match.
 *
 * There is no index, so this reads all of the student's text: O(length of it × words). MAX_MS ends
 * a search that takes too long.
 */
export async function searchNotes(
  userId: string,
  query: string,
  maxMs = MAX_MS,
): Promise<NoteSearch | "too-slow"> {
  const words = searchWords(query);
  if (words.length === 0) return { notes: [], hasMore: false };

  const title = lower(sql`${notes.title}`, words);
  const order = [
    desc(sql`(${hasAll(words, title)})`),
    desc(notes.lastEditedAt),
    asc(notes.id),
  ];
  // OFFSET 0 keeps Postgres from working out the lower case again for every word.
  const columns = sql`${notes.id}, ${notes.title}, ${notes.lastEditedAt}`;
  const whole = sql`${notes.title} || E'\\n' || ${notes.bodyMd}`;
  const textsWith = (parts: string[]) => sql`(
      SELECT ${columns}, ${lower(sql`text`, parts)} AS text
      FROM (SELECT ${columns}, ${whole} AS text FROM ${notes} WHERE ${notesOf(userId)} OFFSET 0) AS ${notes} OFFSET 0
    ) AS ${notes}`;
  // If a word has other letters, its letters from A to Z are looked for first. Most notes drop out
  // there, and only the rest need the slow lower case. COLLATE, because the text only knew A to Z.
  const plainParts = words.map(plainPart).filter(Boolean);
  const texts =
    words.every(isAtoZ) || plainParts.length === 0
      ? textsWith(words)
      : sql`(
          SELECT ${columns}, lower(text COLLATE "default") AS text
          FROM ${textsWith(plainParts)} WHERE ${hasAll(plainParts, sql`text`)} OFFSET 0
        ) AS ${notes}`;
  const found = sql`(
    SELECT id FROM ${texts}
    WHERE ${hasAll(words, sql`text`)}
    ORDER BY ${sql.join(order, sql`, `)}
    LIMIT ${MAX_FOUND + 1}
  )`;
  const body = lower(sql`${notes.bodyMd}`, words);
  const first = sql`least(${sql.join(words.map((word) => placeOf(word, body)), sql`, `)})`;

  try {
    const rows = await db.transaction(async (tx) => {
      await tx.execute(sql.raw(`SET LOCAL statement_timeout = ${maxMs}`));
      return tx
        .select({
          id: notes.id,
          title: notes.title,
          excerpt: notes.excerpt,
          lastEditedAt: notes.lastEditedAt,
          isArchived: placeColumns.isArchived,
          folderName: noteFolders.name,
          // Null if all of them are in the title only.
          at: sql<number | null>`${first}`,
          around: sql<string | null>`substr(${notes.bodyMd}, greatest(${first} - ${BEFORE}::int, 1), ${AROUND}::int)`,
        })
        .from(notes)
        .leftJoin(
          noteFolders,
          and(eq(noteFolders.userId, notes.userId), eq(noteFolders.id, notes.folderId)),
        )
        .where(and(notesOf(userId), inArray(notes.id, found)))
        .orderBy(...order);
    }, { accessMode: "read only" });
    return {
      notes: rows.slice(0, MAX_FOUND).map(({ at, around, ...note }) => ({
        ...note,
        excerpt: around === null ? note.excerpt : excerptAround(around, at! > BEFORE + 1),
      })),
      hasMore: rows.length > MAX_FOUND,
    };
  } catch (error) {
    if (postgresCode(error) === QUERY_CANCELED) return "too-slow";
    throw error;
  }
}

/** `isCut` says that the text begins before this, so the first word can be half of one. */
function excerptAround(text: string, isCut: boolean): string {
  if (!isCut) return excerptOf(text);
  const before = text.slice(0, BEFORE);
  return `…${excerptOf(text.slice(before.search(/\s/) + 1))}`;
}
