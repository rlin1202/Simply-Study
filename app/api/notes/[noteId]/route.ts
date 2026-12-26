import { getNote, saveNote } from "@/db/queries/notes";
import { getUserId } from "@/lib/auth/session";
import { readAutosave } from "@/lib/autosave/request";
import { noteDraftSchema, noteIdSchema } from "@/lib/notes/draft";

/**
 * One note with its version, for the Focus page. Fetching it here instead of with a Server Action
 * keeps it from waiting behind the timer's actions, which the browser runs one after another.
 */
export async function GET(_request: Request, { params }: RouteContext<"/api/notes/[noteId]">) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const noteId = noteIdSchema.safeParse((await params).noteId);
  const note = noteId.success ? await getNote(userId, noteId.data) : null;
  if (!note) return new Response(null, { status: 404 });
  return Response.json(note, { headers: { "cache-control": "private, no-store" } });
}

/**
 * Autosave. The session cookie is SameSite=Lax, so other sites cannot send it with a PUT.
 *
 * A conflict is a normal answer here and not an HTTP error, because the body tells the editor
 * what to do next.
 */
export async function PUT(request: Request, { params }: RouteContext<"/api/notes/[noteId]">) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const noteId = noteIdSchema.safeParse((await params).noteId);
  const save = await readAutosave(request, noteDraftSchema);
  if (!noteId.success || !save) return new Response(null, { status: 400 });

  return Response.json(await saveNote(userId, noteId.data, save.baseVersion, save.draft));
}
