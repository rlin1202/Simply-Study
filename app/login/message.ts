/** Codes that Better Auth puts in `/login?error=<code>`. Anything else gets the fallback. */
const ERRORS = new Map([
  [
    "email_not_verified",
    "Your email isn't verified. Verify it with Google or GitHub, then try again.",
  ],
  ["account_not_linked", "This email already has an account. Sign in the way you did before."],
  [
    "TOKEN_EXPIRED",
    "That link has expired. Sign in with your password and we'll email you a new one.",
  ],
  ["INVALID_TOKEN", "That link doesn't work anymore. Use the newest one, or sign up again."],
  // Not from Better Auth, but from our own signOut().
  [
    "SIGN_OUT_INCOMPLETE",
    "You're signed out in this browser, but the server couldn't end the session. Later, sign in and choose \"Sign out all\" in Settings, under Account.",
  ],
  ["USER_NOT_FOUND", "That sign-up has expired. Please sign up again."],
]);

const FALLBACK = "Sign-in didn't work. Please try again.";

type SearchParams = Record<string, string | string[] | undefined>;

/** What to say above the form. The URL only selects a message, and its text is never shown. */
export function loginMessage(params: SearchParams): { isError: boolean; text: string } | null {
  const { error, verified, reset } = params;
  // Checked first, because a link that failed has both `verified` and `error`.
  if (error !== undefined) {
    return { isError: true, text: (typeof error === "string" && ERRORS.get(error)) || FALLBACK };
  }
  if (verified) return { isError: false, text: "Your email is confirmed. You can sign in now." };
  if (reset) return { isError: false, text: "Your password is changed. Sign in with the new one." };
  return null;
}
