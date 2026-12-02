import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {countLine, readBoard, tally} from '../src/tally.js';

const index = JSON.parse(readFileSync(new URL('../tours/index.json', import.meta.url)));
const item = (item_id, state) => ({item_id, state});

test('founding plates are the published plates that are not desk tickets; the rest count only when merged', () => {
  const tours = ['s001', 's002', 's004', 's005', 's009'].map(id => ({id}));
  const board = readBoard({counters: {open: 2}, items: [item('s004', 'merged'), item('s005', 'merged'),
    item('s009', 'open'), item('s010', 'open')]});
  const t = tally(tours, board);
  assert.deepEqual(t.plates.map(p => p.id), ['s001', 's002', 's004', 's005']);
  assert.equal(countLine(t), '4 plates built: 2 founding, 2 by contributors · 2 open of 4 drawing slots');
});

test('a failed or malformed board read shows the built part only, never a local open or ticket number', () => {
  const tours = [{id: 's001'}];
  for (const reply of [null, {}, {items: []}, {items: [{item_id: 'x1', state: 'open'}]}]) {
    const t = tally(tours, readBoard(reply));
    assert.equal(countLine(t), '1 plate built');
  }
});

test('open comes from the board counters, falling back to counting open board items', () => {
  const items = [item('s004', 'merged'), item('s007', 'open'), item('s008', 'claimed')];
  assert.equal(readBoard({counters: {open: 1}, items}).open, 1);
  assert.equal(readBoard({items}).open, 1);
  assert.equal(readBoard({counters: {open: -3}, items}).total, 3);
});

test('with every repo ticket merged, the published index splits into founding and contributed plates', () => {
  const ticketed = index.tours.filter(t => t.id >= 's004');
  const board = readBoard({counters: {open: 0}, items: ticketed.map(t => item(t.id, 'merged'))});
  const t = tally(index.tours, board);
  assert.equal(t.built, index.tours.length);
  assert.equal(t.founding + t.contributed, t.built);
  assert.ok(t.founding >= 1);
});
