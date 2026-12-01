// The tour list credits the commit that added each file as it exists now. A
// tour can be removed by the desk and later added again by someone else; the
// credit must follow the most recent addition, not the first one ever.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { addedBy, authorFrom } from '../tools/registry/build-tours-index.mjs';

const gitDisabled = process.env.SHORT_TOURS_NO_GIT === '1';
const hasGit = !gitDisabled && spawnSync('git', ['--version']).status === 0;
const gitSkip = !hasGit && (gitDisabled ? 'git commands disabled for this run' : 'git not installed');
const scratchRoot = fileURLToPath(new URL('../scratch/', import.meta.url));
mkdirSync(scratchRoot, { recursive: true });

function makeRepo() {
  const root = mkdtempSync(join(scratchRoot, 'registry-git-'));
  const repo = join(root, 'repo');
  mkdirSync(join(repo, 'tours'), { recursive: true });
  const git = (email, name, date, ...args) =>
    execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], {
      cwd: repo,
      env: { PATH: process.env.PATH, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1', GIT_AUTHOR_NAME: name, GIT_AUTHOR_EMAIL: email, GIT_COMMITTER_NAME: name, GIT_COMMITTER_EMAIL: email, GIT_AUTHOR_DATE: date, GIT_COMMITTER_DATE: date },
      stdio: ['ignore', 'pipe', 'pipe'],
    }).toString();
  git('t@example.invalid', 't', '2026-01-01T00:00:00Z', 'init', '-q', '-b', 'main', '--template=');
  return { root, repo, git };
}

const ALICE = '11+alice@users.noreply.github.com';
const BOB = '22+bob@users.noreply.github.com';
const DESK = '363262555+loopfunder-desk[bot]@users.noreply.github.com';

test('authorFrom honours Builder: ~name only from the desk App', () => {
  assert.equal(authorFrom({ email: DESK, name: 'loopfunder-desk[bot]', message: 's004 (#1)\n\nBuilder: ~carol' }), '~carol');
  assert.equal(authorFrom({ email: ALICE, name: 'Alice', message: 's004 (#1)\n\nBuilder: ~carol' }), 'alice');
});

test('real git: a tour removed by the desk and added again is credited to the newest adder', { skip: gitSkip }, () => {
  const { root, repo, git } = makeRepo();
  try {
    const commit = (email, name, date, msg) => (git(email, name, date, 'add', '-A'), git(email, name, date, 'commit', '-q', '-m', msg));
    writeFileSync(join(repo, 'tours', 's004.json'), '{"id":"s004","v":1}');
    commit(ALICE, 'Alice', '2026-02-01T00:00:00Z', 's004 (#1)');
    assert.equal(authorFrom(addedBy('s004.json', repo)), 'alice');

    rmSync(join(repo, 'tours', 's004.json'));
    commit(DESK, 'loopfunder-desk[bot]', '2026-03-01T00:00:00Z', 'Remove s004 (#2)');
    writeFileSync(join(repo, 'tours', 's004.json'), '{"id":"s004","v":2}');
    // Credit follows history, not dates: a re-adding commit with an earlier date is still the newest addition.
    commit(BOB, 'Bob', '2026-01-15T00:00:00Z', 's004 (#3)');
    assert.equal(authorFrom(addedBy('s004.json', repo)), 'bob');

    rmSync(join(repo, 'tours', 's004.json'));
    commit(DESK, 'loopfunder-desk[bot]', '2026-04-01T00:00:00Z', 'Remove s004 (#4)');
    writeFileSync(join(repo, 'tours', 's004.json'), '{"id":"s004","v":3}');
    commit(DESK, 'loopfunder-desk[bot]', '2026-05-01T00:00:00Z', 's004 (#5)\n\nBuilder: ~carol');
    assert.equal(authorFrom(addedBy('s004.json', repo)), '~carol');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('real git: a tour never removed keeps its only adder, and a missing file gives no author', { skip: gitSkip }, () => {
  const { root, repo, git } = makeRepo();
  try {
    writeFileSync(join(repo, 'tours', 's004.json'), '{}');
    git(ALICE, 'Alice', '2026-02-01T00:00:00Z', 'add', '-A');
    git(ALICE, 'Alice', '2026-02-01T00:00:00Z', 'commit', '-q', '-m', 's004 (#1)');
    writeFileSync(join(repo, 'tours', 's004.json'), '{"edited":true}');
    git(BOB, 'Bob', '2026-03-01T00:00:00Z', 'commit', '-q', '-am', 'edit s004');
    assert.equal(authorFrom(addedBy('s004.json', repo)), 'alice', 'an edit is not an addition');
    assert.deepEqual(addedBy('s099.json', repo), {});
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
