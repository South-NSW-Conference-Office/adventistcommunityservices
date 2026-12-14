// Plays git and gh for scripts/release-to-main.mjs (loaded by register.mjs). FAKE_GITHUB is JSON:
//   login           whose token the script holds (gh api user)
//   staging         the staging tip; stagingCommits and main list the commits on each branch
//   stagingChecks   the conclusion of "CI tests" on the staging tip
//   pulls           what gh pr list answers
// Each command is printed as "$ <command>", so a test can read what the script would have done.
const world = JSON.parse(process.env.FAKE_GITHUB);
const branches = { "origin/main": world.main, "origin/staging": world.stagingCommits };

function answerGit([action, ...rest]) {
  if (action === "rev-parse") return world.staging;
  if (action === "merge-base") {
    const [sha, branch] = rest.slice(1);
    if (branches[branch].includes(sha)) return "";
    throw Object.assign(new Error(`${sha} is not on ${branch}`), { status: 1 });
  }
  if (action === "log") return "- a staging change (someone)";
  return "";
}

function answerGh([area, action, ...rest]) {
  if (area === "api" && action === "user") return world.login;
  if (area === "api" && action.endsWith("/check-runs?per_page=100")) {
    return JSON.stringify({ check_runs: [{ name: "CI tests", status: "completed", conclusion: world.stagingChecks, started_at: "2026-12-14T00:00:00Z" }] });
  }
  if (area === "pr" && action === "list") return JSON.stringify(world.pulls);
  if (area === "pr" && action === "create") return "https://github.com/org/acs/pull/901";
  if (["pr", "issue"].includes(area)) return "";
  throw new Error(`unexpected gh ${[area, action, ...rest].join(" ")}`);
}

export function execFileSync(command, args) {
  process.stdout.write(`$ ${command} ${args.join(" ")}\n`);
  if (command === "git") return answerGit(args);
  if (command === "gh") return answerGh(args);
  throw new Error(`unexpected ${command}`);
}
