/** Codes this app reacts to. Anything else gets a general message. */
type AuthErrorCode =
  | "USERNAME_IS_ALREADY_TAKEN"
  | "EMAIL_NOT_VERIFIED"
  | "INVALID_TOKEN"
  | "TOO_MANY_REQUESTS"
  /** Offline, or the server is having a problem. The input may be fine. */
  | "UNREACHABLE"
  | "OTHER";

const KNOWN = new Set<string>(["USERNAME_IS_ALREADY_TAKEN", "EMAIL_NOT_VERIFIED", "INVALID_TOKEN"]);

/**
 * Sends a form to Better Auth's own endpoint. A Server Action would skip its rate limits, which
 * only run for requests to /api/auth. Returns null when it worked.
 */
export async function postAuth(path: string, body: object): Promise<AuthErrorCode | null> {
  try {
    const response = await fetch(`/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return null;
    if (response.status === 429) return "TOO_MANY_REQUESTS";
    if (response.status >= 500) return "UNREACHABLE";
    const { code } = (await response.json()) as { code?: string };
    return code && KNOWN.has(code) ? (code as AuthErrorCode) : "OTHER";
  } catch {
    // Offline, or an answer that is not JSON.
    return "UNREACHABLE";
  }
}

export const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a while, then try again.";
export const TRY_AGAIN = "That didn't work. Check your connection and try again.";

/**
 * Loads a page from the server instead of using Next's router, which may still hold pages from
 * before the visitor signed in.
 */
export function openPage(path: string): void {
  window.location.assign(path);
}
