import { z } from "zod";

/*
 * Keeps what was typed in the scratchpad in this browser until the server has it, so a closed tab
 * without a connection loses nothing.
 *
 * Notes and Journal have their own (lib/autosave). Theirs compares version numbers, which
 * focus_sessions doesn't have. This one remembers the text that the server had instead.
 */

const PREFIX = "simply-study:scratchpad:";
/** A session ends by itself after 12 hours, so an older backup can't be saved anywhere anymore. */
const MAX_AGE_MS = 24 * 60 * 60_000;

const backupSchema = z.object({
  /** What the server had when this text was typed. */
  base: z.string(),
  text: z.string(),
  at: z.number(),
});

/**
 * Puts the server's text and the one from this browser together. O(n) for n characters.
 *
 * If only one of them changed since `base`, that one is right. If both did, for example on a phone
 * and on a laptop without a connection, nobody knows which one counts, so both stay. A text that
 * holds the other one is the newer one: the save arrived, but its answer didn't.
 */
export function mergeScratchpad(
  server: string,
  backup: { base: string; text: string } | null,
): string {
  if (!backup || backup.text === backup.base) return server;
  if (server === backup.base) return backup.text;
  if (server.includes(backup.text)) return server;
  if (backup.text.includes(server)) return backup.text;
  return `${server}\n\n${backup.text}`;
}

export type ScratchpadBackup = ReturnType<typeof createScratchpadBackup>;

/** `base` is the text that came from the server. */
export function createScratchpadBackup(sessionId: string, base: string) {
  const key = PREFIX + sessionId;
  let agreed = base;

  /** Storage can be full or turned off. The text is then only on the page, as it always was. */
  function quietly<T>(work: () => T): T | null {
    try {
      return work();
    } catch {
      return null;
    }
  }
  const read = () => quietly(() => parse(localStorage.getItem(key)));
  const write = (text: string) =>
    quietly(() =>
      localStorage.setItem(key, JSON.stringify({ base: agreed, text, at: Date.now() })),
    );

  /** The session is over, or the server has the text. */
  const remove = () => void quietly(() => localStorage.removeItem(key));

  return {
    /** The text to go on with. */
    restore: () => {
      quietly(() => removeOld(key));
      const text = mergeScratchpad(agreed, read());
      // The server has all of it already. If this stayed, it would come back after another device
      // has changed or emptied the text.
      if (text === agreed) remove();
      return text;
    },
    /** Call it for every change. */
    write,
    /** The server has this text now. What was typed since then stays. */
    saved(text: string) {
      agreed = text;
      const backup = read();
      if (!backup) return;
      if (backup.text === text) remove();
      else write(backup.text);
    },
    remove,
  };
}

function parse(stored: string | null) {
  try {
    return backupSchema.safeParse(JSON.parse(stored ?? "null")).data ?? null;
  } catch {
    return null;
  }
}

/**
 * Of sessions that ended on another device. Nothing else would ever remove them. The one that is
 * open now can be older than a day, if it went on elsewhere.
 */
function removeOld(openKey: string) {
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith(PREFIX) || key === openKey) continue;
    const backup = parse(localStorage.getItem(key));
    if (!backup || Date.now() - backup.at > MAX_AGE_MS) localStorage.removeItem(key);
  }
}
