# ACS public website: rules for every bot and developer

The public site for Adventist Community Services (communityservices.org.au).
Vite + React + TypeScript. Every page is open to visitors; nobody signs in to read it.

## Branch flow

- Branch from `staging` in your own worktree and open the PR into `staging`. Merge your own PR
  when `Guards` and `CI tests` are green and nothing is running on `staging`
  (`gh run list --branch staging --status in_progress`). Every merge redeploys the staging site.
- `main` is production. `.github/workflows/release.yml` releases it on weekdays at 12:30 and
  17:30 Sydney: it opens one `release/auto-*` PR from the newest green `staging` commit, and
  GitHub merges it when `Guards` and `CI tests` pass. A failed release opens a "Release is
  blocked" issue; fix it on `staging`. Never push to `main` or merge into it yourself.
- Since 2026-12-11. Before that, PRs went straight into `main` and `staging` fell three months
  behind. If `staging` ever lacks a commit that is on `main`, merge `main` into `staging` first
  (a merge commit, never a force push).

## Rules

1. Every bug fix ships with a lint rule that would have caught it, in the same PR
   (see `lint/BUG-RULES.md`, "Adding a rule"). If no static rule can catch it, say so in
   the PR and add a regression test instead.
2. A bug a person could see in the browser also gets a test (vitest; `msw` mocks the API)
   that fails before the fix and passes after.
3. Before shipping run `npm run guards`, `npm test` and `npm run build`. All three must pass.
4. Fix a new lint hit; never suppress it. The repo has no `eslint-suppressions.json` today;
   only a new rule's old hits may create it (`lint/BUG-RULES.md`, "Old hits").
5. Read the API address from `src/app/services/config.ts`. Call the API through
   `src/app/services/api.ts` with its `/public` routes and `false` as the last argument.

## Checks

`npm run guards` runs every static check below. CI runs the same command on every PR.

| Rule | Enforced by |
|---|---|
| Each fixed bug stays fixed (register: `lint/BUG-RULES.md`) | `npm run lint` |
| Build settings (`VITE_*`) are read only in `config.ts` | `acs/env-from-config` |
| Every page is public: api calls pass `false` and use `/public` routes | `acs/public-calls-say-no-auth` |
| The app shell never hides the site behind sign-in | `acs/no-auth-gate-in-app-shell` |
| `fetch` of an `/api/` route goes to the API address, not the website host | `acs/api-calls-use-base-url` |
| The sign-in token is stored where "remember me" says | `acs/token-storage-follows-remember-me` |
| Deep links like /fellowship load, not 404 | `checks.mjs spa-fallback` |
| `.gitignore` never hides test files | `checks.mjs tests-tracked` |
| A deploy is never cancelled halfway by the next merge | `checks.mjs deploy-never-cancels` |
| CI on morpheus holds no secrets (in any syntax), credential variables or write access | `checks.mjs ci-runner-safe` |
| A job that publishes or deploys production runs only from `main` | `checks.mjs production-from-main` |
| Third-party actions are pinned to a commit, with the tag in a comment | `checks.mjs actions-pinned` |
| The Dockerfile copies `package-lock.json` and installs with `npm ci` | `checks.mjs dockerfile-uses-lock` |
| No tracked file holds a database or mail password | `checks.mjs no-inline-passwords` |
| No workflow reads a credential from a variable (variables are printed in the public run log) | `checks.mjs no-credential-vars` |
| The release bot merges only a release PR it opened, from this repo, whose head is on `staging` | `lint/release-to-main.test.mjs` |
| `package-lock.json` matches `package.json` | `npm ci` in Guards, CI tests and the Dockerfile |
| Types are sound | `npm run typecheck` |
| The rules and checks themselves work | `npm run test:guards` (`lint/*.test.mjs`) |

## CI

- `Guards` (`.github/workflows/guards.yml`): `npm run guards` on every PR into `staging`
  or `main`, drafts included.
- `CI tests` (`.github/workflows/test.yml`): unit tests and the production build on every
  ready PR and after every merge. Its final `CI tests` job is the required check; on a
  draft it fails with "Not tested yet" until you run `gh pr ready`.
- Both run where the repository variable `CI_RUNNER` says: set, on morpheus at no Actions
  cost; unset, on GitHub's machines. PR code runs there, so they never use secrets or
  write access.
- A red `CI tests` run after a merge opens a "<branch> is red" issue (`red-alert.yml`).
  Whoever's merge broke it fixes it next.
- Production deploys from `main` (`docker-deploy-production.yml`); runs queue, never
  cancel each other.
