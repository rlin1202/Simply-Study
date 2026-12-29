import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createSecureContext, rootCertificates, TLSSocket } from "node:tls";

import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/*
 * Settings that only exist on the live app can be wrong there while everything else passes. Each
 * case here has happened, or nearly did. The app must notice it, and say it without details.
 */

let folder: string;
let certificate: string;
let key: string;
let server: Server;
let port: number;
/** What the stand-in for the live database does with a new connection. */
let answer: "tls" | "nothing";
const sockets = new Set<Socket>();

beforeAll(async () => {
  folder = mkdtempSync(join(tmpdir(), "live-settings-"));
  // Like Supabase's: signed by nobody that computers trust by default.
  execFileSync(
    "openssl",
    [
      ..."req -x509 -newkey rsa:2048 -nodes -days 1 -subj /CN=0.0.0.0".split(" "),
      ..."-addext subjectAltName=IP:0.0.0.0 -keyout key.pem -out cert.pem".split(" "),
    ],
    { cwd: folder, stdio: "ignore" },
  );
  certificate = readFileSync(join(folder, "cert.pem"), "utf8");
  key = readFileSync(join(folder, "key.pem"), "utf8");

  server = createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    if (answer === "nothing") return;
    // Postgres answers "S" when it accepts TLS, and the handshake follows.
    socket.once("data", () => {
      socket.write("S");
      const secureContext = createSecureContext({ cert: certificate, key });
      const secure = new TLSSocket(socket, { isServer: true, secureContext });
      secure.on("error", () => {});
      // The client trusts the certificate. That is as far as these tests go.
      secure.on("data", () => secure.destroy());
    });
  });
  // Reached as 0.0.0.0, because the app needs no certificate for 127.0.0.1.
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  port = (server.address() as AddressInfo).port;
});
afterAll(() => {
  sockets.forEach((socket) => socket.destroy());
  server.close();
  rmSync(folder, { recursive: true });
});

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  answer = "tls";
  log = vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

/** Starts the app's database code with these settings and asks /api/health. */
async function health(databaseUrl: string, caCert: string) {
  vi.stubEnv("DATABASE_URL", databaseUrl);
  vi.stubEnv("DATABASE_CA_CERT", caCert);
  vi.stubEnv("VERCEL_GIT_COMMIT_SHA", "abc123");
  vi.resetModules();
  const { GET } = await import("@/app/api/health/route");
  const response = await GET();
  return { status: response.status, body: await response.json() };
}

const standIn = () => `postgresql://postgres:secret@0.0.0.0:${port}/postgres`;
const DOWN = { status: 503, body: { ok: false, commit: "abc123" } };

describe("/api/health", () => {
  it("works with the right settings", async () => {
    expect(await health(process.env.DATABASE_URL!, "")).toEqual({
      status: 200,
      body: { ok: true, commit: "abc123" },
    });
  });

  it("notices a host that doesn't exist", async () => {
    const url = "postgresql://postgres:secret@db.invalid:6543/postgres";
    expect(await health(url, certificate)).toEqual(DOWN);
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/ENOTFOUND|EAI_AGAIN/));
  });

  it("notices a certificate from someone else", async () => {
    expect(await health(standIn(), rootCertificates[0])).toEqual(DOWN);
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("self-signed certificate"));
  });

  it.each([
    ["quotes around it", (cert: string) => `"${cert}"`],
    ["a missing first line", (cert: string) => cert.split("\n").slice(1).join("\n")],
    ["its end cut off", (cert: string) => cert.slice(0, 300)],
  ])("notices a certificate with %s", async (_, damage) => {
    expect(await health(standIn(), damage(certificate))).toEqual(DOWN);
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringMatching(/certificate|PEM/i));
  });

  it("accepts the right certificate, so the cases above fail for the right reason", async () => {
    // The stand-in hangs up after the handshake, which is a different error.
    expect(await health(standIn(), certificate)).toEqual(DOWN);
    expect(log).toHaveBeenCalledWith(expect.any(String), "Connection terminated unexpectedly");
  });

  it("gives up on a database that never answers", { timeout: 15_000 }, async () => {
    answer = "nothing";
    expect(await health(standIn(), certificate)).toEqual(DOWN);
    expect(log).toHaveBeenCalledWith(expect.any(String), expect.stringContaining("timeout"));
  });
});
