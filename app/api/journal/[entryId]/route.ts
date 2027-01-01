import { saveJournalEntry } from "@/db/queries/journal";
import { getUserId } from "@/lib/auth/session";
import { readAutosave } from "@/lib/autosave/request";
import { NOT_CREATED } from "@/lib/autosave/types";
import { journalDraftSchema, journalEntryIdSchema } from "@/lib/journal/draft";

/** Autosave. Works like the one for notes. */
export async function PUT(request: Request, { params }: RouteContext<"/api/journal/[entryId]">) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const entryId = journalEntryIdSchema.safeParse((await params).entryId);
  if (!entryId.success) return new Response(null, { status: 400 });
  const save = await readAutosave(request, userId, journalDraftSchema);
  if (save instanceof Response) return save;

  const { baseVersion, draft, day, session } = save;
  // Nothing else can stand in for the day then.
  if (baseVersion === NOT_CREATED && !day) return new Response(null, { status: 400 });

  return Response.json(await saveJournalEntry(userId, entryId.data, baseVersion, draft, day, session));
}
