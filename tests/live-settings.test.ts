import { rootCertificates } from "node:tls";

import { describe, expect, it } from "vitest";

import { findSettingProblems } from "@/lib/live-settings";

const POOLER = "aws-1-us-east-1.pooler.supabase.com:6543/postgres";
const GOOD = {
  DATABASE_URL: `postgresql://postgres.ref:p%23ss@${POOLER}`,
  DATABASE_CA_CERT: rootCertificates[0],
  BETTER_AUTH_SECRET: "x".repeat(44),
  BETTER_AUTH_URL: "https://simply-study.example",
  GMAIL_USER: "app@example.test",
  GMAIL_APP_PASSWORD: "abcd efgh ijkl mnop",
  CRON_SECRET: "s".repeat(44),
};

describe("findSettingProblems", () => {
  it("accepts complete settings", () => {
    expect(findSettingProblems(GOOD)).toEqual([]);
    const google = { GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" };
    expect(findSettingProblems({ ...GOOD, ...google })).toEqual([]);
    const resend = { GMAIL_USER: "", RESEND_API_KEY: "key", EMAIL_FROM: "app@example.test" };
    expect(findSettingProblems({ ...GOOD, ...resend })).toEqual([]);
  });

  it.each([
    ["DATABASE_URL", undefined],
    ["DATABASE_URL", "postgresql://postgres.ref:p#ss@" + POOLER],
    ["DATABASE_URL", `https://postgres.ref:pass@${POOLER}`],
    ["DATABASE_URL", `postgresql://postgres.ref@${POOLER}`],
    ["DATABASE_URL", "postgresql://postgres:postgres@localhost:55432/study_tool"],
    ["DATABASE_URL", "postgresql://postgres:pass@db.ref.supabase.co:5432/postgres"],
    ["DATABASE_CA_CERT", ""],
    ["DATABASE_CA_CERT", `"${rootCertificates[0]}"`],
    ["DATABASE_CA_CERT", rootCertificates[0].slice(0, 300)],
    ["BETTER_AUTH_SECRET", ""],
    ["BETTER_AUTH_SECRET", "too short"],
    ["BETTER_AUTH_URL", undefined],
    ["CRON_SECRET", undefined],
    ["CRON_SECRET", "short"],
    ["CRON_SECRET", "s".repeat(44) + "\n"],
    ["BETTER_AUTH_URL", "simply-study.example"],
    ["BETTER_AUTH_URL", "http://localhost:3000"],
    ["BETTER_AUTH_URL", "https://simply-study.example/"],
    ["GMAIL_USER", ""],
    ["GOOGLE_CLIENT_ID", "only one of the two"],
    ["GITHUB_CLIENT_SECRET", "only one of the two"],
  ])("names %s when it is %j", (name, value) => {
    const problems = findSettingProblems({ ...GOOD, [name]: value });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain(name);
    // Build logs can be shared, so a message never repeats a value.
    if (value) expect(problems[0]).not.toContain(value);
  });
});
