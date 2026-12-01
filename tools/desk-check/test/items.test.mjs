import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadProject, matchSlot, isSafePath } from '../lib/common.mjs';
import { makeItems } from '../make-items.mjs';
import { makeInstances } from '../make-instances.mjs';
import { IDS, MAX_BYTES } from '../tour.mjs';

const root = new URL('../../../', import.meta.url);
const project = loadProject(fileURLToPath(new URL('desk/project.json', root)));
const read = (path) => JSON.parse(readFileSync(new URL(path, root), 'utf8'));

test('project protects trusted inputs and only matches the 33 exact slots', () => {
  assert.equal(project.slug, 'short-tours');
  assert.equal(project.desk_bot_id, 363262555);
  for (const path of ['tools/**', '.github/**', 'desk/**', 'instances/**', 'package.json', 'tours/index.json', 'LICENSE-TOURS']) {
    assert.ok(project.protected.includes(path), path);
  }
  for (const id of IDS) {
    const match = matchSlot(project, `tours/${id}.json`);
    assert.equal(match?.itemId, id);
    assert.equal(match.slot.max_bytes, MAX_BYTES);
  }
  for (const input of ['tours/index.json', 'tours/s034.json', 'tours/s000.json', 'tours/S001.json', 'instances/kite-bronze.json']) {
    assert.equal(matchSlot(project, input), null, input);
  }
});

test('every shipped point set and work item is reproducible and has the desk fields', () => {
  const expectedItems = makeItems();
  const expectedInstances = makeInstances();
  assert.equal(expectedItems.length, 33);
  for (const [index, expected] of expectedItems.entries()) {
    const { data, name, tier } = expectedInstances[index];
    const id = IDS[index];
    const item = read(`desk/items/${id}.json`);
    assert.deepEqual(item, expected);
    assert.deepEqual(read(`instances/${name}.json`), data);
    assert.equal(item.spec.instance, name);
    assert.equal(isSafePath(item.slot_path), null);
    assert.ok(item.title.length > 0 && item.title.length <= 120);
    assert.ok(item.brief.length > 0 && item.brief.length <= 12000);
    assert.ok(item.acceptance.length > 0 && item.acceptance.length <= 8000);
    assert.ok(item.brief.includes('docs/FORMAT.md'));
    assert.ok(item.brief.includes(`node tools/desk-check/local.mjs ${item.slot_path}`));
    assert.ok(item.acceptance.includes('ACCEPTED'));
    assert.deepEqual(item.depends_on, []);
    const level = tier === 'seed' ? ['starter', 'standard', 'showcase'][index] :
      { bronze: 'starter', silver: 'standard', gold: 'showcase' }[tier];
    const { detail } = item;
    assert.deepEqual(Object.keys(detail).sort(), ['effort', 'needs', 'preview', 'summary', 'tier']);
    assert.deepEqual(Object.keys(detail.effort).sort(), ['minutes', 'model', 'why']);
    assert.ok(detail.summary.length >= 20 && detail.summary.length <= 600);
    assert.ok(Number.isInteger(detail.effort.minutes) && detail.effort.minutes >= 1 && detail.effort.minutes <= 600);
    assert.ok(['light', 'standard', 'heavy'].includes(detail.effort.model));
    assert.ok(detail.effort.why.length > 0 && detail.effort.why.length <= 200);
    assert.equal(detail.tier, level);
    assert.equal(detail.preview, `thumbs/slot-${id}.svg`);
    assert.ok(detail.needs.length >= 1 && detail.needs.length <= 8);
    for (const line of detail.needs) {
      assert.ok(line.length > 0 && line.length <= 120 && !line.includes('\n'));
      assert.ok(item.acceptance.includes(line) && item.brief.includes(line));
    }
    assert.equal(item.points, { starter: 1, standard: 3, showcase: 6 }[level]);
  }
});
