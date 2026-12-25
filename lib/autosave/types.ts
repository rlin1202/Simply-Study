/**
 * What the server answers to an autosave. The save names the version it was based on, so a
 * browser that is behind gets the newer text back instead of overwriting it.
 */
export type SaveResult<Draft> =
  | { status: "saved"; version: number }
  | { status: "conflict"; version: number; draft: Draft }
  | { status: "missing" };
