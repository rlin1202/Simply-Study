import { EMAIL_DOMAIN } from "./env";

import { randomUUID } from "node:crypto";
import { like } from "drizzle-orm";
import { vi } from "vitest";

import { db } from "@/db";
import { allowedEmails, user } from "@/db/schema";
import { auth } from "@/lib/auth";

/**
 * Drives the real sign-in flow through Better Auth's HTTP handler and the real database.
 * Only the calls to the provider's servers are faked.
 */

const ORIGIN = "http://localhost:3000";

export interface ProviderUser {
  id: number;
  email: string;
  verified: boolean;
}

export const newEmail = () => `${randomUUID()}@${EMAIL_DOMAIN}`;

export const newProviderUser = (overrides: Partial<ProviderUser> = {}): ProviderUser => ({
  id: Math.floor(Math.random() * 1e12),
  email: newEmail(),
  verified: true,
  ...overrides,
});

export async function invite(...emails: string[]) {
  await db.insert(allowedEmails).values(emails.map((email) => ({ email })));
}

export async function deleteTestUsers() {
  const pattern = `%@${EMAIL_DOMAIN}`;
  await db.delete(user).where(like(user.email, pattern));
  await db.delete(allowedEmails).where(like(allowedEmails.email, pattern));
}

/** Unsigned: Better Auth trusts it because it comes straight from Google over TLS. */
function googleIdToken({ id, email, verified }: ProviderUser) {
  const encode = (part: object) => Buffer.from(JSON.stringify(part)).toString("base64url");
  const claims = {
    iss: "https://accounts.google.com",
    aud: process.env.GOOGLE_CLIENT_ID,
    exp: Math.floor(Date.now() / 1000) + 3600,
    sub: String(id),
    email,
    email_verified: verified,
    name: "Test User",
  };
  return `${encode({ alg: "RS256" })}.${encode(claims)}.signature`;
}

function fakeProviderServers(person: ProviderUser) {
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    const { id, email, verified } = person;
    const tokens = { access_token: "provider-token", token_type: "bearer" };
    switch (url) {
      case "https://github.com/login/oauth/access_token":
        return Response.json(tokens);
      case "https://api.github.com/user":
        return Response.json({ id, login: "test-user", email });
      case "https://api.github.com/user/emails":
        return Response.json([{ email, verified, primary: true }]);
      case "https://oauth2.googleapis.com/token":
        return Response.json({ ...tokens, id_token: googleIdToken(person) });
      default:
        throw new Error(`Unexpected request to ${url}`);
    }
  });
}

/** Turns Set-Cookie headers into the Cookie header a browser would send next. */
const cookieHeader = (response: Response) =>
  response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .join("; ");

export function authRequest(path: string, options: { cookie?: string; body?: object } = {}) {
  return auth.handler(
    new Request(`${ORIGIN}/api/auth${path}`, {
      method: options.body ? "POST" : "GET",
      headers: {
        origin: ORIGIN,
        "content-type": "application/json",
        ...(options.cookie && { cookie: options.cookie }),
      },
      body: options.body && JSON.stringify(options.body),
    }),
  );
}

/** Signs in and returns where the browser ends up, plus its cookies. */
export async function signIn(provider: "google" | "github", person: ProviderUser) {
  fakeProviderServers(person);
  try {
    const start = await authRequest("/sign-in/social", {
      body: { provider, callbackURL: "/tasks" },
    });
    const { url } = (await start.json()) as { url: string };
    const state = new URL(url).searchParams.get("state");

    const callback = await authRequest(`/callback/${provider}?code=test-code&state=${state}`, {
      cookie: cookieHeader(start),
    });
    return {
      location: callback.headers.get("location") ?? "",
      cookie: cookieHeader(callback),
    };
  } finally {
    vi.unstubAllGlobals();
  }
}
