import { describe, expect, it } from "vitest";

import { connectionSettings } from "@/db/connection";

const LIVE = "postgresql://postgres.ref:p%23ss@aws-1-us-east-1.pooler.supabase.com:6543/postgres";
const CA = "-----BEGIN CERTIFICATE-----";

describe("connectionSettings", () => {
  it("reads every part of the URL and decodes the password", () => {
    expect(connectionSettings(LIVE, CA)).toMatchObject({
      host: "aws-1-us-east-1.pooler.supabase.com",
      port: 6543,
      user: "postgres.ref",
      password: "p#ss",
      database: "postgres",
    });
  });

  it("checks the certificate of a server on another computer", () => {
    expect(connectionSettings(LIVE, CA).ssl).toEqual({ ca: CA, rejectUnauthorized: true });
  });

  it.each(["disable", "no-verify", "require"])(
    "does not let sslmode=%s in the URL weaken the check",
    (mode) => {
      const { ssl } = connectionSettings(`${LIVE}?sslmode=${mode}`, CA);
      expect(ssl).toEqual({ ca: CA, rejectUnauthorized: true });
    },
  );

  it.each([undefined, "", " \n"])("refuses another computer without a certificate (%j)", (ca) => {
    expect(() => connectionSettings(LIVE, ca)).toThrow("DATABASE_CA_CERT");
  });

  it.each(["localhost", "127.0.0.1", "[::1]"])("needs no certificate on %s", (host) => {
    const url = `postgresql://postgres:postgres@${host}:55432/study_tool`;
    expect(connectionSettings(url, undefined).ssl).toBe(false);
  });

  it("drops the brackets of an IPv6 address, which pg would look up as a name", () => {
    const url = "postgresql://postgres:postgres@[::1]:55432/study_tool";
    expect(connectionSettings(url, undefined).host).toBe("::1");
  });

  it("is not fooled by a host that only starts with localhost", () => {
    const url = "postgresql://postgres:postgres@localhost.example.com/study_tool";
    expect(() => connectionSettings(url, undefined)).toThrow("DATABASE_CA_CERT");
  });

  it("does not repeat the password when the URL is invalid", () => {
    const bad = "postgresql://postgres:secret#1@example.com:5432/postgres";
    expect(() => connectionSettings(bad, CA)).toThrow(/^(?!.*secret).*percent-encoded/);
  });
});
