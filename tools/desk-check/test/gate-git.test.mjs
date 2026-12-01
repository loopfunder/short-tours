// End-to-end gate runs against real git repositories built in a temp folder,
// the way CI uses it: a merge commit whose first parent is base, a name-status
// listing written to a file, and the gate CLI reading the repository as data.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, dirname } from 'node:path';

const GATE = join(dirname(fileURLToPath(import.meta.url)), '..', 'gate.mjs');
const TOUR = join(dirname(fileURLToPath(import.meta.url)), '..', 'tour.mjs');
const FINAL = join(dirname(fileURLToPath(import.meta.url)), '..', 'final.mjs');

const gitDisabled = process.env.SHORT_TOURS_NO_GIT === '1';
const hasGit = !gitDisabled && spawnSync('git', ['--version']).status === 0;
const gitSkip = !hasGit && (gitDisabled ? 'git commands disabled for this run' : 'git not installed');
const scratchRoot = fileURLToPath(new URL('../../../scratch/', import.meta.url));
mkdirSync(scratchRoot, { recursive: true });

const project = {
  slug: 'test-project',
  check_name: 'desk-check',
  slots: [{ pattern: '^tours/(?<item>s[0-9]{3})\\.json$', item_id: '{item}', max_bytes: 4096 }],
  protected: ['tools/**', '.github/**', 'desk/**', 'package.json'],
};

const BASE_TOUR = { id: 's001', title: 'Base tour', order: [0, 2, 1, 3] };
const GOOD_TOUR = { id: 's002', title: 'Test tour', order: [0, 1, 2, 3] };
const itemFor = (id) => ({ item_id: id, slot_path: `tours/${id}.json`, spec: { instance: 'square', max_length: 20, quality: { min_points: 3, axis_support: 0, max_gain: 4, max_crossings: 0, min_distance: 1 } } });

function makeRepo(prChange, proj = project) {
  const root = mkdtempSync(join(scratchRoot, 'desk-gate-'));
  const repo = join(root, 'repo');
  mkdirSync(repo);
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 't',
    GIT_AUTHOR_EMAIL: 't@example.invalid',
    GIT_COMMITTER_NAME: 't',
    GIT_COMMITTER_EMAIL: 't@example.invalid',
  };
  const git = (...args) => execFileSync('git', ['-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  git('init', '-q', '-b', 'main', '--template=');
  mkdirSync(join(repo, 'tours'));
  writeFileSync(join(repo, 'tours', 's001.json'), JSON.stringify(BASE_TOUR));
  git('add', '-A');
  git('commit', '-q', '-m', 'base');
  git('checkout', '-q', '-b', 'pr');
  prChange(repo, git);
  git('add', '-A');
  git('commit', '-q', '-m', 'pr');
  git('checkout', '-q', '--detach', 'main');
  git('merge', '-q', '--no-ff', '-m', 'merge', 'pr');
  const scratch = join(root, 'scratch');
  mkdirSync(scratch);
  writeFileSync(join(scratch, 'name-status.z'), execFileSync('git', ['diff', '--name-status', '-z', '--no-renames', 'HEAD^1', 'HEAD'], { cwd: repo, env, stdio: ['ignore', 'pipe', 'pipe'] }));
  writeFileSync(join(root, 'project.json'), JSON.stringify(proj));
  return { root, repo, scratch };
}

function runGate({ root, repo, scratch }, title, facts = {}) {
  const r = spawnSync(process.execPath, [GATE, '--repo', join(repo, '.git'), '--name-status', join(scratch, 'name-status.z'), '--project', join(root, 'project.json'), '--out', scratch], {
    env: { PATH: process.env.PATH, TMPDIR: scratchRoot, GIT_CONFIG_GLOBAL: '/dev/null', ...(title === undefined ? {} : { PR_TITLE: title }), ...facts },
    encoding: 'utf8',
  });
  return r;
}

// The two steps after the gate, as the workflow runs them: the tour step only
// when the gate passed, the verdict step always.
function runRest({ root, scratch }, gateStatus, { existing, specs } = {}) {
  const opts = { env: { PATH: process.env.PATH }, encoding: 'utf8' };
  const baseTours = join(root, 'base-tours');
  const baseSpecs = join(root, 'desk', 'items');
  const instances = join(root, 'instances');
  mkdirSync(instances, { recursive: true });
  writeFileSync(join(instances, 'square.json'), JSON.stringify({
    title: 'Square', description: 'A quadrilateral.', points: [[0, 0], [3, 0], [3, 4], [0, 4]],
  }));
  mkdirSync(baseTours, { recursive: true });
  mkdirSync(baseSpecs, { recursive: true });
  const oldTour = createHash('sha256').update(JSON.stringify(BASE_TOUR)).digest('hex');
  writeFileSync(join(root, 'desk/legacy.json'), JSON.stringify({ s001: oldTour }));
  for (const [name, text] of Object.entries(existing ?? { 's001.json': JSON.stringify(BASE_TOUR) })) {
    writeFileSync(join(baseTours, name), text);
  }
  for (const [name, text] of Object.entries(specs ?? { 's002.json': JSON.stringify(itemFor('s002')), 's001.json': JSON.stringify(itemFor('s001')) })) {
    writeFileSync(join(baseSpecs, name), text);
  }
  const tour =
    gateStatus === 0
      ? spawnSync(process.execPath, [TOUR, '--gate', join(scratch, 'gate.json'), '--existing', baseTours, '--specs', baseSpecs, '--out', scratch], opts)
      : null;
  const final = spawnSync(process.execPath, [FINAL, '--out', scratch, '--stage', 'tour'], opts);
  return { tour, final };
}

test('real git: a single added tour passes gate and is extracted as data', { skip: gitSkip }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'tours', 's002.json'), '{"id":"s002"}'));
  try {
    const r = runGate(ctx, 's002');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^GATE OK: tours\/s002\.json -> s002/m);
    assert.equal(readFileSync(join(ctx.scratch, 'submission.json'), 'utf8'), '{"id":"s002"}');
    const gate = JSON.parse(readFileSync(join(ctx.scratch, 'gate.json'), 'utf8'));
    assert.equal(gate.item_id, 's002');
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: a symlink in the slot is rejected', { skip: gitSkip }, () => {
  const ctx = makeRepo((repo) => symlinkSync('/etc/passwd', join(repo, 'tours', 's002.json')));
  try {
    const r = runGate(ctx, 's002');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*regular file/m);
    assert.equal(existsSync(join(ctx.scratch, 'submission.json')), false);
    const v = JSON.parse(readFileSync(join(ctx.scratch, 'verdict.json'), 'utf8'));
    assert.equal(v.accepted, false);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: modifying an existing tour is rejected', { skip: gitSkip }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'tours', 's001.json'), '{"id":"s001","x":1}'));
  try {
    const r = runGate(ctx, 's001');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*must be added/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: a file name with a command substitution is rejected and nothing runs', { skip: gitSkip }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'tours', '$(touch PWNED).json'), '{}'));
  try {
    const r = runGate(ctx, 's002');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*path/m);
    assert.equal(existsSync(join(ctx.root, 'PWNED')), false);
    assert.equal(existsSync(join(ctx.scratch, 'PWNED')), false);
    assert.equal(r.stdout.trim().split('\n').filter((l) => l.startsWith('REJECTED')).length, 1);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: two files are rejected', { skip: gitSkip }, () => {
  const ctx = makeRepo((repo) => {
    writeFileSync(join(repo, 'tours', 's002.json'), '{}');
    writeFileSync(join(repo, 'package.json'), '{}');
  });
  try {
    const r = runGate(ctx, 's002');
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: .*exactly one file/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('gate CLI fails closed when the title is missing', { skip: gitSkip }, () => {
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'tours', 's002.json'), '{}'));
  try {
    const r = runGate(ctx, undefined);
    assert.notEqual(r.status, 0);
    assert.match(r.stdout, /^REJECTED: /m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

// Removals by the desk.
const DESK_BOT_ID = '363262555';
const withBot = { ...project, desk_bot_id: Number(DESK_BOT_ID) };
const deskEnv = () => ({ PR_AUTHOR_ID: DESK_BOT_ID, PR_HEAD_REPO: 'loopfunder/short-tours', PR_BASE_REPO: 'loopfunder/short-tours', PR_HEAD_REF: 'desk/remove-s001-0a1b2c3d' });
const removeS001 = (repo) => rmSync(join(repo, 'tours', 's001.json'));

test('real git: a removal by the desk is accepted end to end (gate, tour step, verdict)', { skip: gitSkip }, () => {
  const ctx = makeRepo(removeS001, withBot);
  try {
    const r = runGate(ctx, 'remove s001', deskEnv());
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /^GATE OK: removal of tours\/s001\.json -> s001$/m);
    const gate = JSON.parse(readFileSync(join(ctx.scratch, 'gate.json'), 'utf8'));
    assert.equal(gate.kind, 'remove');
    assert.equal(gate.path, 'tours/s001.json');
    assert.equal(gate.item_id, 's001');
    assert.equal(gate.file, undefined, 'nothing is extracted for a removal');
    assert.equal(existsSync(join(ctx.scratch, 'submission.json')), false);
    const { tour, final } = runRest(ctx, r.status);
    assert.equal(tour.status, 0, tour.stdout + tour.stderr);
    assert.match(tour.stdout, /^ACCEPTED: removal of tours\/s001\.json by the desk$/m);
    const v = JSON.parse(readFileSync(join(ctx.scratch, 'verdict.json'), 'utf8'));
    assert.deepEqual([v.stage, v.accepted, v.kind], ['tour', true, 'remove']);
    assert.equal(final.status, 0, final.stdout + final.stderr);
    assert.match(final.stdout, /^ACCEPTED: s001$/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('real git: a removal fails the check when any one condition fails', { skip: gitSkip }, () => {
  const cases = [
    ['wrong author id', withBot, { PR_AUTHOR_ID: '1' }, /author/],
    ['missing desk_bot_id', project, {}, /desk_bot_id/],
    ['a fork as head', withBot, { PR_HEAD_REPO: 'mallory/short-tours' }, /head repository/],
    ['a branch not starting with desk/remove-', withBot, { PR_HEAD_REF: 'remove-s001' }, /branch/],
    ['facts missing from env', withBot, { PR_AUTHOR_ID: undefined, PR_HEAD_REPO: undefined, PR_BASE_REPO: undefined, PR_HEAD_REF: undefined }, /author/],
    ['a malformed author id', withBot, { PR_AUTHOR_ID: `${DESK_BOT_ID}\n::error::forged` }, /author/],
    ['a malformed branch', withBot, { PR_HEAD_REF: 'desk/remove-$(touch PWNED)' }, /branch/],
  ];
  for (const [name, proj, override, reason] of cases) {
    const ctx = makeRepo(removeS001, proj);
    try {
      const env = { ...deskEnv(), ...override };
      for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
      const r = runGate(ctx, 's001', env);
      assert.notEqual(r.status, 0, name);
      assert.match(r.stdout, reason, name);
      assert.equal(r.stdout.trim().split('\n').filter((l) => l.startsWith('REJECTED')).length, 1, name);
      assert.ok(!/^::/m.test(r.stdout), `${name}: no workflow command can be started from the output`);
      assert.equal(existsSync(join(ctx.scratch, 'gate.json')), false, name);
      assert.equal(existsSync(join(ctx.root, 'PWNED')), false);
      const { final } = runRest(ctx, r.status);
      assert.notEqual(final.status, 0, name);
      assert.match(final.stdout, /^REJECTED: /m);
    } finally {
      rmSync(ctx.root, { recursive: true, force: true });
    }
  }
});

test('real git: two deleted files, a deleted non-slot file, and a delete plus an add are rejected', { skip: gitSkip }, () => {
  const cases = [
    ['two deleted files', (repo) => (writeFileSync(join(repo, 'tours', 's002.json'), '{}'), null), (repo) => (rmSync(join(repo, 'tours', 's001.json')), rmSync(join(repo, 'tours', 's002.json'))), /exactly one file/],
    ['a deleted file outside a slot', (repo) => writeFileSync(join(repo, 'NOTES.md'), 'x'), (repo) => rmSync(join(repo, 'NOTES.md')), /not a slot/],
    ['a delete plus an add', null, (repo) => (rmSync(join(repo, 'tours', 's001.json')), writeFileSync(join(repo, 'tours', 's002.json'), '{}')), /exactly one file/],
  ];
  for (const [name, extraBase, change, reason] of cases) {
    const ctx = makeRepo((repo, git) => {
      if (extraBase) {
        extraBase(repo);
        git('add', '-A');
        git('commit', '-q', '-m', 'more base');
        git('checkout', '-q', 'main');
        git('merge', '-q', '--ff-only', 'pr');
        git('checkout', '-q', 'pr');
      }
      change(repo);
    }, withBot);
    try {
      const r = runGate(ctx, 's001', deskEnv());
      assert.notEqual(r.status, 0, name);
      assert.match(r.stdout, reason, name);
      const { final } = runRest(ctx, r.status);
      assert.notEqual(final.status, 0, name);
    } finally {
      rmSync(ctx.root, { recursive: true, force: true });
    }
  }
});

test('real git: an ordinary added tour passes end to end (gate, tour check, final)', { skip: gitSkip }, () => {
  const text = JSON.stringify(GOOD_TOUR);
  for (const facts of [{}, deskEnv(), { PR_AUTHOR_ID: 'junk', PR_HEAD_REPO: 'mallory/fork', PR_BASE_REPO: '', PR_HEAD_REF: 'main' }]) {
    const ctx = makeRepo((repo) => writeFileSync(join(repo, 'tours', 's002.json'), text), withBot);
    try {
      const r = runGate(ctx, 's002', facts);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.match(r.stdout, /^GATE OK: tours\/s002\.json -> s002/m);
      assert.equal(JSON.parse(readFileSync(join(ctx.scratch, 'gate.json'), 'utf8')).kind, 'add');
      const rest = runRest(ctx, r.status);
      assert.equal(rest.tour.status, 0, rest.tour.stdout + rest.tour.stderr);
      assert.match(rest.tour.stdout, /^ACCEPTED: s002 \(4 points, length 14 \/ target 20\)$/m);
      assert.equal(rest.final.status, 0, rest.final.stdout + rest.final.stderr);
      assert.match(rest.final.stdout, /^ACCEPTED: s002$/m);
      // and the title rule still applies
      const bad = runGate(ctx, 's003', facts);
      assert.notEqual(bad.status, 0);
      assert.match(bad.stdout, /title/);
    } finally {
      rmSync(ctx.root, { recursive: true, force: true });
    }
  }
});

test('real git: a reversed and shifted copy of a merged tour passes the gate but fails the check', { skip: gitSkip }, () => {
  const original = {
    id: 's001',
    title: 'Original tour',
    order: GOOD_TOUR.order,
  };
  const copy = {
    id: 's002',
    title: 'My totally new tour',
    order: [2, 1, 0, 3],
  };
  const ctx = makeRepo((repo) => writeFileSync(join(repo, 'tours', 's002.json'), JSON.stringify(copy)));
  try {
    const r = runGate(ctx, 's002');
    assert.equal(r.status, 0, r.stdout + r.stderr);
    const { tour, final } = runRest(ctx, r.status, { existing: { 's001.json': JSON.stringify(original) } });
    assert.notEqual(tour.status, 0, tour.stdout);
    assert.match(tour.stdout, /^REJECTED: .*tours\/s001\.json/m);
    assert.notEqual(final.status, 0);
    assert.match(final.stdout, /^REJECTED: .*tours\/s001\.json/m);
  } finally {
    rmSync(ctx.root, { recursive: true, force: true });
  }
});

test('the tour step refuses a gate.json of an unknown kind', () => {
  const root = mkdtempSync(join(scratchRoot, 'desk-tour-'));
  try {
    for (const gate of [{ kind: 'weird', item_id: 's001' }, { kind: 'remove', item_id: 's001' }, { kind: 'remove', path: 'tours/s001.json' }]) {
      writeFileSync(join(root, 'gate.json'), JSON.stringify(gate));
      const r = spawnSync(process.execPath, [TOUR, '--gate', join(root, 'gate.json'), '--out', root], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
      assert.notEqual(r.status, 0, JSON.stringify(gate));
      assert.match(r.stdout, /^REJECTED: /m);
      assert.equal(JSON.parse(readFileSync(join(root, 'verdict.json'), 'utf8')).accepted, false);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
