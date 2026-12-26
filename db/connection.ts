import type { ConnectionOptions } from "node:tls";

const LOCAL_HOSTS = ["localhost", "127.0.0.1", "[::1]"];

/**
 * Turns DATABASE_URL into settings for the app and for drizzle-kit, so both connect the same way.
 *
 * A database on another computer is reached over the internet, so its connection must be encrypted
 * and the server must prove who it is with a certificate signed by DATABASE_CA_CERT. Without that,
 * `pg` would send everything as plain text and say nothing. The URL's own options, such as
 * `sslmode`, are ignored, because in `pg` they would replace these settings.
 */
export function connectionSettings(databaseUrl: string, caCert: string | undefined) {
  const url = parse(databaseUrl);
  return {
    // An IPv6 address has brackets in a URL, but not as a host.
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || 5432),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: decodeURIComponent(url.pathname.slice(1)),
    ssl: LOCAL_HOSTS.includes(url.hostname) ? false : verifiedTls(caCert),
  };
}

function parse(databaseUrl: string): URL {
  // The original error repeats the URL, which holds the password.
  if (!URL.canParse(databaseUrl)) {
    throw new Error(
      "DATABASE_URL is not a valid URL. Special characters in the password must be percent-encoded, such as %23 for #.",
    );
  }
  return new URL(databaseUrl);
}

function verifiedTls(caCert: string | undefined): ConnectionOptions {
  if (!caCert?.trim()) {
    throw new Error(
      "DATABASE_CA_CERT is not set. A database on another computer needs it. See docs/deployment.md.",
    );
  }
  return { ca: caCert, rejectUnauthorized: true };
}
