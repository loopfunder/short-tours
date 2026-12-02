import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {slotFacts} from '../src/slot-facts.js';
import {Atlas, label} from '../src/live.js';
import {planReplay} from '../src/history.js';

const pages = JSON.parse(readFileSync(new URL('./fixtures/atlas-activity.json', import.meta.url)));
const id = 's007';
const slot = {id, title:'Hourglass'};
const tour = {id, title:'Hourglass', author:'~ada'};
const empty = {version:1, tours:[], slots:[slot]};
const built = {version:1, tours:[tour], slots:[]};

test('the published plate arrives after acceptance and reopens through removal, reclaim and release', () => {
  const atlas = new Atlas();
  atlas.publish(empty);
  atlas.activity(pages[0]);
  assert.equal(label(atlas.marker(id)), 'Claimed by ~ada');
  atlas.activity(pages[1]);
  assert.equal(label(atlas.marker(id)), 'Being checked · ~ada');
  atlas.activity(pages[2]);
  assert.deepEqual(atlas.tours, []);
  assert.equal(atlas.marker(id).state, 'accepted');
  atlas.publish(built);
  assert.deepEqual(atlas.tours, [tour]);
  assert.equal(atlas.arrivals.get(id).handle, '~ada');
  atlas.activity(pages[3]);
  atlas.publish(built);
  assert.deepEqual(atlas.tours, []);
  assert.equal(atlas.slots[0].id, slot.id);
  atlas.activity(pages[4]);
  assert.equal(label(atlas.marker(id)), 'Claimed by ~lee');
  atlas.activity(pages[5]);
  assert.equal(label(atlas.marker(id)), 'Open');
  assert.equal(atlas.cursor, 'c6');
});

test('overlapping pages cannot resurrect a withdrawn drawing and stale art cannot fill a new acceptance', () => {
  const atlas = new Atlas();
  atlas.publish(built);
  for (const page of pages.slice(0,4)) atlas.activity(page);
  atlas.activity({...pages[2], events: [...pages[2].events, {...pages[2].events[0], seq:7, handle:'~lee'}]});
  atlas.publish(built);
  assert.deepEqual(atlas.tours, []);
  const replacement = {...tour, author:'~lee'};
  atlas.publish({...built,tours:[replacement]});
  assert.deepEqual(atlas.tours, [replacement]);
});

test('the replay leaves removed editions out: a refilled plate arrives once, founding plates first', () => {
  const tours = [{id:'s001'}, tour];
  const row = (accepted_at, removed_at, handle) => ({item_id:id, accepted_at, removed_at, handle});
  const history = {truncated:true, items:[row('2026-03-01', null, '~ada'), row('2026-01-01','2026-02-01','~lee')]};
  const replay = planReplay(tours, history);
  assert.deepEqual(replay.steps.map(s => s.date), [null,'2026-03-01']);
  assert.equal(replay.steps.some(s => s.row.handle === '~lee'), false);
  assert.equal(replay.frame(0).count, 0);
  assert.deepEqual(replay.frame(1).tours, [{id:'s001'}]);
  assert.deepEqual(replay.frame(1).outlines, []);
  assert.deepEqual(replay.frame(2).tours, tours);
  assert.equal(replay.frame(2).last.row.handle, '~ada');
  assert.deepEqual(planReplay(tours,null).frame(2).tours, tours);
  assert.equal(replay.duration, 500);
});

test('cold-start withdrawals have a real point field, the correct brief and no reserved seed offer', () => {
  const atlas = new Atlas();
  const retired = {id:'s017',author:'~ada',description:'A long route',points:[[0,0],[2,0],[1,1]]};
  atlas.publish({version:1,tours:[retired,{...retired,id:'s001'}],slots:[]});
  atlas.activity({cursor:'cold',live:[],events:[{seq:1,kind:'removed',item_id:'s017'}, {seq:2,kind:'removed',item_id:'s001'}]});
  assert.equal(atlas.tours.includes(retired), false);
  const reopened = atlas.slots.find(s => s.id === retired.id);
  assert.equal(reopened.points, retired.points);
  assert.equal(reopened.detail.effort.minutes, 15);
  assert.equal(atlas.slots.some(s => s.id === 's001'), false);
  for (const [id, facts] of Object.entries(slotFacts)) {
    const item = JSON.parse(readFileSync(new URL('../desk/items/'+id+'.json', import.meta.url)));
    const instance = JSON.parse(readFileSync(new URL('../instances/'+item.spec.instance+'.json', import.meta.url)));
    assert.deepEqual(facts, [instance.title,item.detail.tier,item.detail.effort.minutes,item.detail.effort.model]);
  }
});

test('the recorded public desk page identifies the later occupant of the reused plate in either arrival order', () => {
  const page = JSON.parse(readFileSync(new URL('./fixtures/atlas-public-activity.json', import.meta.url)));
  const history = JSON.parse(readFileSync(new URL('./fixtures/atlas-timeline.json', import.meta.url)));
  const row = history.items.find(r => r.item_id === 's004' && !r.removed_at);
  const index = {version:1, tours:[{id:'s004',author:row.handle}], slots:[]};
  for (const first of ['index','activity']) {
    const atlas = new Atlas();
    if (first === 'index') atlas.publish(index);
    atlas.activity(page);
    atlas.publish(index);
    assert.deepEqual(atlas.tours, index.tours);
    assert.equal(atlas.arrivals.get('s004').at, row.accepted_at);
  }
});

test('rejection quietly returns a submitted plate to the open set', () => {
  const atlas = new Atlas();
  atlas.publish(empty);
  atlas.activity(pages[1]);
  atlas.activity({...pages[2], events:[{...pages[2].events[0], kind:'rejected'}]});
  assert.equal(atlas.marker(id), undefined);
  assert.deepEqual(atlas.slots, [slot]);
  assert.equal(atlas.transitions[0].kind, 'rejected');
});
