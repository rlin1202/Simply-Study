// Waits until the live app runs the given commit, then asks whether it works. Wrong settings on
// Vercel don't fail a build, so only the live app can tell.

import { pathToFileURL } from "node:url";

/** Vercel usually needs about 2 minutes to build. */
const WAIT_MS = 15 * 60_000;
const PAUSE_MS = 10_000;
/** One failure can be a hiccup. This many in a row are not. */
const MAX_FAILURES = 3;
const REQUEST_TIMEOUT_MS = 30_000;
const NO_COMMIT =
  'The live app doesn\'t say which commit it runs. Turn on "Automatically expose System Environment Variables" in the settings on Vercel, then redeploy.';

/**
 * @typedef {{ status: number, body: { ok?: unknown, commit?: unknown } | null }} Answer
 *   Status 0 means that no answer came.
 */

/**
 * Judges one answer of /api/health. Until the new commit answers, the old version is still live,
 * and says nothing about this deploy.
 *
 * @param {Answer} health
 * @param {string} commit
 * @returns {"waiting" | "working" | "failing"}
 */
export function judge({ status, body }, commit) {
  if (body?.commit !== commit) return "waiting";
  return status === 200 && body.ok === true ? "working" : "failing";
}

/**
 * @param {{
 *   commit: string,
 *   get: (path: string) => Promise<Answer>,
 *   pause: () => Promise<void>,
 *   now?: () => number,
 * }} options
 * @returns {Promise<string | null>} What is wrong, or null if the new version works.
 */
export async function checkLive({ commit, get, pause, now = Date.now }) {
  // Time instead of a number of tries, because a request without an answer takes long itself.
  const deadline = now() + WAIT_MS;
  let failures = 0;
  let problem = "The new version didn't go live in time. Look at the deployment on Vercel.";
  for (; now() < deadline; await pause()) {
    const health = await get("/api/health");
    const verdict = judge(health, commit);
    if (verdict === "waiting") {
      if (health.body?.commit === null) problem = NO_COMMIT;
      continue;
    }

    if (verdict === "failing") {
      problem = "The new version is live, but it can't reach its database.";
    } else {
      // Fails if the settings for signing in are missing or malformed.
      const { status } = await get("/api/auth/ok");
      if (status === 200) return null;
      problem = `The new version is live, but signing in doesn't work (HTTP ${status}).`;
    }
    if (++failures >= MAX_FAILURES) return problem;
  }
  return problem;
}

async function main() {
  const { LIVE_URL, COMMIT } = process.env;
  if (!LIVE_URL || !COMMIT) throw new Error("LIVE_URL and COMMIT must be set");

  const problem = await checkLive({
    commit: COMMIT,
    pause: () => new Promise((resolve) => setTimeout(resolve, PAUSE_MS)),
    get: async (path) => {
      try {
        const response = await fetch(new URL(path, LIVE_URL), {
          signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
        });
        const body = await response.json().catch(() => null);
        console.log(`${path}: HTTP ${response.status}`);
        return { status: response.status, body };
      } catch (error) {
        console.log(`${path}: no answer (${error.name})`);
        return { status: 0, body: null };
      }
    },
  });
  if (problem) {
    console.log(`::error::${problem} Vercel's log has the reason, and Instant Rollback undoes the release.`);
    process.exitCode = 1;
  } else {
    console.log("The new version is live and works.");
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) await main();
