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

/**
 * Turns the cookie into a timezone that is safe to store. The visitor controls the cookie, so
 * anything that is not a real IANA name becomes "UTC".
 */
export function parseTimezone(value: string | undefined): string {
  // Intl also accepts offsets such as "+05:00", which ignore daylight saving time.
  if (!value || /^[+-]/.test(value)) return "UTC";
  try {
    return new Intl.DateTimeFormat("en-US", { timeZone: value }).resolvedOptions().timeZone;
  } catch {
    return "UTC";
  }
}
