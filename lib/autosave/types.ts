/**
 * The version of a text that the server doesn't have yet. A save that names it creates the text, so
 * nothing is created for a student who opens a new note and leaves again.
 */
export const NOT_CREATED = 0;
/**
 * The version that the first save gives a text. Opening a new one used to create it at once,
 * with version 1. Those blank ones are still there, and this keeps them apart.
 */
export const FIRST_SAVED = 2;

/** A text as the server had it, with the version number that a save must name. */
export type Versioned<Draft> = { version: number; draft: Draft };

/**
 * What the server answers to an autosave. The save names the version it was based on, so a
 * browser that is behind gets the newer text back instead of overwriting it.
 */
export type SaveResult<Draft> =
  | { status: "saved"; version: number }
  | ({ status: "conflict" } & Versioned<Draft>)
  | { status: "missing" }
  /** The first save found no room for another one. */
  | { status: "full" };

/** The answers that come from the route instead of the database. */
export type SaveAnswer<Draft> =
  | SaveResult<Draft>
  | { status: "signed-out" }
  /** The server will never accept this draft as it is, for example because it is too long. */
  | { status: "rejected" };
