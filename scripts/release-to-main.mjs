// Sends staging to production with no person in the loop (release.yml runs it).
// It takes the newest staging commit whose "CI tests" passed, cuts
// release/auto-<time> from it and opens one PR into main with auto-merge on.
// GitHub merges that PR when its required checks ("Guards" and "CI tests") pass,
// and the merge starts the production deploy. Copied from login-adventistbot.
//
//   node scripts/release-to-main.mjs            do it
//   node scripts/release-to-main.mjs --dry-run  only print what it would do
//
// Needs GH_TOKEN with push and PR rights on the repo, and git with origin set.
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

/** Staging only runs "CI tests" on push; a PR into main also runs "Guards". */
export const STAGING_CHECKS = ["CI tests"];
export const RELEASE_CHECKS = ["Guards", "CI tests"];
export const BLOCKED_ISSUE = "Release is blocked";

/**
 * @typedef {"success" | "failure" | "pending" | "missing"} CheckState
 * @typedef {{ number: number, headSha: string, checks: CheckState }} OpenRelease
 * @typedef {{ stagingSha: string, stagingOnMain: boolean, stagingChecks: CheckState, openRelease: OpenRelease | null }} ReleaseState
 * @typedef {{ action: "nothing-new" | "wait" | "turn-on-auto-merge" | "report" | "replace" | "cut", reason: string }} ReleaseDecision
 */

/** @param {ReleaseState} state @returns {ReleaseDecision} */
export function decideRelease(state) {
  const open = state.openRelease;
  if (open) {
    if (open.checks === "pending" || open.checks === "missing") {
      return { action: "wait", reason: `release PR #${open.number} is still testing; auto-merge sends it live when it passes` };
    }
    if (open.checks === "success") {
      return { action: "turn-on-auto-merge", reason: `release PR #${open.number} passed but is still open` };
    }
    if (open.headSha !== state.stagingSha && state.stagingChecks === "success") {
      return { action: "replace", reason: `release PR #${open.number} failed and staging has moved on to a green commit` };
    }
    return { action: "report", reason: `release PR #${open.number} failed a required check and staging has no newer green commit` };
  }
  if (state.stagingOnMain) return { action: "nothing-new", reason: "main already has everything on staging" };
  if (state.stagingChecks === "success") return { action: "cut", reason: "staging has green commits that main lacks" };
  if (state.stagingChecks === "failure") {
    return { action: "wait", reason: `"CI tests" failed on the staging tip; the "staging is red" issue tracks it` };
  }
  return { action: "wait", reason: `"CI tests" has not finished on the staging tip` };
}

/** Several runs of one check can sit on a commit; the newest one counts. */
export function readCheckState(runs) {
  if (runs.length === 0) return "missing";
  const newest = [...runs].sort((a, b) => String(b.startedAt ?? "").localeCompare(String(a.startedAt ?? "")))[0];
  if (newest.status !== "completed" && newest.status !== "COMPLETED") return "pending";
  return String(newest.conclusion).toLowerCase() === "success" ? "success" : "failure";
}

/**
 * One state for several required checks: any failure fails, then any
 * unfinished or missing check waits, and only all green is green.
 * @param {CheckState[]} states @returns {CheckState}
 */
export function combineCheckStates(states) {
  if (states.includes("failure")) return "failure";
  if (states.includes("missing")) return "missing";
  if (states.includes("pending")) return "pending";
  return "success";
}

/** @param {{ name: string, status: string, conclusion: string | null, startedAt?: string }[]} runs @param {string[]} names */
export function readChecks(runs, names) {
  return combineCheckStates(names.map((name) => readCheckState(runs.filter((check) => check.name === name))));
}

export function getReleaseBranchName(now) {
  const stamp = now.toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-");
  return `release/auto-${stamp}`;
}

function run(command, args, options = {}) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], ...options }).trim();
}

function getJson(args) {
  return JSON.parse(run("gh", args));
}

function readStagingChecks(repository, sha) {
  const runs = getJson(["api", `repos/${repository}/commits/${sha}/check-runs?per_page=100`]).check_runs;
  return readChecks(runs.map((check) => ({ name: check.name, status: check.status, conclusion: check.conclusion, startedAt: check.started_at })), STAGING_CHECKS);
}

function isAncestor(sha, ref, repo) {
  try {
    run("git", ["merge-base", "--is-ancestor", sha, ref], { cwd: repo });
    return true;
  } catch {
    return false;
  }
}

/**
 * The release PR this script opened, if one is open. Anyone can open a PR into main from a
 * branch named release/..., and auto-merge with RELEASE_TOKEN would send it to production on
 * its own checks, so only a PR opened with this token, from this repo, whose head is a staging
 * commit counts. Every other release/ PR is left alone.
 */
function readOpenRelease(repository, repo, login) {
  const pulls = getJson(["pr", "list", "-R", repository, "--base", "main", "--state", "open", "--json", "number,headRefName,headRefOid,isCrossRepository,author,statusCheckRollup"]);
  const refusal = (pull) => {
    if (pull.author?.login !== login) return `it was opened by ${pull.author?.login}, not ${login}`;
    if (pull.isCrossRepository) return "its branch is in a fork";
    if (!isAncestor(pull.headRefOid, "origin/staging", repo)) return `its head ${pull.headRefOid.slice(0, 8)} is not on staging`;
    return null;
  };
  let release = null;
  for (const pull of pulls.filter((candidate) => candidate.headRefName.startsWith("release/"))) {
    const reason = refusal(pull);
    if (reason) console.log(`leaving PR #${pull.number} alone: ${reason}`);
    else release ??= pull;
  }
  if (!release) return null;
  return { number: release.number, headSha: release.headRefOid, checks: readChecks(release.statusCheckRollup, RELEASE_CHECKS) };
}

function listChanges(range) {
  return run("git", ["log", "--first-parent", "--format=- %s (%an)", range]);
}

function reportBlocked(repository, message) {
  const issue = run("gh", ["issue", "list", "-R", repository, "--state", "open", "--search", `"${BLOCKED_ISSUE}" in:title`, "--json", "number", "--jq", ".[0].number // empty"]);
  if (issue) {
    run("gh", ["issue", "comment", issue, "-R", repository, "--body", message]);
    return;
  }
  run("gh", ["issue", "create", "-R", repository, "--title", BLOCKED_ISSUE, "--body", `${message}\n\nNothing reaches production until this is fixed. Fix it on staging; the next scheduled release picks it up. Close this issue once a release goes through.`]);
}

function cutRelease(repository, repo, stagingSha) {
  const branch = getReleaseBranchName(new Date());
  run("git", ["push", "origin", `${stagingSha}:refs/heads/${branch}`], { cwd: repo });
  const body = [
    "## Why",
    `The scheduled release (\`.github/workflows/release.yml\`) sends staging to production. It cut this branch from staging ${stagingSha.slice(0, 8)}, whose "CI tests" passed.`,
    "",
    "## What goes live",
    listChanges(`origin/main..${stagingSha}`),
    "",
    "## How it merges",
    `Auto-merge is on: GitHub merges this PR as soon as "${RELEASE_CHECKS.join('" and "')}" pass, and the merge starts the production deploy. If a check fails, the next run replaces it with a newer green staging commit or opens a "${BLOCKED_ISSUE}" issue.`,
  ].join("\n");
  const url = run("gh", ["pr", "create", "-R", repository, "--base", "main", "--head", branch, "--title", `Release ${branch.slice("release/".length)}`, "--body", body]);
  run("gh", ["pr", "merge", url, "-R", repository, "--merge", "--auto"]);
  return url;
}

function main() {
  const dryRun = process.argv.includes("--dry-run");
  const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repository = process.env.GH_REPO || run("gh", ["repo", "view", "--json", "nameWithOwner", "--jq", ".nameWithOwner"], { cwd: repo });
  run("git", ["fetch", "--quiet", "origin", "main", "staging"], { cwd: repo });
  const stagingSha = run("git", ["rev-parse", "origin/staging"], { cwd: repo });
  const stagingOnMain = isAncestor(stagingSha, "origin/main", repo);
  const login = run("gh", ["api", "user", "--jq", ".login"]);
  const state = { stagingSha, stagingOnMain, stagingChecks: readStagingChecks(repository, stagingSha), openRelease: readOpenRelease(repository, repo, login) };
  const decision = decideRelease(state);
  console.log(`${repository}: staging ${stagingSha.slice(0, 8)}, "CI tests" ${state.stagingChecks}, open release ${state.openRelease ? `#${state.openRelease.number} (${state.openRelease.checks})` : "none"}`);
  console.log(`decision: ${decision.action}: ${decision.reason}`);
  if (dryRun) return;
  const open = state.openRelease;
  if (decision.action === "turn-on-auto-merge") run("gh", ["pr", "merge", String(open.number), "-R", repository, "--merge", "--auto"]);
  if (decision.action === "report") reportBlocked(repository, `Release PR #${open.number} failed "${RELEASE_CHECKS.join('" or "')}". Fix it on staging, or re-run the check if a test was flaky.`);
  if (decision.action === "replace") {
    run("gh", ["pr", "close", String(open.number), "-R", repository, "--delete-branch", "--comment", `Replaced by a newer green staging commit (${stagingSha.slice(0, 8)}).`]);
    console.log(cutRelease(repository, repo, stagingSha));
  }
  if (decision.action === "cut") console.log(cutRelease(repository, repo, stagingSha));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
