// Turns Codex's review summary comment into a "codex-review" commit status, so that a ruleset
// can require it. Codex itself posts comments only, which cannot block a merge.
//
// The state comes from a hidden marker that OpenAI does not document. Anything unexpected must
// therefore end in a missing or failing status, never in a passing one.

import { pathToFileURL } from "node:url";

const SUMMARY_MARKER = "<!-- codex-pull-request-review-summary -->";
const STATE_MARKER = /<!-- codex-review-state:v1 (\{.*?\}) -->/;

/**
 * Returns the status to publish, or null if the comment is not a review summary.
 * Throws if it is a summary that cannot be read.
 *
 * @param {string} body
 * @returns {{ sha: string, state: "pending" | "success" | "failure", description: string } | null}
 */
export function statusFromComment(body) {
  if (!body.startsWith(SUMMARY_MARKER)) return null;

  const match = STATE_MARKER.exec(body);
  if (!match) throw new Error("The Codex summary has no readable state. Did its format change?");
  const review = JSON.parse(match[1]).code_review;

  // A summary can also describe a security review only.
  if (!review?.commit_sha) return null;
  const sha = review.commit_sha;
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error("The Codex summary has an invalid commit.");

  if (review.status === "running") {
    return { sha, state: "pending", description: "Codex is reviewing this commit" };
  }
  if (review.status === "completed" && review.has_any_findings === false) {
    return { sha, state: "success", description: "Codex found no P0 or P1 problems" };
  }
  if (review.status === "completed" && review.has_any_findings === true) {
    return { sha, state: "failure", description: "Codex found problems. See its review comments" };
  }
  return { sha, state: "failure", description: "Codex did not finish its review" };
}

async function main() {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN, COMMENT_ID, RUN_URL } = process.env;

  /** @param {string} path @param {RequestInit} [init] */
  async function github(path, init) {
    const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${path}`);
    return response.json();
  }

  // Codex edits one comment as it works, and runs can start out of order. Reading the comment
  // now, instead of using the event's copy, means the last run always publishes the latest state.
  const comment = await github(`/issues/comments/${COMMENT_ID}`);
  const status = statusFromComment(comment.body);
  if (!status) {
    console.log("Not a code review summary. Nothing to publish.");
    return;
  }

  const { sha, ...fields } = status;
  await github(`/statuses/${sha}`, {
    method: "POST",
    body: JSON.stringify({ ...fields, context: "codex-review", target_url: RUN_URL }),
  });
  console.log(`codex-review is ${status.state} on ${sha}`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
