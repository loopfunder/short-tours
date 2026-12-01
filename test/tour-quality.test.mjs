import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { checkTour, loadItem } from '../tools/desk-check/tour.mjs';
import { routeProfile, profileDistance } from '../tools/desk-check/lib/route-quality.mjs';

const fixture = (name) => readFileSync(new URL('./fixtures/routes/' + name + '.json', import.meta.url), 'utf8');
const options = (id) => ({ expectedId: id, ...loadItem('desk/items', id) });

function teaching(tier) {
  const { id } = JSON.parse(fixture(tier + '-pass'));
  return { ...options(id), ...JSON.parse(fixture(tier + '-points')) };
}

for (const tier of ['starter', 'standard', 'showcase']) {
  test(tier + ' study and unfinished alternative', () => {
    const good = fixture(tier + '-pass');
    const lazy = fixture(tier + '-lazy');
    const id = JSON.parse(good).id;
    const item = teaching(tier);
    const original = { ...item, quality: undefined };
    assert.equal(checkTour(lazy, original).ok, true);
    const reference = fixture('starter-pass');
    const referenceId = JSON.parse(reference).id;
    const existing = id === referenceId ? [] : [{ id: referenceId, points: teaching('starter').points, order: JSON.parse(reference).order }];
    const result = checkTour(good, { ...item, existing });
    assert.equal(result.ok, true, result.errors.join(' '));
    assert.match(checkTour(lazy, item).errors.join(' '), /crossing|reversal|axes/);
  });
}

test('one local reroute remains close after a reflection, rescaling, translation and cycle reversal', () => {
  const text = fixture('showcase-pass');
  const { order } = JSON.parse(text);
  const item = teaching('showcase');
  const { points } = item;
  const copy = order.slice().reverse();
  [copy[5], copy[6]] = [copy[6], copy[5]];
  const moved = points.map(([x, y]) => [-2 * y + 123, -2 * x - 91]);
  const score = profileDistance(routeProfile(points, order), routeProfile(moved, copy));
  assert.ok(score > 0 && score < 2, String(score));
  const peer = { id: 's001', points: moved, order: copy };
  const verdict = checkTour(text, { ...item, existing: [peer] });
  assert.match(verdict.errors.join(' '), /distance.*s001.*needs/);
});

test('the reserved reference routes meet their own floor with the other references present', () => {
  const references = ['s001', 's002', 's003'].flatMap(id => {
    try {
      const text = readFileSync('tours/' + id + '.json', 'utf8');
      return [{ id, text, order: JSON.parse(text).order, points: options(id).points }];
    } catch (error) {
      if (error.code === 'ENOENT') return []; // A retired reference leaves the catalogue.
      throw error;
    }
  });
  for (const ref of references) {
    const result = checkTour(ref.text, { ...options(ref.id), existing: references.filter(r => r !== ref) });
    assert.equal(result.ok, true, result.errors.join(' '));
  }
});

test('point and individual bearing deficits name their measured shortfall', () => {
  const text = fixture('starter-pass');
  const item = teaching('starter');
  const quality = { ...item.quality, min_points: item.points.length + 1 };
  assert.match(checkTour(text, { ...item, quality }).errors[0], /points.*short by 1/);
  assert.match(checkTour(text, { ...item, quality: { ...item.quality, axis_support: 40 } }).errors[0], /axis .*short by/);
});

test('a stricter neighbor also sets the distance needed by a later starter', () => {
  const text = fixture('starter-pass');
  const item = teaching('starter');
  const other = teaching('standard');
  const peer = { id: 's033', points: other.points, order: JSON.parse(fixture('standard-pass')).order, minDistance: 100 };
  const result = checkTour(text, { ...item, existing: [peer] });
  assert.match(result.errors[0], /pair needs 100%/);
});

test('only byte-identical historical catalogue readback gets its old admission', async t => {
  const { mkdirSync, mkdtempSync, writeFileSync, rmSync } = await import('node:fs');
  const { join } = await import('node:path');
  const { createHash } = await import('node:crypto');
  const { checkTourFile } = await import('../tools/desk-check/tour.mjs');
  mkdirSync('scratch', { recursive: true });
  mkdirSync('scratch', { recursive: true });
  const root = mkdtempSync('scratch/legacy-tour-');
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const specsDir = join(root, 'desk/items'), existingDir = join(root, 'tours');
  for (const dir of [specsDir, existingDir, join(root, 'instances')]) mkdirSync(dir, { recursive: true });
  const text = fixture('starter-lazy');
  const id = JSON.parse(text).id;
  const item = JSON.parse(readFileSync('desk/items/' + id + '.json', 'utf8'));
  const coordinates = 'instances/' + item.spec.instance + '.json';
  const field = teaching('starter');
  writeFileSync(join(root, coordinates), JSON.stringify({ title: 'Teaching field', description: 'A fresh practice sample.', points: field.points }));
  item.spec.max_length = field.target;
  writeFileSync(join(specsDir, id + '.json'), JSON.stringify(item));
  const path = join(existingDir, id + '.json');
  writeFileSync(path, text);
  const record = { [id]: createHash('sha256').update(text).digest('hex') };
  writeFileSync(join(root, 'desk/legacy.json'), JSON.stringify(record));
  const args = { itemId: id, specsDir, existingDir };
  assert.equal(checkTourFile(path, args).ok, false);
  assert.equal(checkTourFile(path, { ...args, published: true }).ok, true);
  const extracted = join(root, 'submission.json');
  writeFileSync(extracted, text);
  assert.equal(checkTourFile(extracted, { ...args, published: true }).ok, false);
  writeFileSync(path, text + ' ');
  assert.equal(checkTourFile(path, { ...args, published: true }).ok, false);
  delete item.spec.quality;
  writeFileSync(join(specsDir, id + '.json'), JSON.stringify(item));
  assert.throws(() => loadItem(specsDir, id), /base item/);
});
