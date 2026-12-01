import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { writePlates } from '../tools/make-thumbs.mjs';
import { routeNotes } from '../src/gallery.js';

const study = { id: 's007', title: 'Rising', tier: 'standard', points: [[0, 0], [3, 0], [3, 4]], order: [2, 0, 1] };
const vacancy = { ...study, detail: { tier: study.tier } };
test('slot studies become closed routes and reopen under a stable preview URL', t => {
  const scratch = fileURLToPath(new URL('../scratch/', import.meta.url));
  mkdirSync(scratch, { recursive: true });
  const dir = mkdtempSync(join(scratch, 'plates-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const read = name => readFileSync(join(dir, name), 'utf8');
  writePlates(dir, [], [vacancy]);
  const ghost = read('slot-s007.svg');
  assert.match(ghost, /STANDARD/);
  assert.match(ghost, /S007/);
  writePlates(dir, [study], []);
  const plate = read('s007.svg');
  assert.notEqual(plate, ghost);
  assert.equal(read('slot-s007.svg'), plate);
  assert.match(plate, /path d="M3 4 L0 0 L3 0 Z"/);
  assert.ok(Buffer.byteLength(plate) < 20_000);
  writePlates(dir, [], [vacancy]);
  assert.equal(read('slot-s007.svg'), ghost);
  assert.equal(existsSync(join(dir, 's007.svg')), false);
});

test('the route note measures the return leg and identifies its endpoints', () => {
  const notes = routeNotes({ ...study, order: [0, 1, 2] });
  assert.deepEqual(notes, { longest: 5, median: 4, from: 2, to: 0 });
});
