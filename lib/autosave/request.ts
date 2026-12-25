import { z } from "zod";

/** Reads the body that sendAutosave wrote, or returns null if it is not a valid save. */
export async function readAutosave<Draft>(request: Request, draftSchema: z.ZodType<Draft>) {
  const schema = z.object({ baseVersion: z.int32().positive(), draft: draftSchema });
  // Broken JSON becomes undefined, which the schema refuses like any other wrong value.
  const body: unknown = await request.json().catch(() => undefined);
  return schema.safeParse(body).data ?? null;
}
