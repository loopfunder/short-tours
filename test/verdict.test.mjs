import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { evaluateGate } from '../tools/desk-check/gate.mjs';
import { checkTourFile } from '../tools/desk-check/tour.mjs';

const payload = Buffer.from('{"id":"s004","title":"A closed route","order":[0,1,2,3]}');
const instance = { title: 'Rectangle', description: 'A four-point rectangle.', points: [[0, 0], [4, 0], [4, 3], [0, 3]] };
const slot = 'tours/s004.json';
const specs = (id, length = 14, name = 'rectangle') => ({ item_id: id, slot_path: `tours/${id}.json`, spec: { instance: name, max_length: length, quality: { min_points: 3, axis_support: 0, max_gain: 4, max_crossings: 0, min_distance: 1 } } });
const write = (file, data) => writeFileSync(file, JSON.stringify(data));

function fixture(t) {
  mkdirSync('scratch', { recursive: true });
  const root = mkdtempSync('scratch/verdict-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const existingDir = join(root, 'tours');
  const specsDir = join(root, 'desk/items');
  for (const dir of [existingDir, specsDir, join(root, 'instances')]) mkdirSync(dir, { recursive: true });
  write(join(root, 'desk/legacy.json'), {});
  const item = join(specsDir, 's004.json');
  const geometry = join(root, 'instances/rectangle.json');
  const file = join(root, 'submission.json');
  write(item, specs('s004'));
  write(geometry, instance);
  writeFileSync(file, payload);
  return { root, existingDir, specsDir, item, geometry, file,
    check: () => checkTourFile(file, { itemId: 's004', specsDir, existingDir }) };
}

test('actual gate decision, tour CLI and final agree, and the target and coordinates are pinned to base', (t) => {
  const { root, existingDir, specsDir, file, item } = fixture(t);
  const project = JSON.parse(readFileSync('desk/project.json', 'utf8'));
  const answer = evaluateGate({
    project, nameStatus: `A\0${slot}\0`, title: 's004',
    git: { entryAt: () => ({ mode: '100644', type: 'blob', oid: 'data' }),
      existsOnBase: () => false, size: () => payload.length, read: () => payload },
  });
  assert.equal(answer.ok, true);
  const gate = join(root, 'gate.json');
  writeFileSync(file, answer.bytes);
  const record = { kind: answer.kind, path: answer.path, item_id: answer.itemId,
    file: 'submission.json', bytes: answer.bytes.length, sha256: createHash('sha256').update(answer.bytes).digest('hex') };
  write(gate, record);
  const run = () => spawnSync(process.execPath, ['tools/desk-check/tour.mjs', '--gate', gate,
    '--existing', existingDir, '--specs', specsDir, '--out', root], { encoding: 'utf8', timeout: 3000 });
  const final = () => spawnSync(process.execPath, ['tools/desk-check/final.mjs', '--out', root, '--stage', 'tour'], { encoding: 'utf8', timeout: 3000 });

  const accepted = run();
  assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
  assert.match(accepted.stdout, /ACCEPTED: s004 \(4 points, length 14 \/ target 14\)/);
  assert.match(final().stdout, /^ACCEPTED: s004$/m);

  mkdirSync(join(root, 'pr/desk/items'), { recursive: true });
  write(join(root, 'pr/desk/items/s004.json'), specs('s004', 999));
  write(item, specs('s004', 13));
  const over = run();
  assert.equal(over.status, 1);
  assert.match(over.stdout, /length 14 exceeds target 13/);
  assert.equal(final().status, 1);

  write(item, specs('s004'));
  writeFileSync(file, Buffer.from(payload.toString().replace('closed', 'copied')));
  assert.match(run().stdout, /does not match the gate record/);
  assert.equal(final().status, 1);
  write(gate, { kind: 'add', file: '../elsewhere', path: slot, item_id: 's004' });
  assert.match(run().stdout, /invalid addition/);
  assert.equal(final().status, 1);

  write(gate, { kind: 'remove', path: slot, item_id: 's004' });
  rmSync(file);
  assert.match(run().stdout, /ACCEPTED: removal of tours\/s004.json by the desk/);
  assert.equal(final().status, 0);
});

test('file boundaries reject malformed UTF-8, BOM, NUL, excessive bytes, symlinks and directories', (t) => {
  const { root, file, check } = fixture(t);
  for (const [bytes, reason] of [
    [Buffer.alloc(0), /invalid JSON/],
    [Buffer.from([0xc0, 0xaf]), /UTF-8/],
    [Buffer.from([0x7b, 0xed, 0xa0, 0x80, 0x7d]), /UTF-8/],
    [Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), payload]), /byte order mark/],
    [Buffer.concat([payload, Buffer.from([0])]), /NUL/],
    [Buffer.alloc(4097, 0x20), /too large to verify/],
  ]) {
    writeFileSync(file, bytes);
    assert.match(check().errors[0], reason);
  }
  rmSync(file);
  const other = join(root, 'other.json');
  writeFileSync(other, payload);
  symlinkSync('other.json', file);
  assert.equal(check().ok, false);
  rmSync(file);
  mkdirSync(file);
  assert.match(check().errors[0], /regular file/);
});

test('a missing or malformed base item, malformed instance or corrupt merged entry fails closed', (t) => {
  const { file, existingDir, specsDir, item, geometry, check } = fixture(t);
  rmSync(item);
  assert.match(check().errors[0], /could not read base item/);
  for (const bad of [specs('s005'), specs('s004', 0), specs('s004', 14.5), specs('s004', 14, '../escape'),
    { ...specs('s004'), spec: { ...specs('s004').spec, max_points: 4 } }]) {
    write(item, bad);
    assert.equal(check().ok, false);
  }
  write(item, specs('s004'));
  rmSync(geometry);
  assert.match(check().errors[0], /could not read base instance/);
  for (const points of [[], Array.from({ length: 769 }, (_, i) => [i, 0]), [[0, 0], [1, 2], [0, 0]],
    [[0, 0], [1, 2], [1_000_001, 2]], [[0, 0], [1, 2], [1.2, 2]], [[0, 0], [1, 2], [2]]]) {
    write(geometry, { ...instance, points });
    assert.equal(check().ok, false);
  }
  write(geometry, instance);

  write(join(specsDir, 's003.json'), specs('s003'));
  const merged = join(existingDir, 's003.json');
  write(merged, { id: 's003', title: 'Prior route', order: [1, 0, 3, 2] });
  assert.match(check().errors[0], /same cycle as tours\/s003.json/);
  write(merged, { id: 's003', title: 'Broken prior', order: [1, 1, 3, 2] });
  assert.match(check().errors[0], /could not verify merged tours\/s003.json/);
  rmSync(merged);

  const active = join(existingDir, 's004.json');
  writeFileSync(active, payload);
  assert.match(check().errors[0], /same cycle as tours\/s004.json/);
  assert.equal(checkTourFile(active, { itemId: 's004', specsDir, existingDir }).ok, true);
  rmSync(existingDir, { recursive: true });
  assert.equal(checkTourFile(file, { itemId: 's004', specsDir, existingDir }).ok, false);
});
