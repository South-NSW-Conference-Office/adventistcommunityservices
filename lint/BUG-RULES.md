# Bug rules: every fixed bug becomes a lint rule

Each rule here stops a bug this site already shipped and fixed. `npm run guards` runs them
all, and CI runs it on every PR, so a new hit fails before it merges.

**Fixing a bug? Add its rule in the same PR.** See "Adding a rule" below.

## How it fits together

| Piece | What it does |
|---|---|
| `lint/rules.mjs` | The ESLint rules (plugin name `acs`). Plain JS, no installs. |
| `eslint.config.js` | Turns the rules on for `src/`, and switches each off in the one file allowed to do it. |
| `lint/rules.test.mjs` | Each rule's before-fix code must fail and its after-fix code must pass. |
| `lint/checks.mjs` | Checks ESLint can't express: hosting config, `.gitignore`, workflow files. `npm run check`. |
| `lint/checks.test.mjs` | Each check must fail on a temp folder with its bug and pass on one without. |
| `eslint-suppressions.json` | Hits that already existed when a rule landed. They are allowed; any new hit fails. None today, so the file is absent. |
| `npm run guards` | lint, typecheck, the `lint/*.test.mjs` self-tests, then `checks.mjs`. CI runs it on every PR (`.github/workflows/guards.yml`). |

## The register

| Rule | Bug it stops | Fix commit(s) |
|---|---|---|
| `acs/env-from-config` | Fellowship and Contact read `import.meta.env.VITE_API_URL \|\| ''`, so in production they fetched from the website host instead of the API and found nothing. The church map put an unset `VITE_GOOGLE_MAPS_API_KEY` into its embed and broke. Build settings are read only in `src/app/services/config.ts`, which gives each a production default. Five more files fell back to `http://localhost:5000`, so a build without the setting would have called the visitor's own computer; they now import from `config.ts`. | 519b3dc, ecef036 |
| `acs/public-calls-say-no-auth` | A visitor opening a church page got "No token provided": the page called the login-only `/churches/:id` route, and the api client sends the sign-in token unless told `false`. Every page on this site is public, so every `api.*` call passes `false`. A call only a signed-in editor makes may pass `true` with a disable comment that says why. Its seven old hits were login-only calls in `churchesApi.ts` and `teamsApi.ts` that nothing called; they are deleted, with the unrouted `pages/Churches.tsx` and the hooks and types only they used. Regression test: `useChurches.test.tsx` "useChurchDetail" (the mock server answers only the public route). | 0544c5d |
| `acs/no-auth-gate-in-app-shell` | The whole public site showed Coming Soon, then a loading spinner, to anyone not signed in, because `App.tsx` returned early on `isAuthenticated` or `loading` from `useAuth()`. Checked in `src/app/App.tsx` only; editor controls may still hide themselves. | 197e6be, 643cdfd |
| `acs/api-calls-use-base-url` | `ConferenceMap.tsx` posted `{conference, timestamp}` to `/api/contact/conference-interest` on the website's own address when someone clicked a conference that hadn't joined. The website host serves only the built pages, no server had that route, and the error was swallowed, so it could never record a click. The ping was deleted, then the whole component, because no page renders it (the home page uses `InteractiveConferenceMap`). A `fetch` whose URL starts with `/api/` is flagged: use `src/app/services/api.ts` or `API_BASE_URL` from `config.ts`. | pending (claude/fix-live-bugs) |
| `acs/no-jsx-comma-join` | The fellowship cards printed `{community.city}, {community.state}`, so the 37 or so churches stored with no town showed ", NSW" on the live site. The Contact page's team list had the same `{t.name}, {t.state}`. All four place joins now use `joinPlace()` in `src/app/utils/place.ts`, which skips empty parts (tests in `src/app/utils/__tests__/place.test.ts`). The rule flags `{a}, {b}` in JSX. | pending (claude/address-comma) |
| `acs/token-storage-follows-remember-me` | With "remember me" unticked, `AuthService.setToken()` still wrote the sign-in token to `localStorage`, so it outlived the browser session. `setToken(token, remember)` now keeps it in `localStorage` only when remember is true and in `sessionStorage` otherwise; `getToken()` reads both, so tokens saved before the fix keep working. The rule flags `localStorage.setItem` or `sessionStorage.setItem` with a token key. Tests are exempt because they seed storage. Regression tests: `auth.test.ts` "remember me decides where the token lives". | pending (fix/auth-logout) |
| `acs/site-page-edits-via-auth` | Church admins got the site's edit button, made changes, and Save failed with 403 "Only a union or conference administrator can change site pages". The site's pages are one set for every union, so the API lets a super admin, or `page_content.manage` held through a union or conference assignment, change them; church admins hold `page_content.manage` too, and `EditModeContext` checked only that. `canChangeSitePages` in `src/app/contexts/AuthContext.tsx` now decides, from the permissions and role level `/api/auth/is-auth` sends. The rule flags the string `'page_content.manage'` anywhere else. Regression test: `src/app/components/editable/__tests__/EditModeFloatingButton.test.tsx`. | pending (fix/rbac-ui-gates) |
| `acs/links-use-safe-url` | The OWASP review (2026-12-14) saved a service website of `javascript:fetch(...localStorage.acs_token)`. The service page rendered it as `<a href={website}>`, React 18 lets `javascript:` URLs through, and a visitor's click ran the stored script where an editor's sign-in token sits. Every `href`, and every iframe `src`, built from data now goes through `safeUrl()` in `src/app/utils/safeUrl.ts`, which gives the URL back only for http(s), mailto, tel or a path on this site, and undefined otherwise, so the page shows no link. The rule flags an `href` or iframe `src` that is not a string, a template whose fixed start sets the scheme (`` `tel:${phone}` ``, `` `/services/${id}` ``), or a `safeUrl()` call. Its 11 hits are fixed. Regression tests: `src/app/pages/__tests__/ServiceDetailsWebsiteLink.test.tsx`, `src/app/utils/__tests__/safeUrl.test.ts`. | pending (fix/owasp-links) |
| `checks.mjs spa-fallback` | Deep links like /fellowship returned 404, because the host had no fallback to `index.html`. With `BrowserRouter`, `nginx.conf` must have `try_files ... /index.html;`. | e3eb3e4 |
| `checks.mjs www-redirect` | www.communityservices.org.au returned 503: Cloudflare (run by SPD) sends www to snswserver, but nothing there answered for it. The compose file must list www in `VIRTUAL_HOST` and `LETSENCRYPT_HOST`, and `nginx.conf` must 301 it to `https://communityservices.org.au`. | 2026-12-11 |
| `checks.mjs tests-tracked` | The backend and admin `.gitignore` listed `__tests__/` and `*.test.*`, so their tests never reached git or CI. This repo never had it; the check keeps it that way. | none here |
| `checks.mjs deploy-never-cancels` | Deploy workflows with `cancel-in-progress: true` let a second merge cancel a running deploy halfway (agents cancelled each other's deploys, 2026-11-26). `docker-deploy-production.yml` had it; now `false`. | pending (claude/guards-ci) |
| `checks.mjs ci-runner-safe` | `guards.yml` and `test.yml` can run on morpheus (`CI_RUNNER`), which runs PR code, so they hold no secrets, deploy environment, write permission or `pull_request_target`, and keep GitHub's npm cache off there (it stalls 10 minutes). Copy of login-adventistbot `self-hosted-runner`. It matched only `secrets.<NAME>`, so `secrets['RELEASE_TOKEN']`, `toJSON(secrets)` and an SSH key kept in a variable (`vars.VPS_SSH_KEY`) passed. It now reads every `${{ }}`: any `secrets` but `secrets.GITHUB_TOKEN`, a `secrets:` key, and `vars` used whole, by index, or under a name with KEY, TOKEN, SECRET, PASS or CREDENTIAL fail. | pending (fix/owasp-ops) |
| lockfile in sync | `npm ci` failed: `package-lock.json` lacked 69 platform builds (esbuild, rollup, tailwind oxide, lightningcss), so only a Mac install matched it. The Docker build copied only `package.json` and ran `npm install` (8c32835), so nothing noticed. Enforced by `npm ci` in Guards and CI tests, and in the Dockerfile (`checks.mjs dockerfile-uses-lock`). | c6ed1bf |
| `checks.mjs production-from-main` | `docker-deploy-production.yml` has "Run workflow", and its `build-and-push` job never checked the branch, so a run on any branch pushed that branch as the live site's floating `production` tag, which snswserver pulls within 2 minutes. Every job of `release.yml`, and of a deploy workflow that runs on `main`, starts its `if:` with `github.ref == 'refs/heads/main'`, joined to the rest by `&&` only. | pending (fix/owasp-ops) |
| `checks.mjs actions-pinned` | `docker-deploy-staging.yml` handed the kylevps SSH key to `appleboy/ssh-action@v1.0.3`, and both deploy workflows ran `docker/*` actions by tag, so whoever moves a tag runs new code with the job's token. Only `actions/*` and `github/*` may go by tag; every other action names a commit, with its tag in a comment. | pending (fix/owasp-ops) |
| `checks.mjs dockerfile-uses-lock` | The Dockerfile copied only `package.json` and ran `npm install --legacy-peer-deps`, so each production image of the live site picked its own dependency versions. A Dockerfile copies `package-lock.json` and installs with `npm ci`; `npm install -g` of a tool is fine. | pending (fix/owasp-ops) |
| `checks.mjs no-inline-passwords` | acs-backend's `migrations/add-community-meals.js` held the MongoDB Atlas user and password in a `mongodb+srv://` address. No tracked file may hold a mongodb, postgres, redis, amqp or smtp address with an inline password; `<password>`, `${VAR}` and `CHANGEME` are placeholders. Problems name the file and line, never the password. | pending (fix/owasp-ops) |
| `checks.mjs no-credential-vars` | The staging deploy read the kylevps SSH key from `vars.VPS_SSH_KEY`. GitHub masks secrets in run logs but prints variables as they are, and this repo is public, so every run log showed the private key. No workflow may read a variable whose name has KEY, TOKEN, SECRET, PASS or CREDENTIAL in it; credentials go in secrets. | pending (chore/drop-kylevps) |

## Regression tests instead

Bugs no static rule can catch, with the test that covers each.

| Bug | Test | Fix commit |
|---|---|---|
| "Log out" only cleared the browser's copy of the sign-in token. It never called `POST /api/auth/logout`, so the API never revoked the token and a copy of it kept working for its full 24 hours. `AuthService.logout()` now clears the token on this device first, then sends the revoke request; a failed request (offline, token already expired) never blocks signing out. No static rule can tell a logout that revokes from one that doesn't. | `auth.test.ts` "AuthService.logout" (the mock API records the revoke request and its Bearer token) | pending (fix/auth-logout) |
| The release bot (`scripts/release-to-main.mjs`) turned auto-merge on, with `RELEASE_TOKEN`, for any open PR into `main` whose branch started with `release/`, a fork's included, so anyone's PR went to production on its own checks. It now adopts only a PR the token's user opened, from this repo, whose head is on `staging`. Which PR it may adopt depends on GitHub's answers at run time; the test runs the real script with `lint/release-bot/` playing git and gh. | `lint/release-to-main.test.mjs` | pending (fix/owasp-ops) |

## Adding a rule (do this with every bug fix)

1. Write the rule in `lint/rules.mjs`. Put the fix commit in `meta.docs.url` and name the right helper or fix in the message. Add it to `rules` at the bottom; it is then on for `src/`.
2. If the fix created a helper, switch the rule off for the helper's file in `eslint.config.js`.
3. Add the before-fix code (`invalid`) and after-fix code (`valid`) to `lint/rules.test.mjs`.
4. Run `npm run lint`. If old code still has the pattern, fix it, or read each hit and run `npx eslint . --suppress-rule acs/<rule>` to list it in the suppressions file.
5. Add a row to the register above.

If ESLint can't see the bug (hosting config, workflows, `.gitignore`), add a check to `lint/checks.mjs` and a self-test to `lint/checks.test.mjs` that builds a folder with the bug (must fail) and one without (must pass).

If a bug can't be caught statically, say so in the PR and add a regression test (vitest; `msw` mocks the API) to "Regression tests instead". A bug a person could see in the browser also gets a test that fails before the fix and passes after.

## Old hits

None. Every rule passes on the whole tree, so there is no `eslint-suppressions.json`.

If a new rule lands with hits in old code, `npx eslint . --suppress-rule acs/<rule>` creates the file and lists them. List each here with why it stays. The file only shrinks: when you fix one, run `npx eslint . --prune-suppressions` so the count goes down, and delete the file once it is `{}`. Never add a new hit to it; fix the code.
