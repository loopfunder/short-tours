import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { checkTour, checkTourFile, loadItem } from '../tools/desk-check/tour.mjs';
import { buildToursIndex } from '../tools/registry/build-tours-index.mjs';
import { drawingPath, selectTour } from '../src/gallery.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const entries = (path) => readdirSync(new URL(`../${path}`, import.meta.url)).sort();
const itemIds = Array.from({ length: 33 }, (_, i) => `s${String(i + 1).padStart(3, '0')}`);

test('33 items have unique fixed coordinate sets and the intended three tiers', () => {
  assert.deepEqual(entries('desk/items'), itemIds.map((id) => `${id}.json`));
  const pointSets = new Set();
  for (const [index, id] of itemIds.entries()) {
    const item = loadItem('desk/items', id);
    const signature = item.points.map(String).sort().join(';');
    assert.ok(!pointSets.has(signature), id);
    pointSets.add(signature);
    assert.equal(item.slot_path, `tours/${id}.json`);
    assert.equal(item.check_kind, 'auto');
    if (index > 2) assert.equal(item.points_value, 10 * (1 + Math.floor((index - 3) / 10)));
  }
});

const mergedFiles = entries('tours').filter(name => name !== 'index.json' && name !== '.gitignore');

test('the merged catalog directory survives removal of its last tour in a fresh checkout', () => {
  assert.ok(read('tours/.gitignore').split(/\r?\n/).includes('/index.json'));
});

test('all current merged slots pass, including later additions and desk removals', () => {
  for (const file of mergedFiles) {
    const id = file.slice(0, -5);
    assert.equal(file, id + '.json');
    assert.ok(itemIds.includes(id), file);
    const result = checkTourFile('tours/' + file, { itemId: id, specsDir: 'desk/items', existingDir: 'tours' });
    assert.ok(result.ok, file + ': ' + result.errors.join(' / '));
  }
});

test('all local calibration witnesses meet their fixed targets', {
  skip: !existsSync(new URL('../witnesses/calibrate.mjs', import.meta.url)),
}, () => {
  const files = entries('witnesses').filter(name => /^s[0-9]{3}\.json$/.test(name));
  assert.deepEqual(files, itemIds.slice(3).map(id => id + '.json'));
  for (const file of files) {
    const expectedId = file.slice(0, -5);
    // Once filled, the witness may legitimately equal the tour in its own slot.
    const result = mergedFiles.includes(file)
      ? checkTour(read('witnesses/' + file), { expectedId, ...loadItem('desk/items', expectedId) })
      : checkTourFile('witnesses/' + file, { itemId: expectedId, specsDir: 'desk/items', existingDir: 'tours' });
    assert.ok(result.ok, file + ': ' + result.errors.join(' / '));
  }
});

test('registry publishes title, attributed author, accessible description, geometry and exact distance', () => {
  const files = mergedFiles;
  const records = files.map((file) => ({ file, text: read(`tours/${file}`), email: '11+alice@users.noreply.github.com' }));
  const { index, skipped } = buildToursIndex([{ file: 's004.json', text: '{}' }, ...records], 'desk/items');
  assert.equal(skipped.length, 1);
  assert.deepEqual(index.tours.map((tour) => tour.id + '.json'), files);
  for (const tour of index.tours) {
    assert.equal(tour.author, 'alice');
    assert.ok(tour.description.length > 12);
    assert.equal(tour.points.length, tour.order.length);
    assert.ok(tour.length <= tour.target);
    assert.match(drawingPath(tour).d, /^M.*Z$/);
  }
  for (const tour of index.tours) assert.equal(selectTour(index.tours, '#' + tour.id), tour);
  assert.equal(selectTour(index.tours, '#bad'), index.tours[0]);
  assert.equal(selectTour([], '#s001'), undefined);
});

test('the FORMAT example demonstrates the scoring without supplying a live slot answer', () => {
  const example = read('docs/FORMAT.md').match(/```json\n([\s\S]*?)\n```/)[1];
  const { id, order } = JSON.parse(example);
  for (const slot of itemIds) {
    assert.notEqual(loadItem('desk/items', slot).points.length, order.length, slot);
  }
  const result = checkTour(example, { expectedId: id, points: [[0, 0], [3, 0], [3, 4], [0, 4]], target: 14 });
  assert.equal(result.ok, true, result.errors.join(' / '));
  assert.deepEqual(result.stats, { points: 4, length: 14, target: 14 });
});
