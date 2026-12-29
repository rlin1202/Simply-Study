import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canSendEmail, EmailServiceDown, sendEmail } from "@/lib/email/send";

const EMAIL = {
  to: "ada@example.test",
  subject: "Hello",
  text: "https://secret.example/token",
  html: "<p>Hello in HTML</p>",
};

let printed: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  printed = vi.spyOn(console, "info").mockImplementation(() => {});
  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("EMAIL_FROM", "");
  vi.stubEnv("GMAIL_USER", "");
  vi.stubEnv("GMAIL_APP_PASSWORD", "");
  vi.stubEnv("VERCEL", "");
  vi.stubEnv("BETTER_AUTH_URL", "http://localhost:3000");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("without email settings", () => {
  it("prints the email on a local server", async () => {
    expect(canSendEmail()).toBe(true);
    await sendEmail(EMAIL);
    expect(printed).toHaveBeenCalledWith(expect.stringContaining(EMAIL.text));
  });

  it.each([
    { BETTER_AUTH_URL: "https://study.example" },
    { BETTER_AUTH_URL: "" },
    { VERCEL: "1" },
  ])("is off online and never prints a link: %j", async (env) => {
    for (const [name, value] of Object.entries(env)) vi.stubEnv(name, value);

    expect(canSendEmail()).toBe(false);
    await expect(sendEmail(EMAIL)).rejects.toThrow("not set");
    expect(printed).not.toHaveBeenCalled();
  });

  it("refuses sign-up and password sign-in online", async () => {
    vi.stubEnv("BETTER_AUTH_URL", "https://study.example");
    vi.stubEnv("BETTER_AUTH_SECRET", "test-only-secret-that-is-long-enough-0123456789");
    vi.resetModules();
    const { auth } = await import("@/lib/auth");

    const post = (path: string, body: object) =>
      auth.handler(
        new Request(`https://study.example/api/auth${path}`, {
          method: "POST",
          headers: { origin: "https://study.example", "content-type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
    const person = {
      firstName: "Ada",
      lastName: "Lovelace",
      name: "Ada Lovelace",
      username: "ada_offline",
      email: "offline@example.test",
      password: "correct horse battery",
    };

    expect((await post("/sign-up/email", person)).status).toBe(400);
    expect((await post("/sign-in/email", person)).status).toBe(400);
  });
});

describe("with Resend settings", () => {
  const request = vi.fn();
  beforeEach(() => {
    vi.stubEnv("RESEND_API_KEY", "key");
    vi.stubEnv("EMAIL_FROM", "Simply Study <hello@study.example>");
    vi.stubGlobal("fetch", request);
    request.mockReset();
  });

  it("sends through Resend and prints nothing", async () => {
    request.mockResolvedValue(Response.json({ id: "1" }));
    await sendEmail(EMAIL);

    const [url, init] = request.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    expect(init.headers.authorization).toBe("Bearer key");
    expect(JSON.parse(init.body)).toMatchObject({
      to: [EMAIL.to],
      text: EMAIL.text,
      html: EMAIL.html,
    });
    expect(printed).not.toHaveBeenCalled();
  });

  it("is used before Gmail", async () => {
    vi.stubEnv("GMAIL_USER", "app@gmail.example");
    vi.stubEnv("GMAIL_APP_PASSWORD", "abcd");
    request.mockResolvedValue(Response.json({ id: "1" }));
    await sendEmail(EMAIL);
    expect(request).toHaveBeenCalledOnce();
  });

  it("reports a refusal without the address", async () => {
    request.mockResolvedValue(new Response(EMAIL.to, { status: 403 }));
    await expect(sendEmail(EMAIL)).rejects.toThrow(/^Resend refused the email \(403\)\.$/);
  });

  it.each([
    [400, false],
    [422, false],
    [403, true],
    [429, true],
    [500, true],
  ])("tells one bad email (400, 422) apart from a service that is down: %i", async (status, isDown) => {
    request.mockResolvedValue(new Response("", { status }));
    const error = await sendEmail(EMAIL).catch((reason) => reason);
    expect(error instanceof EmailServiceDown).toBe(isDown);
  });

  it("counts no answer as down", async () => {
    request.mockRejectedValue(new TypeError(`fetch failed for ${EMAIL.to}`));
    const error = await sendEmail(EMAIL).catch((reason) => reason);
    expect(error).toBeInstanceOf(EmailServiceDown);
    expect(`${error.stack}`).not.toContain(EMAIL.to);
  });
});
