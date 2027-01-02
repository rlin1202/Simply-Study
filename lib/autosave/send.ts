import type { SaveAnswer } from "./types";

const TIMEOUT_MS = 15_000;
// Browsers refuse a keepalive request with more than 64 KiB.
const KEEPALIVE_LIMIT_BYTES = 60_000;

/**
 * Sends an autosave to a route handler. Rejects when the answer is unknown: offline, too slow or
 * a server error.
 *
 * This is not a Server Action on purpose. The browser runs those one after another and holds
 * navigation back for them, and their ids change with every deployment, so a tab that stayed
 * open could never save again.
 */
export async function sendAutosave<Draft>(
  url: string,
  baseVersion: number,
  draft: Draft,
  /** Whose text it is, and what a new one needs: its day and focus session, or its folder. */
  context: { owner: string; day?: string; folder?: string; session?: string },
): Promise<SaveAnswer<Draft>> {
  const { owner, day, folder, session } = context;
  const body = new TextEncoder().encode(
    JSON.stringify({ baseVersion, draft, owner, day, folder, session }),
  );
  const response = await fetch(url, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body,
    // Lets the save finish when the tab is closed right after typing.
    keepalive: body.byteLength <= KEEPALIVE_LIMIT_BYTES,
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (response.ok) return response.json();
  if (response.status === 401) return { status: "signed-out" };
  if (response.status === 400 || response.status === 413) return { status: "rejected" };
  throw new Error(`Autosave failed with status ${response.status}`);
}
