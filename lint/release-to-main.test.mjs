// What the scheduled release (scripts/release-to-main.mjs) does in each state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { decideRelease, getReleaseBranchName, readCheckState, readChecks, RELEASE_CHECKS } from "../scripts/release-to-main.mjs";

const green = { stagingSha: "b".repeat(40), stagingOnMain: false, stagingChecks: "success", openRelease: null };

test("cuts a release when staging is green and main lacks it", () => {
  assert.equal(decideRelease(green).action, "cut");
});

test("does nothing when main already has staging", () => {
  assert.equal(decideRelease({ ...green, stagingOnMain: true }).action, "nothing-new");
});

test("never cuts from a staging tip that is red or still testing", () => {
  for (const stagingChecks of ["failure", "pending", "missing"]) {
    assert.equal(decideRelease({ ...green, stagingChecks }).action, "wait", stagingChecks);
  }
});

test("keeps one release at a time: waits while the open one tests", () => {
  for (const checks of ["pending", "missing"]) {
    const openRelease = { number: 900, headSha: "a".repeat(40), checks };
    assert.equal(decideRelease({ ...green, openRelease }).action, "wait", checks);
  }
});

test("turns auto-merge back on for a green release that is still open", () => {
  const openRelease = { number: 900, headSha: "a".repeat(40), checks: "success" };
  assert.equal(decideRelease({ ...green, openRelease }).action, "turn-on-auto-merge");
});

test("replaces a failed release when staging has a newer green commit", () => {
  const openRelease = { number: 900, headSha: "a".repeat(40), checks: "failure" };
  assert.equal(decideRelease({ ...green, openRelease }).action, "replace");
});

test("reports a failed release when staging has nothing newer and green", () => {
  const sameCommit = { number: 900, headSha: green.stagingSha, checks: "failure" };
  assert.equal(decideRelease({ ...green, openRelease: sameCommit }).action, "report");
  const newerButRed = { number: 900, headSha: "a".repeat(40), checks: "failure" };
  assert.equal(decideRelease({ ...green, stagingChecks: "failure", openRelease: newerButRed }).action, "report");
});

test("the newest run of a check decides, so a re-run that passed counts", () => {
  const runs = [
    { status: "completed", conclusion: "failure", startedAt: "2026-12-11T01:00:00Z" },
    { status: "completed", conclusion: "success", startedAt: "2026-12-11T02:00:00Z" },
  ];
  assert.equal(readCheckState(runs), "success");
  assert.equal(readCheckState([...runs, { status: "in_progress", conclusion: null, startedAt: "2026-12-11T03:00:00Z" }]), "pending");
  assert.equal(readCheckState([{ status: "COMPLETED", conclusion: "SKIPPED", startedAt: "x" }]), "failure");
  assert.equal(readCheckState([]), "missing");
});

test("a release with a red Guards counts as failed, not green, so it gets reported", () => {
  const ok = (name) => ({ name, status: "COMPLETED", conclusion: "SUCCESS", startedAt: "2026-12-11T01:00:00Z" });
  const bad = (name) => ({ name, status: "COMPLETED", conclusion: "FAILURE", startedAt: "2026-12-11T01:00:00Z" });
  assert.equal(readChecks([ok("Guards"), ok("CI tests")], RELEASE_CHECKS), "success");
  assert.equal(readChecks([bad("Guards"), ok("CI tests")], RELEASE_CHECKS), "failure");
  assert.equal(readChecks([ok("CI tests")], RELEASE_CHECKS), "missing");
  assert.equal(readChecks([ok("Guards"), { name: "CI tests", status: "IN_PROGRESS", conclusion: null }], RELEASE_CHECKS), "pending");
  assert.equal(readChecks([ok("Guards"), ok("CI tests"), bad("Vercel")], RELEASE_CHECKS), "success");
});

test("release branches are named by UTC minute", () => {
  assert.equal(getReleaseBranchName(new Date("2026-12-11T01:30:00Z")), "release/auto-20261211-0130");
});
