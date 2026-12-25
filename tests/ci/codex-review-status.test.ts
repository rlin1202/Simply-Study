import { describe, expect, it } from "vitest";

import { statusFromComment } from "../../.github/scripts/codex-review-status.mjs";

const SHA = "4fb0655337748aa79310c504bd275f2a5d5f88ce";

/** Builds a summary comment in the format Codex used in December 2026. */
function summary(review: Record<string, unknown>): string {
  const state = {
    code_review: {
      commit_sha: SHA,
      has_any_findings: null,
      has_unresolved_findings: null,
      status: "running",
      ...review,
    },
    security_review: { commit_sha: null, has_any_findings: null, status: null },
  };
  return [
    "<!-- codex-pull-request-review-summary -->",
    `<!-- codex-review-state:v1 ${JSON.stringify(state)} -->`,
    "",
    "<details>Codex Review Summary</details>",
  ].join("\n");
}

describe("statusFromComment", () => {
  it("passes only a finished review without findings", () => {
    const body = summary({ status: "completed", has_any_findings: false });
    expect(statusFromComment(body)).toMatchObject({ sha: SHA, state: "success" });
  });

  it("waits while the review is running", () => {
    expect(statusFromComment(summary({}))).toMatchObject({ sha: SHA, state: "pending" });
  });

  it.each([
    ["findings", { status: "completed", has_any_findings: true }],
    ["findings that were resolved without a new review", { status: "completed", has_any_findings: true, has_unresolved_findings: false }],
    ["an unknown result", { status: "completed", has_any_findings: null }],
    ["an unknown status", { status: "failed", has_any_findings: false }],
  ])("fails on %s", (_name, review) => {
    expect(statusFromComment(summary(review))).toMatchObject({ sha: SHA, state: "failure" });
  });

  it.each([
    ["another Codex comment", "<!-- codex-review-receipt:v1 -->\nDidn't find any major issues."],
    ["a summary quoted by someone else", `> ${summary({ status: "completed", has_any_findings: false })}`],
    ["a security review only", summary({ commit_sha: null, status: null })],
  ])("ignores %s", (_name, body) => {
    expect(statusFromComment(body)).toBeNull();
  });

  it.each([
    ["the state is missing", "<!-- codex-pull-request-review-summary -->\nReview complete"],
    ["the commit is invalid", summary({ commit_sha: "../main", status: "completed", has_any_findings: false })],
  ])("throws when %s", (_name, body) => {
    expect(() => statusFromComment(body)).toThrow();
  });
});
