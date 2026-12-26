import { saveJournalEntry } from "@/db/queries/journal";
import { getUserId } from "@/lib/auth/session";
import { readAutosave } from "@/lib/autosave/request";
import { journalDraftSchema, journalEntryIdSchema } from "@/lib/journal/draft";

/** Autosave. Works like the one for notes. */
export async function PUT(request: Request, { params }: RouteContext<"/api/journal/[entryId]">) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const entryId = journalEntryIdSchema.safeParse((await params).entryId);
  const save = await readAutosave(request, journalDraftSchema);
  if (!entryId.success || !save) return new Response(null, { status: 400 });

  return Response.json(await saveJournalEntry(userId, entryId.data, save.baseVersion, save.draft));
}
