/** Apart from the schemas, so that a form can use them without sending zod to the browser. */
export const LIMITS = {
  title: 200,
  description: 20_000,
  checklistItems: 100,
  tagName: 30,
  tagsPerTask: 20,
  /** How many deadlines can be moved at once. */
  dueChanges: 100,
} as const;
