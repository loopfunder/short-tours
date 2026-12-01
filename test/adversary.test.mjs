// Independent specification oracle. Only the subject of the comparison is imported.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { evaluateGate, parseNameStatusZ } from '../tools/desk-check/gate.mjs';
import { checkTour, checkTourFile, loadItem } from '../tools/desk-check/tour.mjs';

// Newton iteration finds floor(sqrt(s)). The midpoint between adjacent integer
// distances has square r*r + r + 1/4, so an integer remainder above r rounds up.
function leg([x, y], [u, v]) {
  const s = BigInt(x - u) ** 2n + BigInt(y - v) ** 2n;
  if (!s) return 0;
  let r = s;
  for (let next = (r + s / r) / 2n; next < r; next = (r + s / r) / 2n) r = next;
  return Number(r + (s - r * r > r ? 1n : 0n));
}

function segments(points, order) {
  const vertices = order.map(index => points[index]);
  return vertices.map((a, i) => [a, vertices[(i + 1) % vertices.length]]);
}

// For a simple Hamiltonian cycle the unordered set of undirected edges
// determines the cycle, even if another instance numbers the points differently.
function edges(segments) {
  return segments.map(edge => JSON.stringify(edge.map(p => JSON.stringify(p)).sort())).sort();
}

function judge(points, order, target, existing) {
  const indices = Array.from(points.keys());
  if (order.length !== indices.length ||
      ![...order].sort((a, b) => a - b).every((value, i) => value === i)) return { ok: false };
  const route = segments(points, order);
  const length = route.reduce((total, [a, b]) => total + leg(a, b), 0);
  const key = JSON.stringify(edges(route));
  return {
    length,
    ok: length <= target && !existing.some(other =>
      JSON.stringify(edges(segments(other.points, other.order))) === key),
  };
}

const documentFor = (id, order, title = 'Route') => JSON.stringify({ id, title, order });

test('1,600 generated judgements agree on permutations, closed length, targets and prior cycles', () => {
  let state = 34217;
  function pick(n) {
    state = (state * 48271) % 2147483647;
    return state % n;
  }
  function shuffled(array) {
    const copy = [...array];
    for (let i = copy.length - 1; i > 0; i--) {
      const j = pick(i + 1);
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  let accepted = 0;
  for (let trial = 0; trial < 1600; trial++) {
    const count = 3 + pick(12);
    const points = Array.from({ length: count }, (_, i) =>
      trial % 3 === 0 ? [i, pick(3)] : [i * 120000 - 1000000, pick(2000001) - 1000000]);
    const indices = Array.from(points.keys());
    const order = shuffled(indices);
    const exact = judge(points, order, 2304000000, []).length;
    const target = exact + [0, 1, -1, 0, 0][trial % 5];
    const existing = [];
    if (trial % 8 < 3) {
      const labels = shuffled(indices);
      const offset = pick(count);
      const shifted = order.slice(offset).concat(order.slice(0, offset));
      if (trial % 2) shifted.reverse();
      const relabelled = labels.map(i => points[i]);
      if (trial % 8 === 2) relabelled[0] = [relabelled[0][0], relabelled[0][1] + (relabelled[0][1] === 1000000 ? -1 : 1)];
      existing.push({ id: 's001', points: relabelled, order: shifted.map(i => labels.indexOf(i)) });
    } else if (trial % 8 === 3) {
      existing.push({ id: 's001', points, order: shuffled(indices) });
    }
    if (trial % 11 === 0) order.pop();
    else if (trial % 11 === 1) order[1] = order[0];
    else if (trial % 11 === 2) order[0] = count;

    const expected = judge(points, order, target, existing);
    const got = checkTour(documentFor('s033', order), { expectedId: 's033', points, target, existing });
    assert.equal(got.ok, expected.ok, 'verdict on trial ' + trial);
    assert.equal(got.stats?.length, expected.length, 'length on trial ' + trial);
    accepted += Number(got.ok);
  }
  assert.ok(accepted > 400 && 1600 - accepted > 400);
});

const triangle = { expectedId: 's001', points: [[0, 0], [1, 1], [2, 0]], target: 4 };

test('honest submissions at the byte, title, index, coordinate and slot limits', () => {
  for (const expectedId of ['s001', 's033']) {
    for (const title of ['0', 'A - 9', 'Z'.repeat(59), '9' + ' '.repeat(58) + 'A']) {
      for (const size of [4095, 4096]) {
        const text = documentFor(expectedId, [2, 0, 1], title).padEnd(size, '\t');
        assert.equal(checkTour(text, { ...triangle, expectedId }).ok, true);
      }
    }
  }
  const points = Array.from({ length: 768 }, (_, i) => [i - 1000000, i % 2 ? -1000000 : 1000000]);
  points[767] = [1000000, 1000000];
  const order = Array.from(points.keys()).reverse();
  const { length } = judge(points, order, 2304000000, []);
  const text = documentFor('s033', order).padEnd(4096);
  const args = { expectedId: 's033', points, target: length };
  assert.equal(checkTour(text, args).stats.length, length);
  assert.equal(checkTour(text, args).ok, true);
  assert.equal(checkTour(text, { ...args, target: length - 1 }).ok, false);
});

test('JSON lexical, field, title and permutation boundaries', () => {
  const valid = documentFor('s001', [0, 1, 2], 'A9');
  const run = text => checkTour(text, triangle).ok;
  assert.ok(run(' \r\n\t' + valid.replace('"title"', '"tit\\u006ce"') + '\n'));
  for (const title of ['', 'A'.repeat(61), '-A', 'A-', ' A', 'A ', 'A\n', 'é', 'A_9']) {
    assert.equal(run(documentFor('s001', [0, 1, 2], title)), false);
  }
  for (const token of ['-1', '3', '-0', '00', '0.0', '0e0', '"0"', 'false', 'null', '[0]', '{}']) {
    assert.equal(run(valid.replace('[0,1,2]', '[' + token + ',1,2]')), false, token);
  }
  for (const text of ['', '[]', '{}', valid.slice(0, -1), valid + '{}', valid + '/*comment*/',
    valid.replace(']}', '],}'), valid.replace('[0,1,2]', '[0,1,2,]'), valid.padEnd(4097),
    valid.replace('s001', 's000'), valid.replace('s001', 's034'),
    valid.replace('"title":"A9",', ''), valid.replace('"id":"s001",', ''), '{"id":"s001","title":"A9"}',
    ...['title', 'tit\\u006ce', '__proto__', 'constructor', 'prototype', 'max_length', 'points']
      .map(key => valid.replace('{', '{"' + key + '":"A9",')),
    ...['[0,1]', '[0,1,2,0]', '[0,1,1]', '"012"'].map(value => valid.replace('[0,1,2]', value))]) {
    assert.equal(run(text), false, text.slice(0, 100));
  }
});

test('each shipped seed has one cycle across both directions and nonzero starts', () => {
  for (const id of ['s001', 's002', 's003']) {
    if (!existsSync('tours/' + id + '.json')) continue; // The desk may retire a seed.
    const read = path => JSON.parse(readFileSync(new URL('../' + path, import.meta.url)));
    const { spec } = read('desk/items/' + id + '.json');
    const { points } = read('instances/' + spec.instance + '.json');
    const { order } = read('tours/' + id + '.json');
    const existing = [{ id, order, points }];
    for (const route of [order, [...order].reverse()]) {
      for (const offset of [0, 1, Math.floor(order.length / 2), order.length - 1]) {
        const shifted = route.slice(offset).concat(route.slice(0, offset));
        const args = { expectedId: 's033', points, target: spec.max_length, existing };
        const got = checkTour(documentFor('s033', shifted, 'Other title'), args);
        assert.match(got.errors[0], /same cycle/);
      }
    }
  }
});

test('oversize change lists have a work-budget diagnostic before parsing records', () => {
  assert.throws(() => parseNameStatusZ(' '.repeat(4097)), /too large to verify/);
});

test('desk removal branch names the same slot as the removal', () => {
  const project = JSON.parse(readFileSync('desk/project.json'));
  const args = {
    project, nameStatus: 'D\0tours/s033.json\0',
    git: { existsOnBase: () => true, entryAt: () => null },
    pr: { authorId: String(project.desk_bot_id), headRepo: 'org/repo', baseRepo: 'org/repo' },
  };
  for (const [headRef, expected] of [['desk/remove-s033-deadbeef', true], ['desk/remove-s033', false], ['desk/remove-s033-abc', false],
    ['desk/remove-s032', false], ['desk/remove-s0330', false], ['desk/remove-s033-', false]]) {
    assert.equal(evaluateGate({ ...args, pr: { ...args.pr, headRef } }).ok, expected, headRef);
  }
});

test('the local CLI checks executable mode and the submitted slot path', t => {
  mkdirSync('scratch', { recursive: true });
  const root = mkdtempSync('scratch/local-mode-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const path of ['tools/desk-check', 'src/distance.js', 'desk/project.json', 'package.json']) {
    cpSync(path, join(root, path), { recursive: true, filter: source => !source.endsWith('/test') });
  }
  mkdirSync(join(root, 'desk/items'));
  writeFileSync(join(root, 'desk/legacy.json'), '{}');
  mkdirSync(join(root, 'instances'));
  mkdirSync(join(root, 'tours'));
  const file = 'tours/s001.json';
  // Use a self-contained local geometry so a desk removal cannot invalidate the fixture.
  writeFileSync(join(root, file), documentFor('s001', [0, 1, 2]));
  writeFileSync(join(root, 'instances/fixture.json'), JSON.stringify({
    title: 'Three points', description: 'Triangle', points: triangle.points,
  }));
  writeFileSync(join(root, 'desk/items/s001.json'), JSON.stringify({
    item_id: 's001', slot_path: file, spec: { instance: 'fixture', max_length: 4, quality: { min_points: 3, axis_support: 0, max_gain: 4, max_crossings: 0, min_distance: 1 } },
  }));
  symlinkSync('tours', join(root, 'alias'));
  const alias = spawnSync(process.execPath, ['tools/desk-check/local.mjs', 'alias/s001.json'], { cwd: root, encoding: 'utf8' });
  assert.equal(alias.status, 1, alias.stdout);
  assert.match(alias.stdout, /slot path|not a slot/);
  for (const [mode, status] of [[0o644, 0], [0o755, 1]]) {
    chmodSync(join(root, file), mode);
    const result = spawnSync(process.execPath, ['tools/desk-check/local.mjs', file], { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, status, result.stdout + result.stderr);
    if (status) assert.match(result.stdout, /executable/);
  }
});

test('bounded file validation handles sparse size, nesting and incomplete UTF-8', t => {
  mkdirSync('scratch', { recursive: true });
  const root = mkdtempSync('scratch/file-limits-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = join(root, 'submission.json');
  const options = { itemId: 's004', existingDir: 'tours', specsDir: 'desk/items' };
  writeFileSync(file, '');
  truncateSync(file, 64 * 1024 * 1024);
  assert.match(checkTourFile(file, options).errors[0], /too large to verify/);
  const gate = spawnSync(process.execPath, ['tools/desk-check/gate.mjs',
    '--repo', join(root, 'unused'), '--name-status', file, '--project', 'desk/project.json', '--out', root],
    { encoding: 'utf8', timeout: 3000 });
  assert.equal(gate.status, 1, gate.stderr);
  assert.match(gate.stdout, /^REJECTED: .*too large to verify/m);
  assert.equal(JSON.parse(readFileSync(join(root, 'verdict.json'))).accepted, false);
  for (const [bytes, error] of [
    ['['.repeat(2048) + ']'.repeat(2048), /nesting/],
    [Buffer.from([0xe2, 0x82]), /UTF-8/],
    [Buffer.from([0xf4, 0x90, 0x80, 0x80]), /UTF-8/],
  ]) {
    writeFileSync(file, bytes);
    assert.match(checkTourFile(file, options).errors[0], error);
  }
});

test('the in-memory judge rejects invalid base geometry and malformed comparison records', () => {
  const text = documentFor('s001', [0, 1, 2]);
  for (const points of [
    [[0, 0], [0, 0], [2, 0]], [[0, 0], [1, 1], [2, 0.2]],
    [[0, 0], [1, 1], [2]], [[0, 0], [1, 1], [1000001, 0]],
  ]) {
    assert.equal(checkTour(text, { ...triangle, points }).ok, false);
  }
  for (const existing of [null, [null], [{}], [{ id: 's002', points: triangle.points, order: [0, 1, 4] }]]) {
    assert.equal(checkTour(text, { ...triangle, existing }).ok, false);
  }
});

test('spatial moves are distinct and copies in the last catalog position still count', () => {
  const points = [[-4, 7], [3, -5], [2, 11], [6, 8]];
  const order = [0, 1, 3, 2];
  const text = documentFor('s033', order);
  const existing = [{ id: 's001', points, order }];
  for (const move of [(x, y) => [-y, x], (x, y) => [-x, y], (x, y) => [x + 1, y - 2]]) {
    const moved = points.map(([x, y]) => move(x, y));
    const args = { expectedId: 's033', points: moved, target: judge(moved, order, 1000, []).length, existing };
    assert.ok(checkTour(text, args).ok);
  }
  const others = Array.from({ length: 32 }, (_, i) => ({
    id: 's' + String(i + 1).padStart(3, '0'), points: points.map(([x, y]) => [x + i + 1, y]), order,
  }));
  const args = { expectedId: 's033', points, target: 1000 };
  assert.ok(checkTour(text, { ...args, existing: others }).ok);
  const full = [...others, { id: 's033', points, order }];
  assert.match(checkTour(text, { ...args, existing: full }).errors[0], /same cycle/);
  assert.match(checkTour(text, { ...args, existing: [...full, ...existing] }).errors[0], /too large/);
});

test('point-list order alone exceeds every open challenge target', () => {
  for (let i = 4; i <= 33; i++) {
    const id = 's' + String(i).padStart(3, '0');
    const { spec } = JSON.parse(readFileSync('desk/items/' + id + '.json'));
    const { points } = JSON.parse(readFileSync('instances/' + spec.instance + '.json'));
    const order = Array.from(points.keys());
    const expected = judge(points, order, spec.max_length, []);
    const result = checkTour(documentFor(id, order), { expectedId: id, points, target: spec.max_length });
    assert.equal(expected.ok, false, id);
    assert.equal(result.stats.length, expected.length, id);
    assert.equal(result.ok, false, id);
  }
});

test('base data accepts the exact file, geometry, instance-name and target limits', t => {
  mkdirSync('scratch', { recursive: true });
  const root = mkdtempSync('scratch/base-limits-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const specs = join(root, 'desk/items');
  mkdirSync(specs, { recursive: true });
  mkdirSync(join(root, 'instances'));
  const id = 's033';
  const name = 'a'.repeat(48);
  const item = { item_id: id, slot_path: 'tours/s033.json', spec: { instance: name, max_length: 2304000000, quality: { min_points: 3, axis_support: 0, max_gain: 4, max_crossings: 0, min_distance: 1 } } };
  const instance = { title: 'X'.repeat(60), description: 'Y'.repeat(240), points: [[-1000000, 0], [0, 1], [1000000, 0]] };
  const itemPath = join(specs, id + '.json');
  const geometry = join(root, 'instances', name + '.json');
  for (const size of [65535, 65536]) {
    writeFileSync(itemPath, JSON.stringify(item).padEnd(size));
    writeFileSync(geometry, JSON.stringify(instance).padEnd(size));
    assert.deepEqual(loadItem(specs, id).points, instance.points);
  }
  writeFileSync(geometry, JSON.stringify(instance).padEnd(65537));
  assert.throws(() => loadItem(specs, id), /too large to verify/);
  writeFileSync(geometry, JSON.stringify(instance));
  writeFileSync(itemPath, JSON.stringify(item).padEnd(65537));
  assert.throws(() => loadItem(specs, id), /too large to verify/);
  for (const spec of [{ ...item.spec, instance: name + 'a' }, { ...item.spec, max_length: 2304000001 }]) {
    writeFileSync(itemPath, JSON.stringify({ ...item, spec }));
    assert.throws(() => loadItem(specs, id), /base item/);
  }
});
