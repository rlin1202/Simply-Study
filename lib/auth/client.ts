/** Codes this app reacts to. Anything else gets a general message. */
type AuthErrorCode =
  | "USERNAME_IS_ALREADY_TAKEN"
  | "EMAIL_NOT_VERIFIED"
  | "INVALID_TOKEN"
  | "TOO_MANY_REQUESTS"
  /** The app was opened at an address that is not BETTER_AUTH_URL, such as one of Vercel's. */
  | "INVALID_ORIGIN"
  /** Offline, or the server is having a problem. The input may be fine. */
  | "UNREACHABLE"
  | "OTHER";

const KNOWN = new Set<string>([
  "USERNAME_IS_ALREADY_TAKEN",
  "EMAIL_NOT_VERIFIED",
  "INVALID_TOKEN",
  "INVALID_ORIGIN",
]);

type Answer<Data> = { error: AuthErrorCode; data?: undefined } | { error: null; data: Data };

/**
 * Sends a form to Better Auth's own endpoint. A Server Action would skip its rate limits, which
 * only run for requests to /api/auth. Returns null when it worked.
 */
export async function postAuth(path: string, body: object): Promise<AuthErrorCode | null> {
  return (await requestAuth(path, body)).error;
}

/** Asks for the sign-in page of Google or GitHub. The server also sets the state cookie. */
export function requestSignInUrl(provider: string): Promise<Answer<{ url: string }>> {
  return requestAuth("/sign-in/social", {
    provider,
    callbackURL: "/",
    errorCallbackURL: "/login",
  });
}

async function requestAuth<Data>(path: string, body: object): Promise<Answer<Data>> {
  try {
    const response = await fetch(`/api/auth${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (response.ok) return { error: null, data: (await response.json()) as Data };
    if (response.status === 429) return { error: "TOO_MANY_REQUESTS" };
    if (response.status >= 500) return { error: "UNREACHABLE" };
    const { code } = (await response.json()) as { code?: string };
    return { error: code && KNOWN.has(code) ? (code as AuthErrorCode) : "OTHER" };
  } catch {
    // Offline, or an answer that is not JSON.
    return { error: "UNREACHABLE" };
  }
}

export const TOO_MANY_ATTEMPTS = "Too many attempts. Wait a while, then try again.";
export const TRY_AGAIN = "That didn't work. Check your connection and try again.";
export const WRONG_ADDRESS =
  "Signing in doesn't work at this address. Open the app at its usual address and try again.";

/** The text for a problem that has nothing to do with what was typed. */
export function authProblem(error: AuthErrorCode): string {
  if (error === "TOO_MANY_REQUESTS") return TOO_MANY_ATTEMPTS;
  if (error === "INVALID_ORIGIN") return WRONG_ADDRESS;
  return TRY_AGAIN;
}

/**
 * Loads a page from the server instead of using Next's router, which may still hold pages from
 * before the visitor signed in.
 */
export function openPage(path: string): void {
  window.location.assign(path);
}
