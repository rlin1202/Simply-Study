import { searchNotes } from "@/db/queries/note-search";
import { getUserId } from "@/lib/auth/session";
import { MAX_QUERY_LENGTH } from "@/lib/notes/search";

/**
 * The notes with the words in `q`. The browser asks for this itself, so that it can wait with the
 * next search until the last one is answered. A Server Action would hold up the page's other ones.
 */
export async function GET(request: Request) {
  const userId = await getUserId();
  if (!userId) return new Response(null, { status: 401 });

  const query = new URL(request.url).searchParams.get("q") ?? "";
  if (query.length > MAX_QUERY_LENGTH) return new Response(null, { status: 400 });
  const found = await searchNotes(userId, query);
  if (found === "too-slow") return new Response(null, { status: 503 });
  return Response.json(found, { headers: { "cache-control": "private, no-store" } });
}
