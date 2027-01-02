export const JOURNAL = { href: "/journal", name: "Journal" } as const;

/** The link to an entry in the list, which Undo gives the focus to. */
export const entryLinkId = (entryId: string) => `entry-${entryId}`;
