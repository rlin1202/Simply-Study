import type { ExistingIcsEvent, IcsComparison } from "./compare";
import type { IcsEvent } from "./types";

/**
 * One row of the upload checklist. It covers a series together with its changed occurrences,
 * because importing half of a series would show the wrong dates.
 */
export type IcsChange = {
  icsUid: string;
  /** "deleted" means the user deleted it. Choosing it brings it back. */
  kind: "new" | "changed" | "removed" | "deleted";
  /** What to show: the series or event itself, or else its first changed occurrence. */
  event: IcsEvent;
  /** Every version to save. `before` is null if the database doesn't have it yet. */
  saved: { before: ExistingIcsEvent | null; after: IcsEvent }[];
  removed: ExistingIcsEvent[];
};

/** Which rows of the checklist the user ticked, by UID. */
export type IcsSelection = { update: ReadonlySet<string>; restore: ReadonlySet<string> };

/**
 * Groups a comparison into checklist rows. An event can have two: one for its changes, and one
 * for an occurrence that the user deleted. O(n) for n events.
 */
export function groupChanges(comparison: IcsComparison): IcsChange[] {
  const { added, changed, unchanged, removed, kept, stillDeleted } = comparison;
  const updates = new Map<string, IcsChange>();
  const restores = new Map<string, IcsChange>();

  const rowFor = (rows: Map<string, IcsChange>, event: IcsEvent, kind: IcsChange["kind"]) => {
    let row = rows.get(event.icsUid);
    if (!row) {
      row = { icsUid: event.icsUid, kind, event, saved: [], removed: [] };
      rows.set(event.icsUid, row);
    }
    if (event.recurrenceId === "") row.event = event;
    return row;
  };
  for (const after of added) rowFor(updates, after, "changed").saved.push({ before: null, after });
  for (const pair of changed) rowFor(updates, pair.after, "changed").saved.push(pair);
  for (const event of removed) rowFor(updates, event, "changed").removed.push(event);
  for (const pair of stillDeleted) rowFor(restores, pair.after, "deleted").saved.push(pair);

  // A new or removed occurrence is only a change if other parts of its series stay.
  const staying = new Set([...unchanged, ...kept, ...changed.map(({ before }) => before)].map(uidOf));
  for (const row of updates.values()) {
    if (staying.has(row.icsUid)) continue;
    if (row.removed.length === 0) row.kind = "new";
    else if (row.saved.length === 0) row.kind = "removed";
  }
  return [...updates.values(), ...restores.values()];
}

const uidOf = (event: IcsEvent): string => event.icsUid;

export const isSelected = (change: IcsChange, selection: IcsSelection): boolean =>
  (change.kind === "deleted" ? selection.restore : selection.update).has(change.icsUid);
