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
| `eslint-suppressions.json` | Hits that already existed when a rule landed. They are allowed; any new hit fails. |

## The register

| Rule | Bug it stops | Fix commit(s) |
|---|---|---|
| `acs/env-from-config` | Fellowship and Contact read `import.meta.env.VITE_API_URL \|\| ''`, so in production they fetched from the website host instead of the API and found nothing. The church map put an unset `VITE_GOOGLE_MAPS_API_KEY` into its embed and broke. Build settings are read only in `src/app/services/config.ts`, which gives each a production default. Five more files fell back to `http://localhost:5000`, so a build without the setting would have called the visitor's own computer; they now import from `config.ts`. | 519b3dc, ecef036 |
| `acs/public-calls-say-no-auth` | A visitor opening a church page got "No token provided": the page called the login-only `/churches/:id` route, and the api client sends the sign-in token unless told `false`. Every page on this site is public, so every `api.*` call passes `false`. A call only a signed-in editor makes may pass `true` with a disable comment that says why. Old hits: seven `true` calls in `churchesApi.ts` and `teamsApi.ts` that nothing calls. Regression test: `useChurches.test.tsx` "useChurchDetail" (the mock server answers only the public route). | 0544c5d |
| `acs/no-auth-gate-in-app-shell` | The whole public site showed Coming Soon, then a loading spinner, to anyone not signed in, because `App.tsx` returned early on `isAuthenticated` or `loading` from `useAuth()`. Checked in `src/app/App.tsx` only; editor controls may still hide themselves. | 197e6be, 643cdfd |

## Regression tests instead

Bugs no static rule can catch, with the test that covers each.

None yet.

## Adding a rule (do this with every bug fix)

1. Write the rule in `lint/rules.mjs`. Put the fix commit in `meta.docs.url` and name the right helper or fix in the message. Add it to `rules` at the bottom; it is then on for `src/`.
2. If the fix created a helper, switch the rule off for the helper's file in `eslint.config.js`.
3. Add the before-fix code (`invalid`) and after-fix code (`valid`) to `lint/rules.test.mjs`.
4. Run `npm run lint`. If old code still has the pattern, fix it, or read each hit and run `npx eslint . --suppress-rule acs/<rule>` to list it in the suppressions file.
5. Add a row to the register above.

If a bug can't be caught statically, say so in the PR and add a regression test (vitest; `msw` mocks the API) to "Regression tests instead". A bug a person could see in the browser also gets a test that fails before the fix and passes after.

## Old hits

`eslint-suppressions.json` lists hits that existed when a rule landed. It only shrinks: when you fix one, run `npx eslint . --prune-suppressions` so the count goes down. Never add a new hit to it; fix the code.

| Rule | Hits | Why it stays |
|---|---|---|
| `acs/public-calls-say-no-auth` | 7 (`churchesApi.ts` 5, `teamsApi.ts` 2) | Login-only calls that no page uses. Delete them, or move them to a signed-in tool. |
| `react-hooks/purity` | 1 (`ConferenceMap.tsx`) | `Date.now()` inside a click handler, not during render: a false positive. |
