import { NextRequest } from "next/server";
import { expect, it } from "vitest";

import { proxy } from "@/proxy";

function visit(cookie = "", method = "GET") {
  const response = proxy(
    new NextRequest("https://study.example/?from=mail", { method, headers: { cookie } }),
  );
  const rewrittenTo = response.headers.get("x-middleware-rewrite");
  return rewrittenTo && new URL(rewrittenTo).pathname;
}

it("shows the landing page without a session cookie", () => {
  expect(visit()).toBe("/landing");
  expect(visit("theme=dark")).toBe("/landing");
});

// Browsers only accept the "__Secure-" name over https, so the live app uses the second one.
it.each(["better-auth.session_token", "__Secure-better-auth.session_token"])(
  "leaves Home alone with the cookie %s",
  (name) => {
    expect(visit(`${name}=token.signature`)).toBeNull();
  },
);

it("does not send a Server Action to another page", () => {
  expect(visit("", "POST")).toBeNull();
});
