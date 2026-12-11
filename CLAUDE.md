# ACS public website: rules for every bot and developer

The public site for Adventist Community Services (communityservices.org.au).
Vite + React + TypeScript. Every page is open to visitors; nobody signs in to read it.

Branch flow: see the parent folder CLAUDE.md.

## Rules

1. Every bug fix ships with a lint rule that would have caught it, in the same PR
   (see `lint/BUG-RULES.md`, "Adding a rule"). If no static rule can catch it, say so in
   the PR and add a regression test instead.
2. A bug a person could see in the browser also gets a test (vitest; `msw` mocks the API)
   that fails before the fix and passes after.
3. Before shipping run `npm run guards`, `npm test` and `npm run build`. All three must pass.
4. Fix a new lint hit; never add it to `eslint-suppressions.json`. That file only shrinks
   (`npx eslint . --prune-suppressions` after you fix an old hit).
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
| Deep links like /fellowship load, not 404 | `checks.mjs spa-fallback` |
| `.gitignore` never hides test files | `checks.mjs tests-tracked` |
| A deploy is never cancelled halfway by the next merge | `checks.mjs deploy-never-cancels` |
| CI on morpheus holds no secrets or write access | `checks.mjs ci-runner-safe` |
| `package-lock.json` matches `package.json` | `npm ci` in Guards and CI tests |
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
