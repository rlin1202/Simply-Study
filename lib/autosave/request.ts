import { z } from "zod";

import { daySchema } from "@/lib/calendar/input";

import { NOT_CREATED } from "./types";

/**
 * Reads the body that sendAutosave wrote. Returns the answer to give if it can't be saved.
 *
 * `owner` never decides whose text this is, only the session does. But two students can share a
 * browser, and a tab that one left open would save its text for the other one. So a text of someone
 * else gets the same answer as without a session: it waits in the browser until its owner is back.
 */
export async function readAutosave<Draft>(
  request: Request,
  userId: string,
  draftSchema: z.ZodType<Draft>,
) {
  const schema = z
    .object({
      baseVersion: z.int32().nonnegative(),
      draft: draftSchema,
      // Tabs from before an update don't send it, and they only know texts that exist.
      owner: z.string().optional(),
      /** Only a journal entry has one, and only its first save needs it. */
      day: daySchema.optional(),
      /** Only the first save of a note needs it. Text is never refused because of a wrong one. */
      folder: z.uuid().optional().catch(undefined),
      /** The focus session that a new journal entry is about. Only its first save needs it. */
      session: z.uuid().optional().catch(undefined),
    })
    .refine(({ baseVersion, owner }) => baseVersion !== NOT_CREATED || owner !== undefined);
  // Broken JSON becomes undefined, which the schema refuses like any other wrong value.
  const body: unknown = await request.json().catch(() => undefined);
  const save = schema.safeParse(body).data;
  if (!save) return new Response(null, { status: 400 });
  if (save.owner !== undefined && save.owner !== userId) return new Response(null, { status: 401 });
  return save;
}
