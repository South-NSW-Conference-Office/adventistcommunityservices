// Checks ESLint can't express: hosting config, .gitignore and workflow files.
// `node lint/checks.mjs [name...]` runs every check (or the named ones), prints each problem
// with its fix, and exits 1 on any. Each check's run(repoRoot) returns its problems; empty
// means it passes. Self-tests: lint/checks.test.mjs. Register: lint/BUG-RULES.md.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

function readFile(root, file) {
  const full = path.join(root, file);
  return existsSync(full) ? readFileSync(full, 'utf8') : null;
}

function readWorkflows(root) {
  const dir = path.join(root, '.github/workflows');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => /\.ya?ml$/.test(name))
    .map((name) => ({ name, text: readFileSync(path.join(dir, name), 'utf8') }));
}

function checkSpaFallback(root) {
  if (!readFile(root, 'src/app/App.tsx')?.includes('BrowserRouter')) return [];
  const problems = [];
  const nginx = readFile(root, 'nginx.conf');
  if (nginx === null) problems.push('nginx.conf is missing, so the site image has no fallback for deep links');
  else if (!/try_files[^;]*\/index\.html\s*;/.test(nginx)) problems.push('nginx.conf has no `try_files ... /index.html;`, so a deep link like /fellowship returns 404');
  return problems;
}

const WWW = 'www.communityservices.org.au';
const APEX = 'communityservices.org.au';

// Cloudflare (run by SPD) already sends www to snswserver, so www works only if our own
// server answers for it: the compose file must list it and nginx.conf must redirect it.
function checkWwwRedirect(root) {
  const problems = [];
  const compose = readFile(root, 'deploy/docker-compose.snswserver-production.yml');
  if (compose !== null) {
    for (const key of ['VIRTUAL_HOST', 'LETSENCRYPT_HOST']) {
      const line = compose.match(new RegExp(`${key}=([^\\s"']+)`));
      if (!line?.[1].split(',').includes(WWW)) problems.push(`deploy/docker-compose.snswserver-production.yml ${key} does not list ${WWW}, so www returns 503`);
    }
  }
  const nginx = readFile(root, 'nginx.conf');
  const redirect = new RegExp(`if \\(\\$host = ${WWW.replace(/\./g, '\\.')}\\)\\s*\\{\\s*return 301 https://${APEX.replace(/\./g, '\\.')}\\$request_uri;`);
  if (nginx !== null && !redirect.test(nginx)) problems.push(`nginx.conf does not redirect ${WWW} to https://${APEX}`);
  return problems;
}

// One sample path per place this repo keeps test code.
const TEST_PATHS = [
  'src/app/services/__tests__/api.test.ts',
  'src/app/components/__tests__/Card.test.tsx',
  'src/app/pages/Home.spec.tsx',
  'src/test/setup.ts',
  'src/test/mocks/handlers.ts',
  'lint/rules.test.mjs',
];

function checkTestsTracked(root) {
  const problems = [];
  for (const file of TEST_PATHS) {
    const result = spawnSync('git', ['check-ignore', '--no-index', '-q', file], { cwd: root, encoding: 'utf8' });
    if (result.status === 0) problems.push(`.gitignore hides ${file}, so tests like it never reach git or CI`);
    else if (result.status !== 1) problems.push(`git check-ignore failed on ${file}: ${result.error?.message ?? result.stderr.trim()}`);
  }
  return problems;
}

function checkDeployNeverCancels(root) {
  return readWorkflows(root)
    .filter(({ name, text }) => name.includes('deploy') && /cancel-in-progress:\s*['"]?true\b/.test(text))
    .map(({ name }) => `.github/workflows/${name} sets cancel-in-progress: true, so a second merge cancels a running deploy halfway`);
}

// Jobs on the morpheus runner (repository variable CI_RUNNER) run PR code. Only these
// workflows may send jobs there, and they must hold nothing worth stealing.
const RUNNER_WORKFLOWS = ['guards.yml', 'test.yml'];
// Deploy workflows may run on their own self-hosted runners; only the CI runner (PR code) is limited.
const NAMES_RUNNER = /morpheus-ci|vars\.CI_RUNNER/;
// A workflow reads secrets and variables only inside ${{ }}, in any syntax: secrets.X, secrets['X'], toJSON(secrets).
const inExpression = (pattern) => new RegExp(String.raw`\$\{\{(?:(?!\}\})[\s\S])*?` + pattern.source + String.raw`[\s\S]*?\}\}`, 'i');
const CREDENTIAL_NAME = /KEY|TOKEN|SECRET|PASS|CREDENTIAL/;
const RUNNER_FORBIDDEN = [
  [inExpression(/\bsecrets\b(?!\.GITHUB_TOKEN\b)/), 'uses a secret'],
  [/^\s*secrets:/m, 'hands secrets to another workflow'],
  [
    inExpression(new RegExp(String.raw`\bvars\b(?!\.(?![\w-]*(?:${CREDENTIAL_NAME.source}))[\w-]+\b)`)),
    'reads a variable that may hold a credential (only vars.<NAME> with no KEY, TOKEN, SECRET, PASS or CREDENTIAL in the name may be read)',
  ],
  [/^\s*environment:/m, 'uses a deploy environment'],
  [/pull_request_target/, 'runs on pull_request_target, which hands PR code a write token'],
  [/:\s*write\b/, 'asks for write permission'],
  [/^\s*cache:\s*['"]?npm\b/m, "turns on GitHub's npm cache, which never downloads on morpheus and stalls the job for 10 minutes"],
];

function checkCiRunnerSafe(root) {
  const problems = [];
  for (const { name, text } of readWorkflows(root)) {
    const allowed = RUNNER_WORKFLOWS.includes(name);
    const named = text.match(NAMES_RUNNER);
    if (named && !allowed) problems.push(`.github/workflows/${name} names the CI runner (${named[0]}); only ${RUNNER_WORKFLOWS.join(' and ')} may run there`);
    if (!allowed) continue;
    for (const [pattern, problem] of RUNNER_FORBIDDEN) {
      const found = text.match(pattern);
      if (found) problems.push(`.github/workflows/${name} ${problem} (${found[0].trim()}), and its jobs can run on morpheus, where any PR could read it`);
    }
  }
  return problems;
}

// Each job's name, line and `if:`, read from the two-space `jobs:` block these workflows use.
function jobsOf(text) {
  const lines = text.split(/\r?\n/);
  const jobs = [];
  let inJobs = false;
  lines.forEach((line, index) => {
    if (/^\S/.test(line)) inJobs = /^jobs:/.test(line);
    const job = inJobs && line.match(/^ {2}([\w-]+):/);
    if (job) jobs.push({ name: job[1], line: index + 1, condition: '' });
    const condition = inJobs && jobs.length > 0 && line.match(/^ {4}if:\s*(.*)$/);
    if (!condition) return;
    let text = condition[1];
    for (let next = index + 1; /^ {6,}\S/.test(lines[next] ?? ''); next++) text += ` ${lines[next].trim()}`;
    jobs.at(-1).condition = text.replace(/^[>|][-+]?\s*/, '');
  });
  return jobs;
}

// "Run workflow" starts a workflow from any branch, so a job that publishes or deploys production
// must check the branch itself: github.ref == 'refs/heads/main', joined to the rest by && only.
const MAIN_ONLY = "github.ref == 'refs/heads/main'";
function isMainOnly(condition) {
  let top = condition.replace(/^\$\{\{|\}\}$/g, '').replace(/\s+/g, ' ').trim();
  while (/\([^()]*\)/.test(top)) top = top.replace(/\([^()]*\)/g, 'x');
  return (top === MAIN_ONLY || top.startsWith(`${MAIN_ONLY} &&`)) && !top.includes('||');
}

const onBlock = (text) => text.match(/^on:.*(?:\r?\n(?:[ \t].*|[ \t]*(?=\r?\n)))*/m)?.[0] ?? '';
const publishesProduction = ({ name, text }) => name === 'release.yml' || (name.includes('deploy') && /\bmain\b/.test(onBlock(text)));

function checkProductionFromMain(root) {
  return readWorkflows(root)
    .filter(publishesProduction)
    .flatMap(({ name, text }) =>
      jobsOf(text)
        .filter((job) => !isMainOnly(job.condition))
        .map((job) => `.github/workflows/${name}:${job.line} job ${job.name} runs from whatever branch "Run workflow" picks, and publishes or deploys production`)
    );
}

const lineOf = (text, index) => text.slice(0, index).split('\n').length;

// A third-party action runs with the job's token and secrets, and its owner can move a tag to new
// code. Only GitHub's own actions may go by tag; every other one is pinned to a commit.
const GITHUB_OWNED = /^(actions|github)\//;
const PINNED = /@([0-9a-f]{40}|sha256:[0-9a-f]{64})$/;

function checkActionsPinned(root) {
  return readWorkflows(root).flatMap(({ name, text }) =>
    [...text.matchAll(/^[ \t]*(?:-[ \t]*)?uses:[ \t]*['"]?([^\s'"#]+)/gm)]
      .filter(([, action]) => !action.startsWith('./') && !GITHUB_OWNED.test(action) && !PINNED.test(action))
      .map((hit) => `.github/workflows/${name}:${lineOf(text, hit.index)} runs ${hit[1]} by tag, so whoever moves the tag runs code with this job's token`)
  );
}

// GitHub masks secrets in run logs but prints variables as they are, and this repo is public.
// The staging deploy read its server's SSH key from vars.VPS_SSH_KEY, so every run log showed it.
const CREDENTIAL_VAR = new RegExp(String.raw`\bvars\.([\w-]*(?:${CREDENTIAL_NAME.source})[\w-]*)`, 'gi');

function checkNoCredentialVars(root) {
  return readWorkflows(root).flatMap(({ name, text }) =>
    [...text.matchAll(CREDENTIAL_VAR)].map(
      (hit) => `.github/workflows/${name}:${lineOf(text, hit.index)} reads vars.${hit[1]}, and a variable is printed in the public run log`
    )
  );
}

// Tracked files plus new ones git would add, so a check sees a file before its first commit.
function repoFiles(root) {
  const result = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8' });
  if (result.status !== 0 || result.error) throw new Error(`git ls-files failed: ${result.error?.message ?? result.stderr.trim()}`);
  return [...new Set(result.stdout.split('\0'))].filter((file) => file && existsSync(path.join(root, file)));
}

// npm install resolves versions afresh and ignores package-lock.json; npm ci installs exactly the lock.
function checkDockerfileUsesLock(root) {
  const problems = [];
  for (const file of repoFiles(root).filter((name) => /(^|\/)Dockerfile[^/]*$|\.dockerfile$/i.test(name))) {
    let lockCopied = false;
    let inRun = false;
    readFileSync(path.join(root, file), 'utf8')
      .split(/\r?\n/)
      .forEach((line, index) => {
        if (/^\s*COPY\s+(?:--\S+\s+)*(?:.*\bpackage-lock\.json\b|\.\/?\s)/i.test(line)) lockCopied = true;
        inRun = inRun || /^\s*RUN\s/i.test(line);
        if (inRun) {
          for (const command of line.split(/&&|\|\||;/)) {
            if (/\bnpm\s+(install|i|add|update)\b/.test(command) && !/\s(-g|--global)\b/.test(command)) {
              problems.push(`${file}:${index + 1} installs with npm install, which ignores package-lock.json, so the image gets versions nothing tested`);
            } else if (/\bnpm\s+ci\b/.test(command) && !lockCopied) {
              problems.push(`${file}:${index + 1} runs npm ci before package-lock.json is copied in`);
            }
          }
        }
        inRun = inRun && /\\\s*$/.test(line);
      });
  }
  return problems;
}

// A connection string with its password inline hands it to everyone who reads the repo, its
// history or an image built from it. A placeholder (<password>, ${MONGO_PASSWORD}, CHANGEME) is fine.
// Problems name the file and line only, never the password.
const INLINE_PASSWORD = /\b(mongodb(?:\+srv)?|postgres(?:ql)?|rediss?|amqps?|smtps?):\/\/[^\s:@/'"`]*:([^\s@/'"`]+)@/gi;
const PLACEHOLDER = /^(?:<[^<>]*>|\$\{?\w+\}?|\*+|change_?me)$/i;

function checkNoInlinePasswords(root) {
  const problems = [];
  for (const file of repoFiles(root)) {
    const text = readFileSync(path.join(root, file), 'utf8');
    if (text.includes('\0')) continue;
    for (const hit of text.matchAll(INLINE_PASSWORD)) {
      if (!PLACEHOLDER.test(hit[2])) problems.push(`${file}:${lineOf(text, hit.index)} holds the password of a ${hit[1]}:// address`);
    }
  }
  return problems;
}

export const CHECKS = [
  {
    name: 'spa-fallback',
    bug: 'Deep links like /fellowship returned 404 (e3eb3e4).',
    fix: 'nginx.conf needs `location / { try_files $uri $uri/ /index.html; }`',
    run: checkSpaFallback,
  },
  {
    name: 'www-redirect',
    bug: 'www.communityservices.org.au returned 503: snswserver did not answer for www (2026-12-11).',
    fix: 'list www.communityservices.org.au in VIRTUAL_HOST and LETSENCRYPT_HOST, and in nginx.conf: `if ($host = www.communityservices.org.au) { return 301 https://communityservices.org.au$request_uri; }`',
    run: checkWwwRedirect,
  },
  {
    name: 'tests-tracked',
    bug: 'Backend and admin .gitignore listed __tests__/ and *.test.*, so tests never reached git or CI.',
    fix: 'remove the pattern that matches test files from .gitignore',
    run: checkTestsTracked,
  },
  {
    name: 'deploy-never-cancels',
    bug: 'A second merge cancelled a running deploy halfway (2026-11-26).',
    fix: 'set cancel-in-progress: false, so deploys wait in line',
    run: checkDeployNeverCancels,
  },
  {
    name: 'ci-runner-safe',
    bug: 'guards.yml and test.yml can run PR code on morpheus through CI_RUNNER.',
    fix: 'keep secrets (in any syntax), credential variables, environments and write access in workflows that run on ubuntu-latest; use cache: ${{ !vars.CI_RUNNER && \'npm\' || \'\' }}',
    run: checkCiRunnerSafe,
  },
  {
    name: 'production-from-main',
    bug: '"Run workflow" on any branch published that branch as the live site\'s production image, which snswserver pulls within 2 minutes.',
    fix: "start the job's if: with github.ref == 'refs/heads/main', joined to any other condition with &&",
    run: checkProductionFromMain,
  },
  {
    name: 'actions-pinned',
    bug: 'The staging deploy handed its SSH key to appleboy/ssh-action@v1.0.3, a tag its owner can move to new code.',
    fix: "pin the tag's full commit SHA and name the tag in a comment (uses: owner/action@<sha> # v1.2.3)",
    run: checkActionsPinned,
  },
  {
    name: 'dockerfile-uses-lock',
    bug: 'The Dockerfile copied only package.json and ran npm install, so each production image of the live site got dependency versions nothing tested.',
    fix: 'COPY package.json package-lock.json ./ and then RUN npm ci; npm install -g of a tool is fine',
    run: checkDockerfileUsesLock,
  },
  {
    name: 'no-inline-passwords',
    bug: 'A backend migration held the MongoDB Atlas user and password, in git and in every backend image.',
    fix: 'read the address from the environment, and change the password: git history and built images keep it',
    run: checkNoInlinePasswords,
  },
  {
    name: 'no-credential-vars',
    bug: 'The staging deploy read its server SSH key from a repository variable, which GitHub prints in plain text in every public run log.',
    fix: 'keep a credential in a secret (secrets.NAME), which GitHub masks; a variable holds only plain settings',
    run: checkNoCredentialVars,
  },
];

if (path.basename(process.argv[1] ?? '') === 'checks.mjs') {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const names = process.argv.slice(2);
  const unknown = names.filter((name) => !CHECKS.some((check) => check.name === name));
  if (unknown.length) throw new Error(`unknown check: ${unknown.join(', ')}`);
  let failures = 0;
  for (const check of CHECKS.filter((each) => !names.length || names.includes(each.name))) {
    for (const problem of check.run(root)) {
      console.error(`${check.name}: ${problem}. Fix: ${check.fix}`);
      failures++;
    }
  }
  if (failures) process.exit(1);
  console.log(`bug checks passed: ${names.join(', ') || 'all'}`);
}
