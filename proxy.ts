import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * "/" is Home for people who are signed in and the landing page for everyone else.
 *
 * This only looks whether there is a session cookie, not whether it is valid, so it needs no
 * database and protects nothing. Home still checks the session itself, and an old cookie leads
 * from there to the login page.
 */
export function proxy(request: NextRequest) {
  // A Server Action is a POST to the page it was started from, which must stay that page.
  const isPageLoad = request.method === "GET" || request.method === "HEAD";
  if (!isPageLoad || getSessionCookie(request)) return NextResponse.next();
  return NextResponse.rewrite(new URL("/landing", request.url));
}

export const config = { matcher: "/" };
