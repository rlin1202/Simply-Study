/** A text as the server had it, with the version number that a save must name. */
export type Versioned<Draft> = { version: number; draft: Draft };

/**
 * What the server answers to an autosave. The save names the version it was based on, so a
 * browser that is behind gets the newer text back instead of overwriting it.
 */
export type SaveResult<Draft> =
  | { status: "saved"; version: number }
  | ({ status: "conflict" } & Versioned<Draft>)
  | { status: "missing" };

/** The answers that come from the route instead of the database. */
export type SaveAnswer<Draft> =
  | SaveResult<Draft>
  | { status: "signed-out" }
  /** The server will never accept this draft as it is, for example because it is too long. */
  | { status: "rejected" };
