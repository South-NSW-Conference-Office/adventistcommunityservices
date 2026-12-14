// Each check must fail on a folder that has its bug and pass on one without it.
// Run with `npm run test:guards`.
import { after, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { CHECKS } from './checks.mjs';

const folders = [];
after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })));

function makeRepo(files) {
  const root = mkdtempSync(path.join(tmpdir(), 'acs-check-'));
  folders.push(root);
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
}

const run = (name, root) => CHECKS.find((check) => check.name === name).run(root);

describe('spa-fallback', () => {
  const app = { 'src/app/App.tsx': "import { BrowserRouter as Router } from 'react-router-dom';" };
  const nginx = 'server {\n  location / {\n    try_files $uri $uri/ /index.html;\n  }\n}\n';

  it('passes when nginx.conf falls back to index.html', () => {
    assert.deepEqual(run('spa-fallback', makeRepo({ ...app, 'nginx.conf': nginx })), []);
  });
  it('fails when nginx.conf has no try_files to index.html', () => {
    assert.equal(run('spa-fallback', makeRepo({ ...app, 'nginx.conf': 'server { root /usr/share/nginx/html; }' })).length, 1);
  });
  it('fails when nginx.conf is missing', () => {
    assert.equal(run('spa-fallback', makeRepo(app)).length, 1);
  });
});

describe('www-redirect', () => {
  const hosts = 'communityservices.org.au,www.communityservices.org.au';
  const compose = (list) => `environment:\n  - VIRTUAL_HOST=${list}\n  - LETSENCRYPT_HOST=${list}\n`;
  const nginx = 'server {\n  if ($host = www.communityservices.org.au) {\n    return 301 https://communityservices.org.au$request_uri;\n  }\n}\n';
  const file = 'deploy/docker-compose.snswserver-production.yml';

  it('passes when the server answers www and redirects it', () => {
    assert.deepEqual(run('www-redirect', makeRepo({ [file]: compose(hosts), 'nginx.conf': nginx })), []);
  });
  it('fails when the compose file leaves out www (503 on 2026-12-11)', () => {
    assert.equal(run('www-redirect', makeRepo({ [file]: compose('communityservices.org.au'), 'nginx.conf': nginx })).length, 2);
  });
  it('fails when nginx.conf does not redirect www', () => {
    assert.equal(run('www-redirect', makeRepo({ [file]: compose(hosts), 'nginx.conf': 'server { listen 80; }' })).length, 1);
  });
});

describe('tests-tracked', () => {
  const gitRepo = (gitignore) => {
    const root = makeRepo({ '.gitignore': gitignore });
    spawnSync('git', ['init', '-q'], { cwd: root });
    return root;
  };

  it('passes when .gitignore leaves tests alone', () => {
    assert.deepEqual(run('tests-tracked', gitRepo('node_modules\ndist\ncoverage\n')), []);
  });
  it('fails when .gitignore hides __tests__/ and *.test.* (backend and admin)', () => {
    const problems = run('tests-tracked', gitRepo('node_modules\n__tests__/\n*.test.*\n'));
    assert.ok(problems.some((problem) => problem.includes('src/app/services/__tests__/api.test.ts')));
    assert.ok(problems.some((problem) => problem.includes('lint/rules.test.mjs')));
  });
});

describe('deploy-never-cancels', () => {
  const workflow = (cancel) => `concurrency:\n  group: deploy-production\n  cancel-in-progress: ${cancel}\n`;

  it('passes when deploys wait in line', () => {
    assert.deepEqual(run('deploy-never-cancels', makeRepo({ '.github/workflows/docker-deploy-production.yml': workflow('false') })), []);
  });
  it('fails when a deploy workflow cancels in progress', () => {
    assert.equal(run('deploy-never-cancels', makeRepo({ '.github/workflows/docker-deploy-production.yml': workflow('true') })).length, 1);
  });
  it('leaves PR workflows alone', () => {
    assert.deepEqual(run('deploy-never-cancels', makeRepo({ '.github/workflows/guards.yml': workflow('true') })), []);
  });
});

describe('ci-runner-safe', () => {
  const job = (extra) =>
    `permissions:\n  contents: read\njobs:\n  tests:\n    runs-on: \${{ fromJSON(vars.CI_RUNNER || '"ubuntu-latest"') }}\n    steps:\n${extra}`;
  const check = (files) => run('ci-runner-safe', makeRepo(files));

  it('passes a runner workflow with no secrets or write access', () => {
    assert.deepEqual(check({ '.github/workflows/test.yml': job("      - run: npm ci\n        env:\n          GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}\n") }), []);
  });
  it('fails on a secret', () => {
    assert.equal(check({ '.github/workflows/test.yml': job('      - run: deploy\n        env:\n          KEY: ${{ secrets.DEPLOY_KEY }}\n') }).length, 1);
  });
  it('fails on a secret in any syntax, and on a variable named like a credential', () => {
    const leaks = ["${{ secrets['RELEASE_TOKEN'] }}", '${{ toJSON(secrets) }}', '${{ vars.VPS_SSH_KEY }}', "${{ vars['DEPLOY_TOKEN'] }}", '${{ toJSON(vars) }}'];
    for (const leak of leaks) assert.equal(check({ '.github/workflows/test.yml': job(`      - run: npm test\n        env:\n          T: ${leak}\n`) }).length, 1, leak);
    const inherit = job('      - run: npm test\n').replace('    steps:', '    secrets: inherit\n    steps:');
    assert.equal(check({ '.github/workflows/test.yml': inherit }).length, 1, 'secrets: inherit');
  });
  it('fails on write permission or a deploy environment', () => {
    assert.equal(check({ '.github/workflows/guards.yml': `${job('      - run: npm ci\n')}    environment: production\npermissions:\n  issues: write\n` }).length, 2);
  });
  it("fails on GitHub's npm cache", () => {
    assert.equal(check({ '.github/workflows/guards.yml': job('      - uses: actions/setup-node@v4\n        with:\n          cache: npm\n') }).length, 1);
  });
  it('fails when another workflow names the runner', () => {
    assert.equal(check({ '.github/workflows/red-alert.yml': job('      - run: echo\n') }).length, 1);
  });
});

describe('production-from-main', () => {
  const deploy = (guard) =>
    `on:\n  push:\n    branches: [main]\n  workflow_dispatch:\njobs:\n  build-and-push:\n${guard}    runs-on: ubuntu-latest\n  deploy:\n    if: >-\n      github.ref == 'refs/heads/main'\n      && (vars.HOST == 'gcp' || vars.HOST == 'both')\n    runs-on: ubuntu-latest\n`;
  const problems = (files) => run('production-from-main', makeRepo(files));

  it('fails when a production deploy job runs from any branch', () => {
    assert.deepEqual(problems({ '.github/workflows/docker-deploy-production.yml': deploy('') }), [
      '.github/workflows/docker-deploy-production.yml:6 job build-and-push runs from whatever branch "Run workflow" picks, and publishes or deploys production',
    ]);
    assert.equal(problems({ '.github/workflows/docker-deploy-production.yml': deploy("    if: vars.HOST != 'gcp'\n") }).length, 1);
    assert.equal(problems({ '.github/workflows/release.yml': deploy('').replace('  push:\n    branches: [main]\n', '') }).length, 1);
  });
  it('fails when || lets the job run from another branch anyway', () => {
    const guard = "    if: github.ref == 'refs/heads/main' || github.event_name == 'workflow_dispatch'\n";
    assert.equal(problems({ '.github/workflows/docker-deploy-production.yml': deploy(guard) }).length, 1);
  });
  it('passes when every job is main-only, and leaves staging deploys alone', () => {
    const files = {
      '.github/workflows/docker-deploy-production.yml': deploy("    if: ${{ github.ref == 'refs/heads/main' && vars.HOST != 'gcp' }}\n"),
      '.github/workflows/docker-deploy-staging.yml': deploy('').replace('[main]', '[staging]'),
    };
    assert.deepEqual(problems(files), []);
  });
});

describe('actions-pinned', () => {
  const steps = (...actions) => `jobs:\n  deploy:\n    steps:\n${actions.map((action) => `      - uses: ${action}\n`).join('')}`;
  const problems = (text) => run('actions-pinned', makeRepo({ '.github/workflows/docker-deploy-staging.yml': text }));

  it('fails on a third-party action used by tag', () => {
    assert.deepEqual(problems(steps('actions/checkout@v4', 'appleboy/ssh-action@v1.0.3', 'docker/login-action@v3')), [
      ".github/workflows/docker-deploy-staging.yml:5 runs appleboy/ssh-action@v1.0.3 by tag, so whoever moves the tag runs code with this job's token",
      ".github/workflows/docker-deploy-staging.yml:6 runs docker/login-action@v3 by tag, so whoever moves the tag runs code with this job's token",
    ]);
  });
  it("passes GitHub's own actions by tag, local actions, and third-party actions pinned to a commit", () => {
    const pinned = steps(
      'actions/checkout@v4',
      'github/codeql-action/init@v3',
      './.github/actions/setup',
      'appleboy/ssh-action@029f5b4aeeeb58fdfe1410a5d17f967dacf36262 # v1.0.3',
      `docker://alpine@sha256:${'a'.repeat(64)}`
    );
    assert.deepEqual(problems(pinned), []);
  });
});

// Checks that read the file list need a git repo.
function makeGitRepo(files) {
  const root = makeRepo(files);
  spawnSync('git', ['init', '-q'], { cwd: root });
  return root;
}

describe('dockerfile-uses-lock', () => {
  const problems = (text) => run('dockerfile-uses-lock', makeGitRepo({ Dockerfile: `FROM node:20-bullseye-slim AS build\nWORKDIR /app\n${text}` }));

  it('fails on npm install, or on npm ci before the lock file is copied', () => {
    assert.deepEqual(problems('COPY package.json ./\nRUN npm install --legacy-peer-deps\n'), [
      'Dockerfile:4 installs with npm install, which ignores package-lock.json, so the image gets versions nothing tested',
    ]);
    assert.equal(problems('COPY package.json ./\nRUN npm ci\n').length, 1);
    assert.equal(problems('COPY package.json package-lock.json ./\nRUN npm install -g npm@11 && \\\n    npm i --omit=dev\n').length, 1);
  });
  it('passes npm ci after the lock file is copied, and a global npm upgrade', () => {
    assert.deepEqual(problems('COPY package.json package-lock.json ./\nRUN npm install -g npm@11 && npm ci --omit=dev\n'), []);
    assert.deepEqual(problems('COPY package.json package-lock.json* ./\nRUN npm ci\n'), []);
    assert.deepEqual(problems('COPY . .\nRUN npm ci && npm run build\n'), []);
  });
});

describe('no-credential-vars', () => {
  const problems = (files) => run('no-credential-vars', makeGitRepo(files));

  it('fails on a workflow that reads a key, token, secret or password from a variable', () => {
    const found = problems({
      '.github/workflows/deploy.yml': 'jobs:\n  deploy:\n    steps:\n      - with:\n          host: ${{ vars.VPS_HOST }}\n          key: ${{ vars.VPS_SSH_KEY }}\n          token: ${{ vars.deploy_token }}\n',
    });
    assert.deepEqual(found, [
      '.github/workflows/deploy.yml:6 reads vars.VPS_SSH_KEY, and a variable is printed in the public run log',
      '.github/workflows/deploy.yml:7 reads vars.deploy_token, and a variable is printed in the public run log',
    ]);
  });

  it('passes plain settings and secrets', () => {
    const found = problems({
      '.github/workflows/deploy.yml': 'jobs:\n  deploy:\n    runs-on: ${{ vars.CI_RUNNER }}\n    steps:\n      - with:\n          key: ${{ secrets.VPS_SSH_KEY }}\n',
    });
    assert.deepEqual(found, []);
  });
});

describe('no-inline-passwords', () => {
  const problems = (files) => run('no-inline-passwords', makeGitRepo(files));
  // Built from parts, so this file holds no password itself.
  const address = (scheme, user, password, host) => `${scheme}://${user}:${password}@${host}`;

  it('fails on a connection string with its password inline, and never prints the password', () => {
    const found = problems({
      'migrations/x.js': `const MONGO_URI = process.env.MONGO_URI ||\n  '${address('mongodb+srv', 'admin', 's3cretPass', 'cluster0.example.net/db')}';\n`,
      'config/queue.js': `module.exports = { url: '${address('amqps', 'worker', 'hunter2', 'mq.example.net')}' };\n`,
      'docs/cache.md': `REDIS_URL=${address('redis', '', 'topsecret', 'cache:6379')}\nDATABASE_URL=${address('postgresql', 'app', 'pw123', 'db/app')}\n`,
    });
    assert.deepEqual(found, [
      'config/queue.js:1 holds the password of a amqps:// address',
      'docs/cache.md:1 holds the password of a redis:// address',
      'docs/cache.md:2 holds the password of a postgresql:// address',
      'migrations/x.js:2 holds the password of a mongodb+srv:// address',
    ]);
  });
  it('passes placeholders and addresses read from the environment', () => {
    const found = problems({
      'deploy/env.example': `MONGO_URI=${address('mongodb', 'adminbem', 'CHANGEME', 'host:27017/db')}\nREDIS_URL=redis://cache:6379\n`,
      'README.md': `MONGO_URI=${address('mongodb', 'acs_app', '<password>', '10.0.0.3:27017/db')}\n`,
      'src/app/services/db.ts': 'const uri = process.env.MONGO_URI;\nconst built = `mongodb://${user}:${password}@db`;\n',
    });
    assert.deepEqual(found, []);
  });
});
