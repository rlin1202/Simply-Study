import { z } from "zod";

import { LIMITS } from "./limits";
import { isTagColor } from "./tag-colors";

/**
 * Checks for everything the browser sends. TypeScript types are gone at run time, and anyone can
 * call a Server Action with any value, so these schemas are what the server relies on.
 */

// Postgres text cannot hold the NUL character, so it would fail the query.
const plainText = z.string().refine((text) => !text.includes("\0"), "Remove the invalid character");

const requiredText = (max: number, name: string) =>
  plainText
    .trim()
    .min(1, `Enter ${name}`)
    .max(max, `Keep it to ${max} characters`);

const id = z.uuid();

export const taskIdSchema = id;
export const tagIdSchema = id;

const dueFields = {
  // A day with no time, such as "2027-01-15". It is the same day in every timezone.
  dueDate: z.iso.date().nullable(),
  // An exact moment. JSON has no dates, so it travels as text and becomes a Date here.
  dueAt: z.iso
    .datetime({ offset: true })
    .transform((text) => new Date(text))
    // The same years as in a calendar file. Postgres refuses the year 0.
    .refine((date) => date.getUTCFullYear() >= 1900 && date.getUTCFullYear() < 2200, {
      message: "Choose a year from 1900 to 2199",
    })
    .nullable(),
};

const hasOneDue = (task: { dueDate: string | null; dueAt: Date | null }) =>
  task.dueDate === null || task.dueAt === null;
const ONE_DUE = { path: ["dueDate"], message: "Choose a day or an exact time, not both" };

export const taskInputSchema = z
  .object({
    title: requiredText(LIMITS.title, "a title"),
    descriptionMd: plainText.max(
      LIMITS.description,
      `Keep the description to ${LIMITS.description.toLocaleString("en-US")} characters`,
    ),
    priority: z.enum(["none", "low", "medium", "high"]),
    ...dueFields,
    tagIds: z
      .array(id)
      .max(LIMITS.tagsPerTask, `Choose up to ${LIMITS.tagsPerTask} tags`)
      .transform((ids) => [...new Set(ids)]),
    checklist: z
      .array(
        z.object({
          title: requiredText(LIMITS.title, "a step"),
          isCompleted: z.boolean(),
        }),
      )
      .max(LIMITS.checklistItems, `Keep it to ${LIMITS.checklistItems} steps`),
  })
  .refine(hasOneDue, ONE_DUE);

/** What the form sends: `dueAt` is still text. */
export type TaskFormValues = z.input<typeof taskInputSchema>;

const dueSchema = z.object(dueFields).refine(hasOneDue, ONE_DUE);

/** `from` is the deadline that the student saw. */
export const changeDueSchema = z.object({ from: dueSchema, to: dueSchema });

export const changeDuesSchema = z
  .array(changeDueSchema.extend({ taskId: id }))
  .min(1)
  .max(LIMITS.dueChanges);

/** What the browser sends for one deadline: `dueAt` is still text. */
export type DueValues = z.input<typeof dueSchema>;

const status = z.enum(["todo", "in_progress", "done"]);

export const moveSchema = z.object({
  status,
  afterId: id.nullable(),
  /** Only while the task is still in this column. */
  from: status.optional(),
});

export const tickSchema = z.object({ stepId: id, isCompleted: z.boolean() });

export type Move = z.infer<typeof moveSchema>;

export const tagInputSchema = z.object({
  // "é" can be one character or an "e" with an accent. Both look the same, so both are stored the same.
  name: requiredText(LIMITS.tagName, "a tag name").overwrite((name) => name.normalize("NFC")),
  // It ends up in the page's styles, so nothing but a known name or a full hex code gets in.
  colorToken: z
    .string()
    .refine(isTagColor, "Choose a color, or enter a hex code such as #7c3aed")
    .transform((color) => color.toLowerCase()),
});

export type TagFormValues = z.input<typeof tagInputSchema>;
