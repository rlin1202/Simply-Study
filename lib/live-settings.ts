import { X509Certificate } from "node:crypto";

import { connectionSettings } from "../db/connection";

type Env = Record<string, string | undefined>;

/**
 * Finds settings of the live app that are missing or malformed, before a build with them goes
 * live. It never repeats a value, because the messages end up in the build log.
 *
 * It can't know that a well-formed password or host is wrong. The live check does that.
 */
export function findSettingProblems(env: Env): string[] {
  return [
    databaseProblem(env),
    certificateProblem(env),
    ...signInProblems(env),
    emailProblem(env),
    jobProblem(env),
    pairProblem(env, "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET"),
    pairProblem(env, "GITHUB_CLIENT_ID", "GITHUB_CLIENT_SECRET"),
  ].filter((problem) => problem !== null);
}

function databaseProblem({ DATABASE_URL }: Env): string | null {
  if (!DATABASE_URL) return "DATABASE_URL is not set.";
  let settings: ReturnType<typeof connectionSettings>;
  try {
    // The certificate has its own check, so any text will do here.
    settings = connectionSettings(DATABASE_URL, "-");
  } catch {
    return "DATABASE_URL is not a valid URL. Percent-encode special characters in the password, such as %23 for #.";
  }
  if (!/^postgres(ql)?:/.test(DATABASE_URL)) return "DATABASE_URL must start with postgresql://.";
  if (!settings.user || !settings.password || !settings.database) {
    return "DATABASE_URL needs a user, a password and a database name.";
  }
  if (settings.ssl === false) return "DATABASE_URL points to this computer, not to the live database.";
  if (/^db\..+\.supabase\.co$/.test(settings.host)) {
    return "DATABASE_URL is Supabase's direct connection, which Vercel can't reach. Use the Transaction pooler.";
  }
  return null;
}

function certificateProblem({ DATABASE_CA_CERT }: Env): string | null {
  if (!DATABASE_CA_CERT?.trim()) return "DATABASE_CA_CERT is not set.";
  try {
    new X509Certificate(DATABASE_CA_CERT);
    return null;
  } catch {
    return "DATABASE_CA_CERT is not a readable certificate. Paste the whole file, without quotes.";
  }
}

function signInProblems({ BETTER_AUTH_SECRET, BETTER_AUTH_URL }: Env): string[] {
  const problems: string[] = [];
  if ((BETTER_AUTH_SECRET ?? "").length < 32) {
    problems.push("BETTER_AUTH_SECRET is not set or shorter than 32 characters.");
  }
  const url = URL.canParse(BETTER_AUTH_URL ?? "") ? new URL(BETTER_AUTH_URL!) : null;
  if (url?.protocol !== "https:" || url.origin !== BETTER_AUTH_URL) {
    problems.push("BETTER_AUTH_URL must be the app's address, such as https://example.com, without a slash at the end.");
  }
  return problems;
}

/** Without a way to send email, accounts with a password are switched off. */
function emailProblem(env: Env): string | null {
  const hasGmail = env.GMAIL_USER && env.GMAIL_APP_PASSWORD;
  const hasResend = env.RESEND_API_KEY && env.EMAIL_FROM;
  if (hasGmail || hasResend) return null;
  return "Email is not set up. Set GMAIL_USER and GMAIL_APP_PASSWORD, or RESEND_API_KEY and EMAIL_FROM.";
}

/** Without it, the settings page would offer a morning email that never comes. */
function jobProblem({ CRON_SECRET }: Env): string | null {
  if (/^[\x21-\x7e]{16,}$/.test(CRON_SECRET ?? "")) return null;
  return "CRON_SECRET must have at least 16 letters or digits, without spaces.";
}

/** Having neither is fine: that provider is then switched off. */
function pairProblem(env: Env, id: string, secret: string): string | null {
  if (Boolean(env[id]) === Boolean(env[secret])) return null;
  return `${id} and ${secret} must be set together.`;
}
