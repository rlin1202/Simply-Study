import { createServer, type AddressInfo, type Server } from "node:net";
import { createInterface } from "node:readline";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { canSendEmail, EmailServiceDown, sendEmail } from "@/lib/email/send";

const EMAIL = {
  to: "ada@example.test",
  subject: "Hello",
  text: "https://secret.example/token",
  html: "<p>Hello in HTML</p>",
};

const smtp = vi.hoisted(() => ({ port: 0, options: {} as Record<string, unknown> }));

// Keeps the real client, but leads it to the server below, which has no certificate.
vi.mock("nodemailer", async (original) => {
  const { createTransport } = await original<typeof import("nodemailer")>();
  return {
    createTransport: (options: object) => {
      smtp.options = { ...options };
      const local = { host: "127.0.0.1", port: smtp.port, secure: false, ignoreTLS: true };
      return createTransport({ ...options, ...local });
    },
  };
});

let server: Server;
let received: string[];
/** Answers that replace the normal one, by the first word of the command. */
let answers: Record<string, string>;

/** Just enough of an SMTP server to accept one email. */
beforeEach(async () => {
  received = [];
  answers = {};
  server = createServer((socket) => {
    const reply = (line: string) => socket.write(`${line}\r\n`);
    let inMessage = false;
    reply("220 ready");
    createInterface({ input: socket }).on("line", (line) => {
      received.push(line);
      if (inMessage) {
        if (line !== ".") return;
        inMessage = false;
        return reply("250 accepted");
      }
      const command = line.split(" ")[0].toUpperCase();
      if (answers[command]) return reply(answers[command]);
      if (command === "EHLO") return reply("250-hello\r\n250 AUTH PLAIN");
      if (command === "AUTH") return reply("235 signed in");
      if (command === "DATA") {
        inMessage = true;
        return reply("354 go on");
      }
      reply("250 ok");
    });
    socket.on("error", () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  smtp.port = (server.address() as AddressInfo).port;

  vi.stubEnv("RESEND_API_KEY", "");
  vi.stubEnv("EMAIL_FROM", "");
  vi.stubEnv("GMAIL_USER", "app@gmail.example");
  vi.stubEnv("GMAIL_APP_PASSWORD", "abcd efgh ijkl mnop");
  vi.stubEnv("BETTER_AUTH_URL", "https://study.example");
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => server.close(resolve));
});

describe("with Gmail settings", () => {
  it("switches password accounts on online, but only with both settings", () => {
    expect(canSendEmail()).toBe(true);
    vi.stubEnv("GMAIL_APP_PASSWORD", "");
    expect(canSendEmail()).toBe(false);
  });

  it("signs in without the password's spaces and sends the email", async () => {
    await sendEmail(EMAIL);

    const login = received.find((line) => line.startsWith("AUTH PLAIN "))!.split(" ")[2];
    expect(atob(login)).toBe("\0app@gmail.example\0abcdefghijklmnop");
    expect(received).toContain(`RCPT TO:<${EMAIL.to}>`);
    expect(received).toContain("From: Simply Study <app@gmail.example>");
    expect(received).toContain(EMAIL.text);
    expect(received).toContain(EMAIL.html);
  });

  it("connects to Gmail with encryption from the start", async () => {
    await sendEmail(EMAIL);
    expect(smtp.options).toMatchObject({ host: "smtp.gmail.com", port: 465, secure: true });
  });

  it.each([
    ["a refused sign-in", { AUTH: `535 5.7.8 ${EMAIL.to}` }, /^Gmail refused the sign-in \(535\)/, true],
    ["the daily limit", { RCPT: `550 5.4.5 ${EMAIL.to}` }, /^Gmail's daily sending limit/, true],
    ["any other refusal", { RCPT: `550 5.1.1 ${EMAIL.to}` }, /^Gmail didn't send .* \(550\)\.$/, false],
  ])("explains %s without the address", async (_name, refusal, message, isDown) => {
    answers = refusal;
    const error: Error = await sendEmail(EMAIL).then(
      () => expect.unreachable(),
      (reason) => reason,
    );
    expect(error.message).toMatch(message);
    expect(error instanceof EmailServiceDown).toBe(isDown);
    expect(`${error.stack}`).not.toContain(EMAIL.to);
    expect(error.cause).toBeUndefined();
  });

  it("counts an unreachable server as down", async () => {
    smtp.port = 1;
    await expect(sendEmail(EMAIL)).rejects.toThrow(EmailServiceDown);
  });
});
