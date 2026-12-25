/** Codes that the sign-in flow puts in `/login?error=<code>`. Anything else gets the fallback. */
const MESSAGES = new Map([
  [
    "email_not_allowed",
    "This email hasn't been invited. Ask the owner to add it, or use another account.",
  ],
  [
    "email_not_verified",
    "Your email isn't verified. Verify it with Google or GitHub, then try again.",
  ],
  [
    "account_not_linked",
    "This email already signs in another way. Use the button you used last time.",
  ],
]);

const FALLBACK = "Sign-in didn't work. Please try again.";

/** The code comes from the URL, so it only selects a message and is never shown. */
export function loginErrorMessage(code: string | string[] | undefined): string | null {
  if (code === undefined) return null;
  return (typeof code === "string" && MESSAGES.get(code)) || FALLBACK;
}
