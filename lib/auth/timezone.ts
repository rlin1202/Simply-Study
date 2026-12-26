export const TIMEZONE_COOKIE = "timezone";

const ONE_YEAR_SECONDS = 60 * 60 * 24 * 365;

/**
 * Browser only. Call it on the login page before starting sign-in: only the browser knows its
 * timezone, and the server needs it when it creates the profile.
 *
 * SameSite must be Lax. Strict cookies are not sent on the redirect back from Google or GitHub.
 */
export function rememberTimezone(): void {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  document.cookie = `${TIMEZONE_COOKIE}=${encodeURIComponent(timeZone)}; path=/; max-age=${ONE_YEAR_SECONDS}; samesite=lax`;
}

/** Turns text from the browser into a timezone that is safe to store. Null if it isn't one. */
export function readTimezone(value: unknown): string | null {
  // Intl also accepts offsets such as "+05:00", which ignore daylight saving time.
  if (typeof value !== "string" || !value || /^[+-]/.test(value)) return null;
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

/** Reads the cookie. The visitor controls it, so anything that isn't a timezone becomes "UTC". */
export const parseTimezone = (value: string | undefined): string => readTimezone(value) ?? "UTC";
